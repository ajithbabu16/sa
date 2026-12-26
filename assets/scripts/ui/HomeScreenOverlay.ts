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
    private coinValueLabel: Label | null = null;
    private overlayOpacity: UIOpacity | null = null;
    private isTransitioning = false;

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

    public syncCoins(): void {
        if (this.coinValueLabel && this.coinValueLabel.isValid) {
            this.coinValueLabel.string = String(SaveManager.getCoins());
        }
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
