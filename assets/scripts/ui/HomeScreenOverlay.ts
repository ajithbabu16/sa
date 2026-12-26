import {
    _decorator,
    BlockInputEvents,
    Color,
    Component,
    Graphics,
    Label,
    Layers,
    Node,
    resources,
    Sprite,
    SpriteFrame,
    Tween,
    tween,
    UIOpacity,
    UITransform,
    Vec3,
} from 'cc';
import { SoundManager } from '../game/SoundManager';
import { SaveManager } from '../game/SaveManager';
import { GameUIManager } from '../game/GameUIManager';

const { ccclass } = _decorator;

const DESIGN_WIDTH = 1440;
const DESIGN_HEIGHT = 3200;

/**
 * Minimal clean Home Screen overlay matching the exact puzzle screen background,
 * exact Settings gear position (-595, 1320), and exact green "Level X" CTA (0, -965).
 * No extra HUD elements (coins, banners, logo, ads badge) until requested.
 */
@ccclass('HomeScreenOverlay')
export class HomeScreenOverlay extends Component {
    public onSettingsClicked: (() => void) | null = null;
    public onPlayClicked: (() => void) | null = null;
    public onCoinHUDClicked: (() => void) | null = null;

    private built = false;
    private levelLabel: Label | null = null;
    private coinHUDRoot: Node | null = null;
    private coinValueLabel: Label | null = null;
    private overlayOpacity: UIOpacity | null = null;
    private isTransitioning = false;
    private isCoinAnimPlaying = false;
    private activeFxNodes: Node[] = [];

    public build(): void {
        if (this.built) return;
        this.built = true;

        this.node.layer = Layers.Enum.UI_2D;
        const ut = this.node.getComponent(UITransform) || this.node.addComponent(UITransform);
        ut.setContentSize(DESIGN_WIDTH, DESIGN_HEIGHT);
        if (!this.node.getComponent(BlockInputEvents)) {
            this.node.addComponent(BlockInputEvents);
        }
        this.overlayOpacity = this.node.getComponent(UIOpacity) || this.node.addComponent(UIOpacity);
        this.overlayOpacity.opacity = 0;

        // 1. Exact puzzle screen background (branding/game_bg)
        const bgNode = new Node('HomeBg');
        bgNode.layer = Layers.Enum.UI_2D;
        bgNode.setPosition(0, 0, -5);
        const bgUT = bgNode.addComponent(UITransform);
        bgUT.setContentSize(DESIGN_WIDTH + 40, DESIGN_HEIGHT + 40);
        const bgSprite = bgNode.addComponent(Sprite);
        bgSprite.sizeMode = Sprite.SizeMode.CUSTOM;
        this.node.addChild(bgNode);

        const applyBg = (sf: SpriteFrame) => {
            if (!this.isValid || !bgSprite.isValid) return;
            bgSprite.spriteFrame = sf;
            const rect = sf.rect;
            if (rect.width > 0 && rect.height > 0) {
                const coverScale = Math.max(
                    (DESIGN_WIDTH + 40) / rect.width,
                    (DESIGN_HEIGHT + 40) / rect.height
                );
                bgUT.setContentSize(rect.width * coverScale, rect.height * coverScale);
            }
        };
        const cachedBg = resources.get('branding/game_bg/spriteFrame', SpriteFrame);
        if (cachedBg) {
            applyBg(cachedBg);
        } else {
            resources.load('branding/game_bg/spriteFrame', SpriteFrame, (err, sf) => {
                if (err || !sf) return;
                applyBg(sf);
            });
        }

        // 2. Exact Settings gear icon at (-595, 1320), size 148 (matches puzzle screen)
        this.buildSettingsButton(-595, 1320, 148, () => {
            SoundManager.playCardLift();
            this.onSettingsClicked?.();
        });

        // 2b. Exact Coin HUD at top-right (520, 1320) using CCoin.png (matches puzzle screen!)
        const coinParts = GameUIManager.createCoinHUD(this.node, 520, 1320, SaveManager.getCoins(), () => {
            this.onCoinHUDClicked?.();
        });
        this.coinHUDRoot = coinParts.root;
        this.coinValueLabel = coinParts.valueLabel;

        // 3. Center hero logo (aspect-preserving, exact middle position matching reference)
        this.buildCenterLogo(0, 160, 1020);

        // 4. Exact green "Level X" CTA button at (0, -965)
        this.buildLevelCTA(0, -965, 800, 232, () => {
            SoundManager.playCardLift();
            this.onPlayClicked?.();
        });
    }

    private buildCenterLogo(x: number, y: number, targetWidth: number): void {
        const logoNode = new Node('HomeLogo');
        logoNode.layer = Layers.Enum.UI_2D;
        logoNode.setPosition(x, y, 4);
        const ut = logoNode.addComponent(UITransform);
        ut.setContentSize(targetWidth, Math.round(targetWidth * 0.62));
        const sp = logoNode.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        this.node.addChild(logoNode);

        const applyLogo = (sf: SpriteFrame) => {
            if (!this.isValid || !sp.isValid) return;
            sp.spriteFrame = sf;
            const rect = sf.rect;
            if (rect.width > 0 && rect.height > 0) {
                const h = Math.round(targetWidth * (rect.height / rect.width));
                ut.setContentSize(targetWidth, h);
            }
        };
        const cachedLogo = resources.get('ui/home/home_logo/spriteFrame', SpriteFrame);
        if (cachedLogo) {
            applyLogo(cachedLogo);
        } else {
            resources.load('ui/home/home_logo/spriteFrame', SpriteFrame, (err, sf) => {
                if (err || !sf) return;
                applyLogo(sf);
            });
        }
    }

    public syncCoins(explicitValue?: number): void {
        if (this.coinValueLabel && this.coinValueLabel.isValid) {
            const val = explicitValue !== undefined ? explicitValue : SaveManager.getCoins();
            this.coinValueLabel.string = String(Math.max(0, Math.floor(val)));
        }
    }

    /**
     * Plays the competitor-style coin collection burst on the Home Screen:
     * 1. Displays bold golden "+N" floating text that pops, drifts up, and fades out smoothly.
     * 2. Spawns golden CCoin.png coins above the Level CTA that burst outward and fly along
     *    curved arcs straight into the top-right CoinHUD icon.
     * 3. Each arrival punches the CoinHUD, bursts golden sparkles, ticks up the counter, and plays a chime.
     */
    public playCoinRewardAnimation(amount: number, previousBalance: number, onComplete?: () => void): void {
        this.build();
        if (this.isCoinAnimPlaying) return;
        this.clearCoinFx();
        if (!this.isValid || amount <= 0) {
            onComplete?.();
            return;
        }

        this.isCoinAnimPlaying = true;
        // Hold HUD counter at previous balance so player sees it tick up per hit
        this.syncCoins(previousBalance);

        // Centered below HomeLogo, cleanly above the green Level X CTA
        const originX = 0;
        const originY = -420;
        // Read exact center of the actual CoinIcon child node inside the top-right CoinHUD
        const homeUI = this.node.getComponent(UITransform)!;
        const coinIconNode = this.coinHUDRoot?.getChildByName('CoinIcon');
        const targetPos = coinIconNode
            ? homeUI.convertToNodeSpaceAR(coinIconNode.worldPosition)
            : new Vec3(438, 1320, 0);
        const targetX = targetPos.x;
        const targetY = targetPos.y;
        const finalBalance = previousBalance + amount;

        const coinSF = resources.get('ui/hud/CCoin/spriteFrame', SpriteFrame);
        const sparkleSF = resources.get('ui/feedback/gold_sparkle/spriteFrame', SpriteFrame);

        // Floating "+AMOUNT" golden label cleanly ABOVE the burst (exact Shop style!)
        const plusNode = new Node('CoinRewardFloatText');
        plusNode.layer = Layers.Enum.UI_2D;
        plusNode.setPosition(originX, originY + 150, 16);
        plusNode.addComponent(UITransform).setContentSize(360, 120);
        const plusOp = plusNode.addComponent(UIOpacity);
        plusOp.opacity = 255;
        const plusLbl = plusNode.addComponent(Label);
        plusLbl.string = `+${Math.floor(amount)}`;
        plusLbl.fontSize = 84;
        plusLbl.lineHeight = 96;
        plusLbl.isBold = true;
        plusLbl.color = new Color(255, 240, 86, 255);
        plusLbl.enableOutline = true;
        plusLbl.outlineColor = new Color(92, 40, 4, 255);
        plusLbl.outlineWidth = 7;
        plusLbl.horizontalAlign = Label.HorizontalAlign.CENTER;
        plusLbl.verticalAlign = Label.VerticalAlign.CENTER;
        this.node.addChild(plusNode);
        this.activeFxNodes.push(plusNode);

        plusNode.setScale(0.55, 0.55, 1);
        tween(plusNode)
            .to(0.18, { scale: new Vec3(1.16, 1.16, 1) }, { easing: 'backOut' })
            .to(0.12, { scale: new Vec3(1.0, 1.0, 1) }, { easing: 'sineOut' })
            .start();
        tween(plusNode)
            .to(1.25, { position: new Vec3(originX, originY + 280, 16) }, { easing: 'quadOut' })
            .start();
        tween(plusOp)
            .delay(0.95)
            .to(0.32, { opacity: 0 }, { easing: 'sineIn' })
            .call(() => {
                if (plusNode.isValid) plusNode.destroy();
            })
            .start();

        // Richer visible coin stream (8 coins for +5 reward, capped at 14) with generous breathing delay
        const coinCount = Math.min(14, Math.max(8, Math.floor(amount)));
        const burstRadius = 96;
        const burstDuration = 0.24;
        const pileHold = 0.28;
        const stagger = 0.068;
        const flightDuration = 0.68;
        let arrived = 0;

        for (let i = 0; i < coinCount; i++) {
            const coin = new Node(`FlyingCoin_${i}`);
            coin.layer = Layers.Enum.UI_2D;
            coin.setPosition(originX, originY, 10 + i * 0.01);
            coin.addComponent(UITransform).setContentSize(114, 114);
            const sp = coin.addComponent(Sprite);
            sp.sizeMode = Sprite.SizeMode.CUSTOM;
            if (coinSF) {
                sp.spriteFrame = coinSF;
            } else {
                resources.load('ui/hud/CCoin/spriteFrame', SpriteFrame, (err, sf) => {
                    if (!err && sf && sp.isValid) sp.spriteFrame = sf;
                });
            }
            coin.setScale(0.36, 0.36, 1);
            this.node.addChild(coin);
            this.activeFxNodes.push(coin);

            const angle = (Math.PI * 2 * i) / coinCount + (Math.random() - 0.5) * 0.22;
            const r = burstRadius * (0.48 + Math.random() * 0.48);
            const burstX = originX + Math.cos(angle) * r;
            const burstY = originY + Math.sin(angle) * r;
            // Single unified graceful Bezier ribbon curving dead-center into the HUD CoinIcon
            const controlX = (originX + targetX) * 0.5 + 32 + (Math.random() - 0.5) * 16;
            const controlY = (originY + targetY) * 0.5 + 145;

            const flightState = { t: 0 };
            const flipState = { phase: i * 0.65 };

            tween(coin)
                .delay(i * stagger)
                .to(burstDuration, { position: new Vec3(burstX, burstY, 10), scale: new Vec3(0.98, 0.98, 1) }, { easing: 'backOut' })
                .delay(pileHold)
                .call(() => {
                    tween(flipState)
                        .to(flightDuration, { phase: flipState.phase + 11.0 }, {
                            onUpdate: () => {
                                if (!coin.isValid) return;
                                const baseSc = 0.98 - 0.50 * flightState.t;
                                const flipX = Math.max(0.24, Math.abs(Math.cos(flipState.phase)));
                                coin.setScale(baseSc * flipX, baseSc, 1);
                            },
                        })
                        .start();

                    tween(flightState)
                        .to(flightDuration, { t: 1 }, {
                            easing: 'quadIn',
                            onUpdate: () => {
                                if (!coin.isValid) return;
                                const u = flightState.t;
                                const inv = 1 - u;
                                const x = inv * inv * burstX + 2 * inv * u * controlX + u * u * targetX;
                                const y = inv * inv * burstY + 2 * inv * u * controlY + u * u * targetY;
                                coin.setPosition(x, y, 10);
                                coin.angle = 360 * u * (i % 2 === 0 ? 1 : -1);
                            },
                        })
                        .call(() => {
                            Tween.stopAllByTarget(flipState);
                            if (coin.isValid) coin.destroy();
                            arrived++;

                            const displayed = Math.min(
                                finalBalance,
                                previousBalance + Math.round((arrived / coinCount) * amount)
                            );
                            this.syncCoins(displayed);
                            this.playCoinHudHit(targetX, targetY, sparkleSF, null);
                            SoundManager.playCoinHit(arrived / coinCount);

                            if (arrived >= coinCount) {
                                this.isCoinAnimPlaying = false;
                                this.syncCoins(finalBalance);
                                onComplete?.();
                            }
                        })
                        .start();
                })
                .start();
        }
    }

    private spawnTrailSparkle(x: number, y: number, sparkleSF: SpriteFrame): void {
        if (!this.isValid) return;
        const s = new Node('CoinTrailSparkle');
        s.layer = Layers.Enum.UI_2D;
        s.setPosition(x + (Math.random() - 0.5) * 18, y + (Math.random() - 0.5) * 18, 9);
        s.addComponent(UITransform).setContentSize(34, 34);
        const sp = s.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.spriteFrame = sparkleSF;
        const op = s.addComponent(UIOpacity);
        op.opacity = 230;
        s.setScale(0.75, 0.75, 1);
        this.node.addChild(s);
        this.activeFxNodes.push(s);

        tween(s)
            .to(0.28, { scale: new Vec3(0.15, 0.15, 1), angle: 75 }, { easing: 'quadOut' })
            .call(() => {
                if (s.isValid) s.destroy();
            })
            .start();
        tween(op)
            .to(0.28, { opacity: 0 }, { easing: 'sineIn' })
            .start();
    }

    private playCoinHudHit(fxX: number, fxY: number, sparkleSF: SpriteFrame | null, glowSF: SpriteFrame | null): void {
        if (this.coinHUDRoot && this.coinHUDRoot.isValid) {
            Tween.stopAllByTarget(this.coinHUDRoot);
            this.coinHUDRoot.setScale(1, 1, 1);
            tween(this.coinHUDRoot)
                .to(0.06, { scale: new Vec3(1.22, 1.22, 1) }, { easing: 'quadOut' })
                .to(0.10, { scale: new Vec3(0.93, 0.93, 1) }, { easing: 'sineOut' })
                .to(0.09, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' })
                .start();
        }

        // Expanding golden impact shockwave ring around CoinHUD icon
        if (glowSF && this.isValid) {
            const ring = new Node('CoinHudImpactRing');
            ring.layer = Layers.Enum.UI_2D;
            ring.setPosition(fxX, fxY, 14);
            ring.addComponent(UITransform).setContentSize(150, 150);
            const rSp = ring.addComponent(Sprite);
            rSp.sizeMode = Sprite.SizeMode.CUSTOM;
            rSp.spriteFrame = glowSF;
            const rOp = ring.addComponent(UIOpacity);
            rOp.opacity = 210;
            ring.setScale(0.45, 0.45, 1);
            this.node.addChild(ring);
            this.activeFxNodes.push(ring);

            tween(ring)
                .to(0.30, { scale: new Vec3(1.55, 1.55, 1) }, { easing: 'quadOut' })
                .call(() => {
                    if (ring.isValid) ring.destroy();
                })
                .start();
            tween(rOp)
                .delay(0.06)
                .to(0.24, { opacity: 0 }, { easing: 'sineIn' })
                .start();
        }

        if (!sparkleSF || !this.isValid) return;
        for (let s = 0; s < 4; s++) {
            const spNode = new Node('CoinHudSparkle');
            spNode.layer = Layers.Enum.UI_2D;
            const ang = (Math.PI * 2 * s) / 4 + Math.random() * 0.9;
            spNode.setPosition(fxX + Math.cos(ang) * 34, fxY + Math.sin(ang) * 34, 15);
            spNode.addComponent(UITransform).setContentSize(48, 48);
            const sp = spNode.addComponent(Sprite);
            sp.sizeMode = Sprite.SizeMode.CUSTOM;
            sp.spriteFrame = sparkleSF;
            const op = spNode.addComponent(UIOpacity);
            op.opacity = 255;
            spNode.setScale(0.3, 0.3, 1);
            this.node.addChild(spNode);
            this.activeFxNodes.push(spNode);

            const destX = fxX + Math.cos(ang) * (108 + Math.random() * 40);
            const destY = fxY + Math.sin(ang) * (108 + Math.random() * 40);
            tween(spNode)
                .to(0.34, { position: new Vec3(destX, destY, 15), scale: new Vec3(0.95, 0.95, 1), angle: 110 }, { easing: 'quadOut' })
                .call(() => {
                    if (spNode.isValid) spNode.destroy();
                })
                .start();
            tween(op)
                .delay(0.12)
                .to(0.22, { opacity: 0 }, { easing: 'sineIn' })
                .start();
        }
    }

    private clearCoinFx(): void {
        this.isCoinAnimPlaying = false;
        for (const n of this.activeFxNodes) {
            if (n && n.isValid) {
                Tween.stopAllByTarget(n);
                n.destroy();
            }
        }
        this.activeFxNodes = [];
    }

    public show(levelNumber: number, animate = true): void {
        this.build();
        if (this.levelLabel && this.levelLabel.isValid) {
            this.levelLabel.string = `Level ${levelNumber}`;
        }
        if (this.coinValueLabel && this.coinValueLabel.isValid) {
            this.coinValueLabel.string = String(SaveManager.getCoins());
        }
        if (!this.overlayOpacity) return;

        Tween.stopAllByTarget(this.overlayOpacity);
        this.isTransitioning = false;
        this.node.active = true;

        if (animate) {
            this.overlayOpacity.opacity = 0;
            this.isTransitioning = true;
            tween(this.overlayOpacity)
                .to(0.22, { opacity: 255 }, { easing: 'sineOut' })
                .call(() => {
                    this.isTransitioning = false;
                })
                .start();
        } else {
            this.overlayOpacity.opacity = 255;
        }
    }

    public hide(animate = true, onDone?: () => void): void {
        if (!this.node.active) {
            onDone?.();
            return;
        }
        if (!this.overlayOpacity || !animate) {
            this.node.active = false;
            onDone?.();
            return;
        }

        Tween.stopAllByTarget(this.overlayOpacity);
        this.isTransitioning = true;
        tween(this.overlayOpacity)
            .to(0.20, { opacity: 0 }, { easing: 'sineInOut' })
            .call(() => {
                if (!this.isValid) return;
                this.isTransitioning = false;
                this.node.active = false;
                onDone?.();
            })
            .start();
    }

    public get transitioning(): boolean {
        return this.isTransitioning;
    }

    private buildSettingsButton(x: number, y: number, size: number, onClick: () => void): void {
        const root = new Node('HomeSettingsButton');
        root.layer = Layers.Enum.UI_2D;
        root.setPosition(x, y, 5);
        root.addComponent(UITransform).setContentSize(size + 20, size + 24);
        this.node.addChild(root);

        const r = size * 0.5;
        const innerR = r * 0.80;

        // Expanding white tap ripple ring behind white rim
        const rippleNode = new Node('HomeSettingsRipple');
        rippleNode.layer = Layers.Enum.UI_2D;
        rippleNode.addComponent(UITransform).setContentSize(size + 52, size + 52);
        rippleNode.addComponent(UIOpacity).opacity = 0;
        const rg = rippleNode.addComponent(Graphics);
        rg.strokeColor = new Color(255, 255, 255, 220);
        rg.lineWidth = 7;
        rg.circle(0, 0, r + 6);
        rg.stroke();
        root.addChild(rippleNode);

        // White outer circle with grey 3D lip
        const base = new Node('SettingsBase');
        base.layer = Layers.Enum.UI_2D;
        base.addComponent(UITransform).setContentSize(size + 20, size + 28);
        const bg = base.addComponent(Graphics);
        bg.fillColor = new Color(18, 46, 86, 85);
        bg.circle(0, -10, r);
        bg.fill();
        bg.fillColor = new Color(214, 218, 224, 255);
        bg.strokeColor = new Color(102, 108, 118, 255);
        bg.lineWidth = 3;
        bg.circle(0, -5, r);
        bg.fill();
        bg.stroke();
        bg.fillColor = Color.WHITE;
        bg.circle(0, 1, r - 1);
        bg.fill();
        root.addChild(base);

        // Orange inner face + 6-tooth mechanical gear
        const face = new Node('SettingsFace');
        face.layer = Layers.Enum.UI_2D;
        face.addComponent(UITransform).setContentSize(innerR * 2 + 10, innerR * 2 + 10);
        const fg = face.addComponent(Graphics);
        fg.fillColor = new Color(204, 114, 12, 255);
        fg.circle(0, -3, innerR);
        fg.fill();
        fg.fillColor = new Color(245, 157, 18, 255);
        fg.circle(0, 2, innerR - 2);
        fg.fill();
        fg.strokeColor = new Color(110, 61, 8, 255);
        fg.lineWidth = 4;
        fg.circle(0, 0, innerR);
        fg.stroke();

        const drawMechanicalGear = (ox: number, oy: number, fill: Color, expand = 0) => {
            fg.fillColor = fill;
            const teeth = 6;
            const toothW = 20 + expand;
            const toothL = 33 + expand * 0.5;
            const coreR = 23 + expand * 0.5;

            for (let i = 0; i < teeth; i++) {
                const a = (i * Math.PI * 2) / teeth + Math.PI / 2;
                const cos = Math.cos(a);
                const sin = Math.sin(a);
                const tx = -sin;
                const ty = cos;
                const hw = toothW * 0.5;
                const rIn = 14;
                const rOut = toothL;

                fg.moveTo(ox + cos * rIn - tx * hw, oy + sin * rIn - ty * hw);
                fg.lineTo(ox + cos * rOut - tx * (hw * 0.86), oy + sin * rOut - ty * (hw * 0.86));
                fg.lineTo(ox + cos * rOut + tx * (hw * 0.86), oy + sin * rOut + ty * (hw * 0.86));
                fg.lineTo(ox + cos * rIn + tx * hw, oy + sin * rIn + ty * hw);
                fg.close();
                fg.fill();
            }
            fg.circle(ox, oy, coreR);
            fg.fill();
        };

        drawMechanicalGear(0, -4, new Color(110, 61, 8, 255), 5);
        drawMechanicalGear(0, 2, new Color(110, 61, 8, 255), 3);
        drawMechanicalGear(0, 2, Color.WHITE, 0);

        fg.fillColor = new Color(110, 61, 8, 255);
        fg.circle(0, 2, 11.5);
        fg.fill();
        fg.fillColor = new Color(245, 157, 18, 255);
        fg.circle(0, 1, 8.5);
        fg.fill();
        root.addChild(face);

        root.on(Node.EventType.TOUCH_START, () => {
            Tween.stopAllByTarget(root);
            tween(root).to(0.06, { scale: new Vec3(0.90, 0.90, 1) }, { easing: 'quadOut' }).start();
        });
        root.on(Node.EventType.TOUCH_CANCEL, () => {
            Tween.stopAllByTarget(root);
            tween(root).to(0.10, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
        });
        root.on(Node.EventType.TOUCH_END, () => {
            Tween.stopAllByTarget(root);
            tween(root)
                .to(0.06, { scale: new Vec3(0.90, 0.90, 1) }, { easing: 'quadOut' })
                .to(0.11, { scale: new Vec3(1.06, 1.06, 1) }, { easing: 'backOut' })
                .to(0.08, { scale: new Vec3(1, 1, 1) }, { easing: 'sineOut' })
                .start();

            const rOp = rippleNode.getComponent(UIOpacity)!;
            Tween.stopAllByTarget(rippleNode);
            Tween.stopAllByTarget(rOp);
            rippleNode.setScale(0.95, 0.95, 1);
            rOp.opacity = 220;
            tween(rippleNode).to(0.30, { scale: new Vec3(1.24, 1.24, 1) }, { easing: 'quadOut' }).start();
            tween(rOp).to(0.30, { opacity: 0 }, { easing: 'quadOut' }).start();

            onClick();
        });
    }

    private buildLevelCTA(x: number, y: number, w: number, h: number, onClick: () => void): void {
        const btn = new Node('HomeLevelCTA');
        btn.layer = Layers.Enum.UI_2D;
        btn.setPosition(x, y, 5);
        btn.addComponent(UITransform).setContentSize(w + 64, h + 64);
        const sp = btn.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        this.node.addChild(btn);

        resources.load('ui/home/level_cta_green/spriteFrame', SpriteFrame, (err, sf) => {
            if (!this.isValid || err || !sf || !sp.isValid) return;
            sp.spriteFrame = sf;
        });

        // Centered bold white "Level X" label with dark-green outline matching reference
        const labelNode = new Node('HomeLevelLabel');
        labelNode.layer = Layers.Enum.UI_2D;
        labelNode.setPosition(0, 6, 1);
        labelNode.addComponent(UITransform).setContentSize(w - 80, 128);
        const lbl = labelNode.addComponent(Label);
        lbl.string = 'Level 1';
        lbl.fontSize = 90;
        lbl.lineHeight = 100;
        lbl.isBold = true;
        lbl.horizontalAlign = Label.HorizontalAlign.CENTER;
        lbl.verticalAlign = Label.VerticalAlign.CENTER;
        lbl.color = Color.WHITE;
        lbl.enableOutline = true;
        lbl.outlineColor = new Color(22, 110, 0, 255);
        lbl.outlineWidth = 8;
        lbl.enableShadow = true;
        lbl.shadowColor = new Color(12, 76, 0, 180);
        lbl.shadowOffset.set(0, -5);
        lbl.shadowBlur = 2;
        btn.addChild(labelNode);
        this.levelLabel = lbl;

        btn.on(Node.EventType.TOUCH_START, () => {
            Tween.stopAllByTarget(btn);
            tween(btn).to(0.06, { scale: new Vec3(0.92, 0.92, 1) }, { easing: 'quadOut' }).start();
        });
        btn.on(Node.EventType.TOUCH_CANCEL, () => {
            Tween.stopAllByTarget(btn);
            tween(btn).to(0.10, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
        });
        btn.on(Node.EventType.TOUCH_END, () => {
            Tween.stopAllByTarget(btn);
            tween(btn)
                .to(0.06, { scale: new Vec3(0.92, 0.92, 1) }, { easing: 'quadOut' })
                .to(0.11, { scale: new Vec3(1.05, 1.05, 1) }, { easing: 'backOut' })
                .to(0.08, { scale: new Vec3(1, 1, 1) }, { easing: 'sineOut' })
                .call(() => onClick())
                .start();
        });
    }
}
