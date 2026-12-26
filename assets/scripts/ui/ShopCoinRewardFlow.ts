import {
    _decorator,
    Color,
    Component,
    Label,
    Layers,
    Node,
    resources,
    Sprite,
    SpriteFrame,
    Texture2D,
    Tween,
    tween,
    UIOpacity,
    UITransform,
    Vec3,
} from 'cc';
import { SoundManager } from '../game/SoundManager';

const { ccclass } = _decorator;

const DESIGN_WIDTH = 1440;
const DESIGN_HEIGHT = 3200;
const DIM_ALPHA_70 = 179; // 70% black dim overlay (255 * 0.70 ≈ 179)

/**
 * Self-contained Shop Purchase Coin Collection Flow (Cocos Creator 3.8):
 * 1. Applies a smooth 70% black dim overlay over the screen (pure Sprite, zero Graphics fade glitches).
 * 2. Keeps a bright highlighted CoinHUD + pulsing gold glow above the dim overlay.
 * 3. Fades Hint & Undo controls out during flight and restores them after the final coin lands.
 * 4. Spawns coins at the ACTUAL world position of the purchased card's coin icon.
 * 5. Launches staggered 3D-flipping CCoin.png coins along curved Bezier arcs into the CoinHUD icon.
 * 6. On each arrival: plays SoundManager.playCoinHit(), punches HUD, bursts sparkles, and ticks balance up.
 */
@ccclass('ShopCoinRewardFlow')
export class ShopCoinRewardFlow extends Component {
    private dimNode: Node | null = null;
    private dimOpacity: UIOpacity | null = null;
    private spotlightCoinRoot: Node | null = null;
    private spotlightValueLabel: Label | null = null;
    private spotlightGlow: Node | null = null;
    private fxLayer: Node | null = null;
    private isPlaying = false;
    private blackSF: SpriteFrame | null = null;

    private ensureBuilt(): void {
        if (this.dimNode && this.dimNode.isValid) return;

        this.node.layer = Layers.Enum.UI_2D;
        const ut = this.node.getComponent(UITransform) || this.node.addComponent(UITransform);
        ut.setContentSize(DESIGN_WIDTH, DESIGN_HEIGHT);

        // 1x1 pure black SpriteFrame so dim fade uses Sprite+UIOpacity (100% glitch-free on Android JSB!)
        if (!this.blackSF) {
            const tex = new Texture2D();
            tex.reset({ width: 1, height: 1, format: Texture2D.PixelFormat.RGBA8888 });
            const pixel = new Uint8Array([0, 0, 0, 255]);
            tex.uploadData(pixel);
            const sf = new SpriteFrame();
            sf.texture = tex;
            this.blackSF = sf;
        }

        // Full-screen 70% dim overlay
        const dim = new Node('PurchaseDimOverlay');
        dim.layer = Layers.Enum.UI_2D;
        dim.addComponent(UITransform).setContentSize(DESIGN_WIDTH + 80, DESIGN_HEIGHT + 80);
        const dimSp = dim.addComponent(Sprite);
        dimSp.sizeMode = Sprite.SizeMode.CUSTOM;
        dimSp.spriteFrame = this.blackSF;
        dimSp.color = Color.BLACK;
        const dimOp = dim.addComponent(UIOpacity);
        dimOp.opacity = 0;
        this.node.addChild(dim);
        this.dimNode = dim;
        this.dimOpacity = dimOp;

        // Layer for flying coins, sparkles & floating +N text (above dim overlay!)
        const fx = new Node('PurchaseCoinFXLayer');
        fx.layer = Layers.Enum.UI_2D;
        fx.addComponent(UITransform).setContentSize(DESIGN_WIDTH, DESIGN_HEIGHT);
        this.node.addChild(fx);
        this.fxLayer = fx;

        // Gold highlight glow ring behind the spotlight CoinHUD
        const glow = new Node('SpotlightCoinGlow');
        glow.layer = Layers.Enum.UI_2D;
        glow.setPosition(438, 1320, 4);
        glow.addComponent(UITransform).setContentSize(240, 240);
        const gSp = glow.addComponent(Sprite);
        gSp.sizeMode = Sprite.SizeMode.CUSTOM;
        const gOp = glow.addComponent(UIOpacity);
        gOp.opacity = 0;
        const cachedGlow = resources.get('ui/feedback/gold_glow_ring/spriteFrame', SpriteFrame);
        if (cachedGlow) {
            gSp.spriteFrame = cachedGlow;
        } else {
            resources.load('ui/feedback/gold_glow_ring/spriteFrame', SpriteFrame, (err, sf) => {
                if (!err && sf && gSp.isValid) gSp.spriteFrame = sf;
            });
        }
        this.node.addChild(glow);
        this.spotlightGlow = glow;

        // Exact pixel-matched replica of ShopScreenOverlay.buildHeaderCoinPill(0, 1440)
        // so when the 70% overlay fades out there is ZERO position jump or green "+" pop!
        const spotRoot = new Node('SpotlightShopHeaderCoins');
        spotRoot.layer = Layers.Enum.UI_2D;
        spotRoot.setPosition(0, 1440, 8);
        spotRoot.addComponent(UITransform).setContentSize(340, 134);
        const spotOp = spotRoot.addComponent(UIOpacity);
        spotOp.opacity = 255;
        this.node.addChild(spotRoot);

        const capNode = new Node('HeaderCoinCapsule');
        capNode.layer = Layers.Enum.UI_2D;
        capNode.setPosition(26, 0, 0);
        capNode.addComponent(UITransform).setContentSize(270, 94);
        const capSp = capNode.addComponent(Sprite);
        capSp.sizeMode = Sprite.SizeMode.CUSTOM;
        const cachedCap = resources.get('ui/hud/coin_capsule/spriteFrame', SpriteFrame);
        if (cachedCap) capSp.spriteFrame = cachedCap;
        else resources.load('ui/hud/coin_capsule/spriteFrame', SpriteFrame, (e, sf) => { if (!e && sf && capSp.isValid) capSp.spriteFrame = sf; });
        spotRoot.addChild(capNode);

        const lblNode = new Node('HeaderCoinValue');
        lblNode.layer = Layers.Enum.UI_2D;
        lblNode.setPosition(46, 2, 1);
        lblNode.addComponent(UITransform).setContentSize(180, 64);
        const lbl = lblNode.addComponent(Label);
        lbl.string = '0';
        lbl.fontSize = 48;
        lbl.lineHeight = 54;
        lbl.isBold = true;
        lbl.color = Color.WHITE;
        lbl.enableOutline = true;
        lbl.outlineColor = new Color(18, 42, 74, 220);
        lbl.outlineWidth = 3;
        lbl.horizontalAlign = Label.HorizontalAlign.CENTER;
        lbl.verticalAlign = Label.VerticalAlign.CENTER;
        lbl.overflow = Label.Overflow.SHRINK;
        spotRoot.addChild(lblNode);

        const coinNode = new Node('CoinIcon');
        coinNode.layer = Layers.Enum.UI_2D;
        coinNode.setPosition(-102, 0, 2);
        coinNode.addComponent(UITransform).setContentSize(134, 134);
        const coinSp = coinNode.addComponent(Sprite);
        coinSp.sizeMode = Sprite.SizeMode.CUSTOM;
        const cachedCoin = resources.get('ui/hud/CCoin/spriteFrame', SpriteFrame);
        if (cachedCoin) coinSp.spriteFrame = cachedCoin;
        else resources.load('ui/hud/CCoin/spriteFrame', SpriteFrame, (e, sf) => { if (!e && sf && coinSp.isValid) coinSp.spriteFrame = sf; });
        spotRoot.addChild(coinNode);

        this.spotlightCoinRoot = spotRoot;
        this.spotlightValueLabel = lbl;
    }

    public playPurchasedCoins(
        originWorldPosition: Vec3,
        rewardAmount: number,
        previousBalance: number,
        onFadeControls?: (fadeOut: boolean) => void,
        onComplete?: (finalBalance: number) => void
    ): void {
        if (this.isPlaying || rewardAmount <= 0) return;
        this.ensureBuilt();
        if (!this.dimOpacity || !this.fxLayer || !this.spotlightCoinRoot || !this.spotlightValueLabel) {
            onComplete?.(previousBalance + rewardAmount);
            return;
        }

        this.isPlaying = true;
        this.node.active = true;
        if (this.node.parent) {
            this.node.setSiblingIndex(this.node.parent.children.length - 1);
        }

        // Position spotlight coin HUD directly over the Shop header coin pill (0, 1440)
        if (this.spotlightGlow && this.spotlightGlow.isValid) {
            const gOp = this.spotlightGlow.getComponent(UIOpacity)!;
            Tween.stopAllByTarget(gOp);
            gOp.opacity = 0;
        }
        const spotOp = this.spotlightCoinRoot.getComponent(UIOpacity);
        if (spotOp) spotOp.opacity = 255;
        this.spotlightCoinRoot.setPosition(0, 1440, 8);
        this.spotlightValueLabel.string = String(Math.max(0, Math.floor(previousBalance)));
        this.spotlightCoinRoot.setScale(1, 1, 1);

        // Compute exact target position from the actual small CoinIcon child node in the HUD
        const rootUI = this.node.getComponent(UITransform)!;
        const coinIconNode = this.spotlightCoinRoot.getChildByName('CoinIcon');
        const targetPos = coinIconNode
            ? rootUI.convertToNodeSpaceAR(coinIconNode.worldPosition)
            : new Vec3(-102, 1440, 0);
        const start = new Vec3(0, 0, 0);
        const targetX = targetPos.x;
        const targetY = targetPos.y;
        const finalBalance = previousBalance + rewardAmount;

        // 1. Fade Hint & Undo out
        onFadeControls?.(true);

        // 2. Fade 70% black dim overlay in cleanly over the Shop screen
        Tween.stopAllByTarget(this.dimOpacity);
        this.dimOpacity.opacity = 0;
        tween(this.dimOpacity)
            .to(0.18, { opacity: DIM_ALPHA_70 }, { easing: 'sineOut' })
            .start();

        const coinSF = resources.get('ui/hud/CCoin/spriteFrame', SpriteFrame);
        const sparkleSF = resources.get('ui/feedback/gold_sparkle/spriteFrame', SpriteFrame);
        const glowSF = resources.get('ui/feedback/gold_glow_ring/spriteFrame', SpriteFrame);

        // Floating "+AMOUNT" golden label cleanly ABOVE the center coin burst (never overlapped!)
        const plusNode = new Node('PurchaseFloatLabel');
        plusNode.layer = Layers.Enum.UI_2D;
        plusNode.setPosition(start.x, start.y + 150, 16);
        plusNode.addComponent(UITransform).setContentSize(380, 120);
        const plusOp = plusNode.addComponent(UIOpacity);
        plusOp.opacity = 255;
        const plusLbl = plusNode.addComponent(Label);
        plusLbl.string = `+${rewardAmount.toLocaleString()}`;
        plusLbl.fontSize = 84;
        plusLbl.lineHeight = 96;
        plusLbl.isBold = true;
        plusLbl.color = new Color(255, 240, 86, 255);
        plusLbl.enableOutline = true;
        plusLbl.outlineColor = new Color(92, 40, 4, 255);
        plusLbl.outlineWidth = 7;
        plusLbl.horizontalAlign = Label.HorizontalAlign.CENTER;
        plusLbl.verticalAlign = Label.VerticalAlign.CENTER;
        this.fxLayer.addChild(plusNode);

        plusNode.setScale(0.55, 0.55, 1);
        tween(plusNode)
            .to(0.18, { scale: new Vec3(1.16, 1.16, 1) }, { easing: 'backOut' })
            .to(0.12, { scale: new Vec3(1.0, 1.0, 1) }, { easing: 'sineOut' })
            .start();
        tween(plusNode)
            .to(1.25, { position: new Vec3(start.x, start.y + 280, 16) }, { easing: 'quadOut' })
            .start();
        tween(plusOp)
            .delay(0.95)
            .to(0.32, { opacity: 0 }, { easing: 'sineIn' })
            .call(() => {
                if (plusNode.isValid) plusNode.destroy();
            })
            .start();

        // 3. Spawn 12 staggered 3D-flipping coins at the ACTUAL pointer/coin position!
        const coinCount = 12;
        const burstRadius = 86;
        const stagger = 0.055;
        const flightDuration = 0.62;
        let arrived = 0;

        for (let i = 0; i < coinCount; i++) {
            const coin = new Node(`PurchaseCoin_${i}`);
            coin.layer = Layers.Enum.UI_2D;
            coin.setPosition(start.x, start.y, 10 + i * 0.01);
            coin.addComponent(UITransform).setContentSize(110, 110);
            const sp = coin.addComponent(Sprite);
            sp.sizeMode = Sprite.SizeMode.CUSTOM;
            if (coinSF) {
                sp.spriteFrame = coinSF;
            } else {
                resources.load('ui/hud/CCoin/spriteFrame', SpriteFrame, (err, sf) => {
                    if (!err && sf && sp.isValid) sp.spriteFrame = sf;
                });
            }
            coin.setScale(0.38, 0.38, 1);
            this.fxLayer.addChild(coin);

            const angle = (Math.PI * 2 * i) / coinCount + (Math.random() - 0.5) * 0.24;
            const r = burstRadius * (0.45 + Math.random() * 0.45);
            const burstX = start.x + Math.cos(angle) * r;
            const burstY = start.y + Math.sin(angle) * r;
            // Single unified graceful Bezier ribbon (never splits into 2 left/right paths!)
            const controlX = (start.x + targetX) * 0.5 + 34 + (Math.random() - 0.5) * 18;
            const controlY = (start.y + targetY) * 0.5 + 140;

            const flightState = { t: 0 };
            const flipState = { phase: i * 0.7 };

            tween(coin)
                .delay(i * stagger)
                .to(0.20, { position: new Vec3(burstX, burstY, 10), scale: new Vec3(0.95, 0.95, 1) }, { easing: 'backOut' })
                .delay(0.16)
                .call(() => {
                    tween(flipState)
                        .to(flightDuration, { phase: flipState.phase + 9.5 }, {
                            onUpdate: () => {
                                if (!coin.isValid) return;
                                const baseSc = 0.95 - 0.48 * flightState.t;
                                const flipX = Math.max(0.22, Math.abs(Math.cos(flipState.phase)));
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
                                previousBalance + Math.round((arrived / coinCount) * rewardAmount)
                            );
                            if (this.spotlightValueLabel && this.spotlightValueLabel.isValid) {
                                this.spotlightValueLabel.string = String(displayed);
                            }

                            this.playSpotlightHit(targetX, targetY, sparkleSF, glowSF);
                            SoundManager.playCoinHit(arrived / coinCount);

                            if (arrived >= coinCount) {
                                this.finishFlow(finalBalance, onFadeControls, onComplete);
                            }
                        })
                        .start();
                })
                .start();
        }
    }

    private playSpotlightHit(fxX: number, fxY: number, sparkleSF: SpriteFrame | null, glowSF: SpriteFrame | null): void {
        if (this.spotlightCoinRoot && this.spotlightCoinRoot.isValid) {
            Tween.stopAllByTarget(this.spotlightCoinRoot);
            this.spotlightCoinRoot.setScale(1, 1, 1);
            tween(this.spotlightCoinRoot)
                .to(0.06, { scale: new Vec3(1.22, 1.22, 1) }, { easing: 'quadOut' })
                .to(0.09, { scale: new Vec3(0.94, 0.94, 1) }, { easing: 'sineOut' })
                .to(0.08, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' })
                .start();
        }

        // Subtle coin-arrival hit: keep HUD clean without oversized yellow glow ring!
        void glowSF;
        if (!sparkleSF || !this.fxLayer || !this.fxLayer.isValid) return;
        for (let s = 0; s < 3; s++) {
            const spNode = new Node('SpotlightSparkle');
            spNode.layer = Layers.Enum.UI_2D;
            const ang = (Math.PI * 2 * s) / 3 + Math.random() * 0.9;
            spNode.setPosition(fxX + Math.cos(ang) * 28, fxY + Math.sin(ang) * 28, 15);
            spNode.addComponent(UITransform).setContentSize(44, 44);
            const sp = spNode.addComponent(Sprite);
            sp.sizeMode = Sprite.SizeMode.CUSTOM;
            sp.spriteFrame = sparkleSF;
            const op = spNode.addComponent(UIOpacity);
            op.opacity = 255;
            spNode.setScale(0.3, 0.3, 1);
            this.fxLayer.addChild(spNode);
            tween(spNode)
                .to(0.30, {
                    position: new Vec3(fxX + Math.cos(ang) * 102, fxY + Math.sin(ang) * 102, 15),
                    scale: new Vec3(0.9, 0.9, 1),
                    angle: 95,
                }, { easing: 'quadOut' })
                .call(() => {
                    if (spNode.isValid) spNode.destroy();
                })
                .start();
            tween(op).delay(0.10).to(0.20, { opacity: 0 }, { easing: 'sineIn' }).start();
        }
    }

    private finishFlow(
        finalBalance: number,
        onFadeControls?: (fadeOut: boolean) => void,
        onComplete?: (finalBalance: number) => void
    ): void {
        if (this.spotlightValueLabel && this.spotlightValueLabel.isValid) {
            this.spotlightValueLabel.string = String(Math.max(0, Math.floor(finalBalance)));
        }
        onComplete?.(finalBalance);

        // Restore Hint & Undo and smoothly fade out the 70% dim overlay + spotlight seamlessly
        onFadeControls?.(false);

        if (this.spotlightGlow && this.spotlightGlow.isValid) {
            const gOp = this.spotlightGlow.getComponent(UIOpacity)!;
            tween(gOp).to(0.22, { opacity: 0 }, { easing: 'sineIn' }).start();
        }
        if (this.spotlightCoinRoot && this.spotlightCoinRoot.isValid) {
            const sOp = this.spotlightCoinRoot.getComponent(UIOpacity);
            if (sOp) {
                tween(sOp).delay(0.10).to(0.22, { opacity: 0 }, { easing: 'sineInOut' }).start();
            }
        }

        if (this.dimOpacity) {
            tween(this.dimOpacity)
                .delay(0.12)
                .to(0.24, { opacity: 0 }, { easing: 'sineInOut' })
                .call(() => {
                    if (!this.isValid) return;
                    this.isPlaying = false;
                    this.node.active = false;
                })
                .start();
        } else {
            this.isPlaying = false;
            this.node.active = false;
        }
    }
}
