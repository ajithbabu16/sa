import {
    _decorator,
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
import { SoundManager } from './SoundManager';
import { SaveManager } from './SaveManager';

const { ccclass } = _decorator;

/**
 * Programmatic gameplay HUD matching the supplied Level 1 reference:
 * - Sky-blue playfield background (#4FA3E8).
 * - Top Level tab ("Level 1") + Moves capsule ("Moves | 0").
 * - Clean bottom touch-friendly Hint & Undo buttons.
 * - Toast feedback message for invalid moves / completions.
 */
@ccclass('GameUIManager')
export class GameUIManager extends Component {
    private undoBadgeNode: Node | null = null;
    private undoBadgeLabel: Label | null = null;
    private levelLabel: Label | null = null;
    private movesLabel: Label | null = null;
    private movesInfinityNode: Node | null = null;
    private progressLabel: Label | null = null;
    private toastNode: Node | null = null;
    private toastLabel: Label | null = null;
    private settingsButtonNode: Node | null = null;
    private coinHUDNode: Node | null = null;
    private coinValueLabel: Label | null = null;
    private bottomControlNodes: Node[] = [];

    public onHintClicked: (() => void) | null = null;
    public onUndoClicked: (() => void) | null = null;
    public onRestartClicked: (() => void) | null = null;
    public onDebugFinishClicked: (() => void) | null = null;
    public onSettingsClicked: (() => void) | null = null;
    public onCoinHUDClicked: (() => void) | null = null;

    public buildHUD(parent: Node, width: number, height: number): void {
        // Full-screen gradient background image (no solid Graphics color fill)
        const bgNode = new Node('PlayfieldBg');
        bgNode.layer = Layers.Enum.UI_2D;
        bgNode.setPosition(0, 0, -5);
        const bgUT = bgNode.addComponent(UITransform);
        bgUT.setContentSize(width + 40, height + 40);
        const bgSprite = bgNode.addComponent(Sprite);
        bgSprite.sizeMode = Sprite.SizeMode.CUSTOM;
        parent.addChild(bgNode);
        bgNode.setSiblingIndex(0);

        const applyBg = (sf: SpriteFrame) => {
            if (!bgSprite.isValid) return;
            bgSprite.spriteFrame = sf;
            const rect = sf.rect;
            if (rect.width > 0 && rect.height > 0) {
                const coverScale = Math.max((width + 40) / rect.width, (height + 40) / rect.height);
                bgUT.setContentSize(rect.width * coverScale, rect.height * coverScale);
            }
        };

        const cachedBg = resources.get('branding/game_bg/spriteFrame', SpriteFrame);
        if (cachedBg) {
            applyBg(cachedBg);
        } else {
            resources.load('branding/game_bg/spriteFrame', SpriteFrame, (err, sf) => {
                if (err || !sf) {
                    console.error('[GameUIManager] Missing assets/resources/branding/game_bg.png', err);
                    return;
                }
                applyBg(sf);
            });
        }

        const topY = 1320;

        // 1. Top-Left Circular Glossy Orange Settings Button (left edge aligned flush with column 0 card edge at x=-669)
        this.settingsButtonNode = this.makeSettingsButton(parent, 'SettingsButton', -595, topY, 148, () => {
            SoundManager.playCardLift();
            if (this.onSettingsClicked) {
                this.onSettingsClicked();
            }
        });

        // 2. Top-Center "Level X" arch tab + Split "Moves | COUNT" Double Capsule
        this.buildCenterMovesHUD(parent, 0, topY);

        // 3. Top-Right Coin HUD (CCoin.png + dark slate-blue pill + green "+" badge, right edge flush at +669)
        const coinParts = GameUIManager.createCoinHUD(parent, 520, topY, SaveManager.getCoins(), () => {
            this.onCoinHUDClicked?.();
        });
        this.coinHUDNode = coinParts.root;
        this.coinValueLabel = coinParts.valueLabel;

        // Compact Debug Finish button tucked cleanly at bottom-left beside Reset
        // so the ENTIRE top bar matches Screenshots 1–3 with zero clutter!
        const bottomY = -1210;
        const resetBtn = this.makeButton(parent, 'RestartBtn', 'Reset', -525, bottomY, 196, 92, '#2C75C4', '#164A88', () => {
            this.onRestartClicked?.();
        });
        const finishBtn = this.makeButton(parent, 'DebugFinishBtn', 'Finish', -310, bottomY, 196, 92, '#FFBE2E', '#C98A00', () => {
            this.onDebugFinishClicked?.();
        });

        // Bottom-right exact glossy ORANGE Hint + Undo buttons matching Screenshot 4
        // Wider airy gap matching Screenshot 4 (195 vs 510 = 315px center-to-center)
        const hintBtn = this.makeGlossyOrangeHintButton(parent, 'HintButton', 195, bottomY, 206, () => {
            SoundManager.playCardLift();
            this.onHintClicked?.();
        });

        const undoBtn = this.makeGlossyOrangeUndoButton(parent, 'UndoButton', 510, bottomY, 206, () => {
            this.onUndoClicked?.();
        });

        this.bottomControlNodes = [resetBtn, finishBtn, hintBtn, undoBtn];

        // Toast notification (positioned cleanly above Hint/Undo controls with no overlap)
        const toast = new Node('Toast');
        toast.layer = Layers.Enum.UI_2D;
        toast.setPosition(0, bottomY + 190, 20);
        toast.addComponent(UITransform).setContentSize(1080, 96);
        toast.addComponent(UIOpacity).opacity = 0;
        const tg = toast.addComponent(Graphics);
        tg.fillColor = new Color(23, 77, 138, 240);
        tg.strokeColor = new Color(83, 201, 244, 255);
        tg.lineWidth = 5;
        tg.roundRect(-540, -48, 1080, 96, 40);
        tg.fill();
        tg.stroke();
        this.toastLabel = this.makeLabel(toast, 'ToastText', '', 0, 0, 1000, 80, 38, '#FFFFFF', true);
        parent.addChild(toast);
        this.toastNode = toast;
    }

    public setLevel(levelNumber: number): void {
        if (this.levelLabel) {
            this.levelLabel.string = `Level ${levelNumber}`;
        }
    }

    public setMoves(moves: number): void {
        if (this.movesInfinityNode && this.movesInfinityNode.isValid) {
            this.movesInfinityNode.active = false;
        }
        if (this.movesLabel) {
            this.movesLabel.node.active = true;
            this.movesLabel.string = String(moves);
            this.movesLabel.fontSize = 62;
        }
    }

    /**
     * Smoothly animates a floating "+10" / "+5" badge into the top Moves capsule
     * and ticks the Moves counter cleanly up to finalTotal.
     */
    public animateAddedMoves(added: number, finalTotal: number): void {
        if (added <= 0) {
            this.setMoves(finalTotal);
            return;
        }
        const parent = this.movesLabel?.node.parent?.parent;
        if (parent && parent.isValid) {
            const floatNode = new Node('MovesAddedFloat');
            floatNode.layer = Layers.Enum.UI_2D;
            floatNode.setPosition(135, -90, 20);
            floatNode.addComponent(UITransform).setContentSize(220, 84);
            const op = floatNode.addComponent(UIOpacity);
            op.opacity = 255;
            const lbl = floatNode.addComponent(Label);
            lbl.string = `+${added}`;
            lbl.fontSize = 64;
            lbl.lineHeight = 74;
            lbl.isBold = true;
            lbl.color = new Color(140, 255, 130, 255);
            lbl.enableOutline = true;
            lbl.outlineColor = new Color(4, 48, 22, 255);
            lbl.outlineWidth = 5;
            lbl.horizontalAlign = Label.HorizontalAlign.CENTER;
            lbl.verticalAlign = Label.VerticalAlign.CENTER;
            parent.addChild(floatNode);

            floatNode.setScale(0.6, 0.6, 1);
            tween(floatNode)
                .to(0.16, { scale: new Vec3(1.18, 1.18, 1) }, { easing: 'backOut' })
                .to(0.32, { position: new Vec3(135, -12, 20), scale: new Vec3(0.9, 0.9, 1) }, { easing: 'quadIn' })
                .call(() => {
                    if (floatNode.isValid) floatNode.destroy();
                })
                .start();
            tween(op)
                .delay(0.26)
                .to(0.22, { opacity: 0 }, { easing: 'sineIn' })
                .start();
        }

        const startMoves = Math.max(0, finalTotal - added);
        const state = { val: startMoves };
        tween(state)
            .delay(0.22)
            .to(0.34, { val: finalTotal }, {
                easing: 'quadOut',
                onUpdate: () => {
                    this.setMoves(Math.round(state.val));
                },
            })
            .call(() => {
                this.setMoves(finalTotal);
                const pill = this.movesLabel?.node.parent;
                if (pill && pill.isValid) {
                    Tween.stopAllByTarget(pill);
                    pill.setScale(1, 1, 1);
                    tween(pill)
                        .to(0.08, { scale: new Vec3(1.10, 1.10, 1) }, { easing: 'quadOut' })
                        .to(0.14, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' })
                        .start();
                }
            })
            .start();
    }

    public setMovesInfinite(infinite: boolean): void {
        if (this.movesInfinityNode && this.movesInfinityNode.isValid) {
            this.movesInfinityNode.active = infinite;
        }
        if (this.movesLabel) {
            this.movesLabel.node.active = !infinite;
        }
    }

    public setBottomControlsVisible(visible: boolean): void {
        for (const n of this.bottomControlNodes) {
            if (n && n.isValid) {
                n.active = visible;
            }
        }
    }

    public setBottomControlsOpacity(targetOpacity: number, duration = 0.18): void {
        for (const n of this.bottomControlNodes) {
            if (!n || !n.isValid) continue;
            const op = n.getComponent(UIOpacity) || n.addComponent(UIOpacity);
            Tween.stopAllByTarget(op);
            tween(op).to(duration, { opacity: targetOpacity }, { easing: 'sineInOut' }).start();
        }
    }

    public setSettingsButtonVisible(visible: boolean): void {
        if (this.settingsButtonNode && this.settingsButtonNode.isValid) {
            this.settingsButtonNode.active = visible;
        }
        if (this.coinHUDNode && this.coinHUDNode.isValid) {
            this.coinHUDNode.active = visible;
        }
    }

    public setCoins(coins: number): void {
        if (this.coinValueLabel && this.coinValueLabel.isValid) {
            this.coinValueLabel.string = String(Math.max(0, Math.floor(coins)));
        }
    }

    public setProgress(completed: number, total: number): void {
        if (this.progressLabel) {
            this.progressLabel.string = `Categories: ${completed}/${total}`;
        }
    }

    public setUndoCount(count: number): void {
        if (!this.undoBadgeNode || !this.undoBadgeLabel) {
            return;
        }
        const safe = Math.max(0, Math.floor(count));
        this.undoBadgeNode.active = safe > 0;
        this.undoBadgeLabel.string = safe > 99 ? '99' : String(safe);
    }

    public showToast(message: string, duration = 1.6): void {
        if (!this.toastNode || !this.toastLabel) {
            return;
        }
        this.toastLabel.string = message;
        const op = this.toastNode.getComponent(UIOpacity)!;
        tween(op).stop();
        op.opacity = 0;
        tween(op)
            .to(0.16, { opacity: 255 })
            .delay(duration)
            .to(0.28, { opacity: 0 })
            .start();
    }

    /**
     * Exact pixel-matched reproduction of Screenshot 1:
     * - Raised "Level X" arch tab tucked behind top center (deep navy #064280 + cyan #5CE1FF rim).
     * - Split pill capsule with perfectly smooth semicircular ends (zero pinched roundRect corners),
     *   deep navy 3D bottom lip (#04346B), bright cyan outer border (#5CE1FF),
     *   left sky-cyan half (#2EB9F6), right deep-navy half (#064280), center cyan divider,
     *   and bold pale-ice (#CEF5FF) outlined "Moves" + count labels.
     */
    private buildCenterMovesHUD(parent: Node, cx: number, cy: number): void {
        const container = new Node('CenterMovesHUD');
        container.layer = Layers.Enum.UI_2D;
        container.setPosition(cx, cy, 4);
        container.addComponent(UITransform).setContentSize(600, 220);
        parent.addChild(container);

        // 1. Raised Level arch tab tucked behind top center (raised high so text is NEVER clipped!)
        const tabW = 316;
        const tabH = 78;
        const tabY = 76;
        const tabNode = new Node('LevelTab');
        tabNode.layer = Layers.Enum.UI_2D;
        tabNode.setPosition(0, tabY, 0);
        tabNode.addComponent(UITransform).setContentSize(tabW + 16, tabH + 16);
        const tg = tabNode.addComponent(Graphics);
        tg.fillColor = new Color(6, 66, 128, 255);    // #064280
        tg.strokeColor = new Color(92, 225, 255, 255); // #5CE1FF
        tg.lineWidth = 4;
        tg.roundRect(-tabW * 0.5, -tabH * 0.5, tabW, tabH, 34);
        tg.fill();
        tg.stroke();
        container.addChild(tabNode);

        this.levelLabel = this.makeLabel(tabNode, 'LevelLabel', 'Level 1', 0, 2, 270, 54, 38, '#EAF8FF', true);
        this.levelLabel.enableOutline = true;
        this.levelLabel.outlineColor = new Color(3, 38, 82, 220);
        this.levelLabel.outlineWidth = 2;

        // 2. Main split pill capsule built with pure circle()+rect() primitives
        //    (mathematically flawless semicircular ends — zero arc winding or pinch bugs).
        const pw = 540;
        const ph = 122;
        const r = ph * 0.5;
        const halfFlat = pw * 0.5 - r;

        const fillStadium = (g: Graphics, ox: number, oy: number, w: number, h: number) => {
            const rad = h * 0.5;
            const flat = w * 0.5 - rad;
            g.circle(ox - flat, oy, rad);
            g.circle(ox + flat, oy, rad);
            g.rect(ox - flat, oy - rad, flat * 2, h);
            g.fill();
        };

        const pillNode = new Node('MovesCapsule');
        pillNode.layer = Layers.Enum.UI_2D;
        pillNode.setPosition(0, -14, 1);
        pillNode.addComponent(UITransform).setContentSize(pw + 30, ph + 36);
        const pg = pillNode.addComponent(Graphics);

        // Deep navy 3D bottom lip (#04346B)
        pg.fillColor = new Color(4, 52, 107, 255);
        fillStadium(pg, 0, -10, pw + 4, ph + 2);

        // Bright cyan outer rim (#5CE1FF)
        pg.fillColor = new Color(92, 225, 255, 255);
        fillStadium(pg, 0, 0, pw, ph);

        // Deep navy inner base (#064280)
        const border = 6;
        const innerH = ph - border * 2;
        const ir = innerH * 0.5;
        pg.fillColor = new Color(6, 66, 128, 255);
        fillStadium(pg, 0, 0, pw - border * 2, innerH);

        // Left sky-cyan half (#2EB9F6): left semicircle + flat inner rectangle ending at center seam
        pg.fillColor = new Color(46, 185, 246, 255);
        pg.circle(-halfFlat, 0, ir);
        pg.rect(-halfFlat, -ir, halfFlat - 2, innerH);
        pg.fill();

        // Crisp vertical cyan center divider (#5CE1FF)
        pg.fillColor = new Color(92, 225, 255, 255);
        pg.rect(-3, -ir, 5, innerH);
        pg.fill();
        container.addChild(pillNode);

        // 3. Crisp pale-ice labels with bold dark-navy outlines (exact Screenshot 1 look!)
        const movesTitle = this.makeLabel(pillNode, 'MovesTitle', 'Moves', -pw * 0.25, 1, 220, 76, 48, '#CEF5FF', true);
        movesTitle.enableOutline = true;
        movesTitle.outlineColor = new Color(3, 43, 94, 255);
        movesTitle.outlineWidth = 4;

        this.movesLabel = this.makeLabel(pillNode, 'MovesValue', '0', pw * 0.25, 1, 220, 84, 62, '#CEF5FF', true);
        this.movesLabel.enableOutline = true;
        this.movesLabel.outlineColor = new Color(3, 34, 78, 255);
        this.movesLabel.outlineWidth = 4;

        // Crisp bold vector cyan ∞ infinity icon matching Screenshot 2 exactly!
        const infNode = new Node('MovesInfinityIcon');
        infNode.layer = Layers.Enum.UI_2D;
        infNode.setPosition(pw * 0.25 - 4, 1, 2);
        infNode.addComponent(UITransform).setContentSize(180, 96);
        const ig = infNode.addComponent(Graphics);
        ig.lineCap = Graphics.LineCap.ROUND;
        ig.lineJoin = Graphics.LineJoin.ROUND;

        const drawInfinityPath = (oy: number, rx: number, ry: number) => {
            const steps = 64;
            for (let i = 0; i <= steps; i++) {
                const t = (i / steps) * Math.PI * 2;
                const sinT = Math.sin(t);
                const cosT = Math.cos(t);
                const denom = 1 + sinT * sinT;
                const x = (rx * cosT) / denom;
                const y = oy + (ry * sinT * cosT) / denom;
                if (i === 0) ig.moveTo(x, y);
                else ig.lineTo(x, y);
            }
            ig.close();
        };

        // Deep navy outer shadow & outline matching pill aesthetic
        ig.strokeColor = new Color(3, 30, 72, 255);
        ig.lineWidth = 27;
        drawInfinityPath(-3, 56, 48);
        ig.stroke();

        ig.strokeColor = new Color(3, 38, 88, 255);
        ig.lineWidth = 24;
        drawInfinityPath(0, 56, 48);
        ig.stroke();

        // Bright glowing sky-cyan body (#8CF2FF)
        ig.strokeColor = new Color(140, 242, 255, 255);
        ig.lineWidth = 15;
        drawInfinityPath(0, 56, 48);
        ig.stroke();

        infNode.active = false;
        pillNode.addChild(infNode);
        this.movesInfinityNode = infNode;
    }

    /**
     * Exact match to Screenshot 2: top-left circular 3D glossy orange Settings gear button.
     */
    private makeSettingsButton(
        parent: Node,
        name: string,
        x: number,
        y: number,
        size: number,
        onClick: () => void
    ): Node {
        const root = new Node(name);
        root.layer = Layers.Enum.UI_2D;
        root.setPosition(x, y, 5);
        root.addComponent(UITransform).setContentSize(size + 20, size + 24);
        parent.addChild(root);

        const r = size * 0.5;
        const innerR = r * 0.80;

        const base = new Node('SettingsBase');
        base.layer = Layers.Enum.UI_2D;
        base.addComponent(UITransform).setContentSize(size + 20, size + 28);
        const bg = base.addComponent(Graphics);
        // Drop shadow + grey 3D lip + crisp white circle rim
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
        // White expanding tap ripple ring behind outer white rim (matches Hint/Undo feedback)
        const rippleNode = new Node('SettingsTapRipple');
        rippleNode.layer = Layers.Enum.UI_2D;
        rippleNode.addComponent(UITransform).setContentSize(size + 52, size + 52);
        rippleNode.addComponent(UIOpacity).opacity = 0;
        const rg = rippleNode.addComponent(Graphics);
        rg.strokeColor = new Color(255, 255, 255, 220);
        rg.lineWidth = 7;
        rg.circle(0, 0, r + 6);
        rg.stroke();
        root.addChild(rippleNode);

        root.addChild(base);

        // Orange inner face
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

        // Exact 6-tooth mechanical gear glyph matching Screenshot 5 (flat-topped teeth + 3D brown drop shadow)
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

        // Deep warm-brown 3D drop bevel underneath gear + thin outer outline
        drawMechanicalGear(0, -4, new Color(110, 61, 8, 255), 5);
        drawMechanicalGear(0, 2, new Color(110, 61, 8, 255), 3);
        drawMechanicalGear(0, 2, Color.WHITE, 0);

        // Center gear hole matching Screenshot 5 (brown rim + orange fill)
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
            this.playButtonTapFeedback(root, rippleNode);
            onClick();
        });
        return root;
    }

    /**
     * Exact match to Screenshot 2: dark slate-blue coin capsule + golden diamond coin + green "+" badge.
     */
    /**
     * Exact match to reference Screenshots 1–3 using the user's real CCoin.png asset:
     * dark slate-blue capsule + crisp gold "W" coin + glossy green "+" badge.
     */
    public static createCoinHUD(
        parent: Node,
        x: number,
        y: number,
        amount: number,
        onClick?: () => void
    ): { root: Node; valueLabel: Label } {
        const root = new Node('CoinHUD');
        root.layer = Layers.Enum.UI_2D;
        root.setPosition(x, y, 5);
        root.addComponent(UITransform).setContentSize(304, 134);
        parent.addChild(root);

        const rootOp = root.addComponent(UIOpacity);
        rootOp.opacity = 0;

        const capPath = 'ui/hud/coin_capsule/spriteFrame';
        const coinPath = 'ui/hud/CCoin/spriteFrame';
        const plusPath = 'ui/hud/coin_plus/spriteFrame';

        // Dark slate-blue horizontal stadium capsule (pure Sprite — zero Graphics fade glitch on transitions!)
        const capW = 248;
        const capH = 88;
        const cap = new Node('CoinCapsule');
        cap.layer = Layers.Enum.UI_2D;
        cap.setPosition(36, 0, 0);
        cap.addComponent(UITransform).setContentSize(capW, capH);
        const capSp = cap.addComponent(Sprite);
        capSp.sizeMode = Sprite.SizeMode.CUSTOM;
        root.addChild(cap);

        const lblNode = new Node('CoinValue');
        lblNode.layer = Layers.Enum.UI_2D;
        lblNode.setPosition(22, 1, 1);
        lblNode.addComponent(UITransform).setContentSize(148, 56);
        const valueLabel = lblNode.addComponent(Label);
        valueLabel.string = String(Math.max(0, Math.floor(amount)));
        valueLabel.fontSize = 42;
        valueLabel.lineHeight = 50;
        valueLabel.isBold = true;
        valueLabel.color = Color.WHITE;
        valueLabel.horizontalAlign = Label.HorizontalAlign.CENTER;
        valueLabel.verticalAlign = Label.VerticalAlign.CENTER;
        valueLabel.overflow = Label.Overflow.SHRINK;
        cap.addChild(lblNode);

        // Real CCoin.png Sprite overlapping left edge of capsule
        const coin = new Node('CoinIcon');
        coin.layer = Layers.Enum.UI_2D;
        coin.setPosition(-82, 0, 2);
        const coinUT = coin.addComponent(UITransform);
        coinUT.setContentSize(128, 128);
        const coinSp = coin.addComponent(Sprite);
        coinSp.sizeMode = Sprite.SizeMode.CUSTOM;
        root.addChild(coin);

        // Exact glossy green "+" badge PNG (NO white outer ring, pure Sprite for smooth fade!)
        const plus = new Node('CoinPlusBadge');
        plus.layer = Layers.Enum.UI_2D;
        plus.setPosition(-42, -38, 4);
        plus.addComponent(UITransform).setContentSize(64, 64);
        const plusSp = plus.addComponent(Sprite);
        plusSp.sizeMode = Sprite.SizeMode.CUSTOM;
        root.addChild(plus);

        // Atomic Frame-0 binding: apply cached sprites synchronously FIRST so CoinHUD
        // NEVER flashes bare "825" text or pops in piece-by-piece on launch / relaunch!
        let remaining = 3;
        const markReady = () => {
            remaining--;
            if (remaining <= 0 && rootOp.isValid) {
                rootOp.opacity = 255;
            }
        };

        const bindSprite = (path: string, sp: Sprite) => {
            const cached = resources.get(path, SpriteFrame);
            if (cached) {
                if (sp.isValid) sp.spriteFrame = cached;
                markReady();
                return;
            }
            resources.load(path, SpriteFrame, (err, sf) => {
                if (!err && sf && sp.isValid) {
                    sp.spriteFrame = sf;
                }
                markReady();
            });
        };

        bindSprite(capPath, capSp);
        bindSprite(coinPath, coinSp);
        bindSprite(plusPath, plusSp);

        // Whole-HUD tap feedback
        root.on(Node.EventType.TOUCH_START, () => {
            Tween.stopAllByTarget(root);
            tween(root).to(0.06, { scale: new Vec3(0.92, 0.92, 1) }, { easing: 'quadOut' }).start();
        });
        root.on(Node.EventType.TOUCH_CANCEL, () => {
            Tween.stopAllByTarget(root);
            tween(root).to(0.10, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
        });
        root.on(Node.EventType.TOUCH_END, () => {
            SoundManager.playCardLift();
            Tween.stopAllByTarget(root);
            tween(root)
                .to(0.06, { scale: new Vec3(0.92, 0.92, 1) }, { easing: 'quadOut' })
                .to(0.10, { scale: new Vec3(1.05, 1.05, 1) }, { easing: 'backOut' })
                .to(0.08, { scale: new Vec3(1, 1, 1) }, { easing: 'sineOut' })
                .start();
            onClick?.();
        });

        return { root, valueLabel };
    }

    private buildCoinHUDUnused(parent: Node, x: number, y: number, amountText: string): Node {
        const root = new Node('CoinHUD');
        root.layer = Layers.Enum.UI_2D;
        root.setPosition(x, y, 5);
        root.addComponent(UITransform).setContentSize(310, 130);
        parent.addChild(root);

        // Dark slate-blue horizontal capsule
        const cap = new Node('CoinCapsule');
        cap.layer = Layers.Enum.UI_2D;
        cap.setPosition(28, 0, 0);
        cap.addComponent(UITransform).setContentSize(230, 82);
        const cg = cap.addComponent(Graphics);
        cg.fillColor = new Color(68, 98, 122, 235);
        cg.strokeColor = new Color(115, 152, 180, 170);
        cg.lineWidth = 3;
        cg.roundRect(-115, -41, 230, 82, 41);
        cg.fill();
        cg.stroke();
        root.addChild(cap);
        this.makeLabel(cap, 'CoinValue', amountText, 18, 0, 150, 60, 42, '#FFFFFF', true);

        // Glossy gold coin overlapping left edge of capsule
        const coin = new Node('CoinIcon');
        coin.layer = Layers.Enum.UI_2D;
        coin.setPosition(-92, 0, 2);
        coin.addComponent(UITransform).setContentSize(124, 124);
        const g = coin.addComponent(Graphics);
        // Shadow
        g.fillColor = new Color(18, 46, 86, 75);
        g.circle(0, -6, 56);
        g.fill();
        // Outer deep gold ring
        g.fillColor = new Color(204, 142, 0, 255);
        g.circle(0, 0, 56);
        g.fill();
        // Bright gold body
        g.fillColor = new Color(255, 212, 34, 255);
        g.circle(0, 2, 48);
        g.fill();
        // Crisp 4-point star emblem inside coin
        g.fillColor = new Color(255, 240, 120, 255);
        g.strokeColor = new Color(214, 148, 0, 220);
        g.lineWidth = 3;
        const star = (rOuter: number, rInner: number) => {
            for (let i = 0; i < 8; i++) {
                const rad = (i * Math.PI) / 4;
                const rr = i % 2 === 0 ? rOuter : rInner;
                const px = Math.cos(rad) * rr;
                const py = 2 + Math.sin(rad) * rr;
                if (i === 0) g.moveTo(px, py);
                else g.lineTo(px, py);
            }
            g.close();
        };
        star(29, 11);
        g.fill();
        g.stroke();
        root.addChild(coin);

        // Small glossy green "+" badge at bottom-right of coin
        const plus = new Node('CoinPlusBadge');
        plus.layer = Layers.Enum.UI_2D;
        plus.setPosition(-54, -36, 4);
        plus.addComponent(UITransform).setContentSize(50, 50);
        const pg = plus.addComponent(Graphics);
        pg.fillColor = new Color(18, 122, 34, 255);
        pg.circle(0, -2, 22);
        pg.fill();
        pg.fillColor = new Color(34, 212, 66, 255);
        pg.strokeColor = Color.WHITE;
        pg.lineWidth = 3;
        pg.circle(0, 0, 21);
        pg.fill();
        pg.stroke();
        // White "+" glyph
        pg.strokeColor = Color.WHITE;
        pg.lineWidth = 6;
        pg.lineCap = Graphics.LineCap.ROUND;
        pg.moveTo(-9, 0);
        pg.lineTo(9, 0);
        pg.moveTo(0, -9);
        pg.lineTo(0, 9);
        pg.stroke();
        root.addChild(plus);

        return root;
    }

    /**
     * Exact pixel-matched 3D glossy marigold-orange button shell with:
     * - soft shadow, dark cool-grey outer hairline, thick light-grey 3D lip, pure white frame,
     * - dark warm-brown inner border stroke (#6E3D08), burnt-amber bevel, smooth #F59D12 face.
     */
    private createOrangeButtonShell(
        parent: Node,
        name: string,
        x: number,
        y: number,
        size: number
    ): { root: Node; faceNode: Node; rippleNode: Node } {
        const root = new Node(name);
        root.layer = Layers.Enum.UI_2D;
        root.setPosition(x, y, 6);
        root.addComponent(UITransform).setContentSize(size + 30, size + 30);
        parent.addChild(root);

        const outerR = size * 0.34;
        const innerSize = size * 0.80;
        const innerR = innerSize * 0.29;
        const lipOffset = size * 0.055;

        // 1. Expanding white-gold tap ripple ring (behind button)
        const rippleNode = new Node('TapRipple');
        rippleNode.layer = Layers.Enum.UI_2D;
        rippleNode.addComponent(UITransform).setContentSize(size + 70, size + 70);
        const rg = rippleNode.addComponent(Graphics);
        rg.strokeColor = new Color(255, 245, 190, 230);
        rg.lineWidth = 10;
        rg.roundRect(-size * 0.5, -size * 0.5, size, size, outerR);
        rg.stroke();
        rippleNode.addComponent(UIOpacity).opacity = 0;
        root.addChild(rippleNode);

        // 2. Stationary crisp white outer 3D squircle frame with grey lower bevel + hairline outline
        const borderNode = new Node('WhiteBorder');
        borderNode.layer = Layers.Enum.UI_2D;
        borderNode.addComponent(UITransform).setContentSize(size + 24, size + 36);
        const bg = borderNode.addComponent(Graphics);

        // Soft blue-grey drop shadow underneath
        bg.fillColor = new Color(18, 46, 86, 95);
        bg.roundRect(-size * 0.5, -size * 0.5 - lipOffset - 10, size, size, outerR);
        bg.fill();

        // Dark cool-grey outer hairline around lower 3D lip
        bg.fillColor = new Color(214, 218, 224, 255);
        bg.strokeColor = new Color(102, 108, 118, 255);
        bg.lineWidth = 4;
        bg.roundRect(-size * 0.5, -size * 0.5 - lipOffset, size, size, outerR);
        bg.fill();
        bg.stroke();

        // Pure crisp white upper rim frame
        bg.fillColor = Color.WHITE;
        bg.roundRect(-size * 0.5, -size * 0.5 + 2, size, size - 2, outerR);
        bg.fill();

        // Subtle inner shadow groove right beneath orange face
        bg.fillColor = new Color(192, 198, 206, 200);
        bg.roundRect(-innerSize * 0.5 - 3, -innerSize * 0.5 - 6, innerSize + 6, innerSize + 4, innerR + 3);
        bg.fill();
        root.addChild(borderNode);

        // 3. Smooth glossy marigold-orange inner face (animates on press!)
        const faceNode = new Node('OrangeFace');
        faceNode.layer = Layers.Enum.UI_2D;
        faceNode.addComponent(UITransform).setContentSize(innerSize + 12, innerSize + 16);
        const fg = faceNode.addComponent(Graphics);

        // Lower burnt-amber depth bevel
        fg.fillColor = new Color(204, 114, 12, 255);
        fg.roundRect(-innerSize * 0.5, -innerSize * 0.5 - 5, innerSize, innerSize + 2, innerR);
        fg.fill();

        // Main smooth warm marigold-orange body (#F59D12)
        fg.fillColor = new Color(245, 157, 18, 255);
        fg.roundRect(-innerSize * 0.5, -innerSize * 0.5 + 3, innerSize, innerSize - 4, innerR);
        fg.fill();

        // Subtle warm golden top inner edge highlight
        fg.strokeColor = new Color(255, 206, 84, 210);
        fg.lineWidth = 4;
        fg.roundRect(-innerSize * 0.5 + 5, -innerSize * 0.5 + 8, innerSize - 10, innerSize - 14, innerR * 0.88);
        fg.stroke();

        // Crisp dark warm-brown border stroke hugging the entire orange squircle (#6E3D08)
        fg.strokeColor = new Color(110, 61, 8, 255);
        fg.lineWidth = 5;
        fg.roundRect(-innerSize * 0.5, -innerSize * 0.5 - 3, innerSize, innerSize + 4, innerR);
        fg.stroke();
        root.addChild(faceNode);

        return { root, faceNode, rippleNode };
    }

    private playButtonTapFeedback(targetNode: Node, rippleNode: Node): void {
        Tween.stopAllByTarget(targetNode);
        tween(targetNode)
            .to(0.06, { scale: new Vec3(0.90, 0.90, 1) }, { easing: 'quadOut' })
            .to(0.11, { scale: new Vec3(1.06, 1.06, 1) }, { easing: 'backOut' })
            .to(0.08, { scale: new Vec3(1, 1, 1) }, { easing: 'sineOut' })
            .start();

        const rOp = rippleNode.getComponent(UIOpacity)!;
        Tween.stopAllByTarget(rippleNode);
        Tween.stopAllByTarget(rOp);
        rippleNode.setScale(0.95, 0.95, 1);
        rOp.opacity = 220;
        tween(rippleNode)
            .to(0.30, { scale: new Vec3(1.24, 1.24, 1) }, { easing: 'quadOut' })
            .start();
        tween(rOp)
            .to(0.30, { opacity: 0 }, { easing: 'quadOut' })
            .start();
    }

    private makeGlossyOrangeHintButton(
        parent: Node,
        name: string,
        x: number,
        y: number,
        size: number,
        onClick: () => void
    ): Node {
        const { root, faceNode, rippleNode } = this.createOrangeButtonShell(parent, name, x, y, size);

        // Outlined white lightbulb glyph matching reference exactly
        const iconNode = new Node('HintIcon');
        iconNode.layer = Layers.Enum.UI_2D;
        iconNode.addComponent(UITransform).setContentSize(size, size);
        const g = iconNode.addComponent(Graphics);
        const outlineColor = new Color(106, 59, 8, 255); // #6A3B08

        // 5 small outlined capsule sun-rays around top & sides
        const angles = [90, 136, 44, 180, 0];
        for (const deg of angles) {
            const rad = (deg * Math.PI) / 180;
            const cx = Math.cos(rad) * 44;
            const cy = 6 + Math.sin(rad) * 44;
            const rx = Math.cos(rad) * 7;
            const ry = Math.sin(rad) * 7;

            // Dark brown outer stroke
            g.strokeColor = outlineColor;
            g.lineCap = Graphics.LineCap.ROUND;
            g.lineWidth = 17;
            g.moveTo(cx - rx, cy - ry);
            g.lineTo(cx + rx, cy + ry);
            g.stroke();

            // Crisp white inner fill
            g.strokeColor = Color.WHITE;
            g.lineWidth = 9;
            g.moveTo(cx - rx, cy - ry);
            g.lineTo(cx + rx, cy + ry);
            g.stroke();
        }

        // Bulb outer dark-brown silhouette stroke
        g.fillColor = outlineColor;
        g.circle(0, 6, 31);
        g.fill();
        g.roundRect(-19, -29, 38, 28, 9);
        g.fill();
        g.roundRect(-15, -39, 30, 12, 6);
        g.fill();

        // Crisp pure-white bulb inner fill
        g.fillColor = Color.WHITE;
        g.circle(0, 6, 26);
        g.fill();
        g.roundRect(-14, -24, 28, 24, 6);
        g.fill();
        g.roundRect(-10, -34, 20, 7, 3.5);
        g.fill();

        // Crisp inner screw divider line
        g.strokeColor = outlineColor;
        g.lineWidth = 4;
        g.moveTo(-14, -23);
        g.lineTo(14, -23);
        g.stroke();
        root.addChild(iconNode);

        // Top-right white circular badge with bold black Play triangle (exact match to Screenshot 4!)
        const badge = new Node('HintPlayBadge');
        badge.layer = Layers.Enum.UI_2D;
        badge.setPosition(size * 0.36, size * 0.40, 8);
        badge.addComponent(UITransform).setContentSize(76, 76);
        const pb = badge.addComponent(Graphics);
        pb.fillColor = new Color(30, 40, 56, 75);
        pb.circle(0, -4, 34);
        pb.fill();
        pb.fillColor = Color.WHITE;
        pb.strokeColor = new Color(72, 76, 84, 255);
        pb.lineWidth = 4;
        pb.circle(0, 0, 33);
        pb.fill();
        pb.stroke();
        // Bold black play triangle pointing right
        pb.fillColor = new Color(18, 18, 20, 255);
        pb.moveTo(-9, 15);
        pb.lineTo(16, 0);
        pb.lineTo(-9, -15);
        pb.close();
        pb.fill();
        root.addChild(badge);

        root.on(Node.EventType.TOUCH_START, () => {
            Tween.stopAllByTarget(root);
            tween(root).to(0.06, { scale: new Vec3(0.90, 0.90, 1) }, { easing: 'quadOut' }).start();
        });
        root.on(Node.EventType.TOUCH_CANCEL, () => {
            Tween.stopAllByTarget(root);
            tween(root).to(0.10, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
        });
        root.on(Node.EventType.TOUCH_END, () => {
            this.playButtonTapFeedback(root, rippleNode);
            onClick();
        });

        return root;
    }

    private makeGlossyOrangeUndoButton(
        parent: Node,
        name: string,
        x: number,
        y: number,
        size: number,
        onClick: () => void
    ): Node {
        const { root, faceNode, rippleNode } = this.createOrangeButtonShell(parent, name, x, y, size);

        // Outlined crisp white curved left-pointing undo arrow (exact match!)
        const iconNode = new Node('UndoIcon');
        iconNode.layer = Layers.Enum.UI_2D;
        iconNode.addComponent(UITransform).setContentSize(size, size);
        const g = iconNode.addComponent(Graphics);
        const outlineColor = new Color(106, 59, 8, 255); // #6A3B08

        const buildArrowPath = () => {
            g.moveTo(-48, 8);
            g.lineTo(-8, 38);
            g.lineTo(-8, 19);
            g.quadraticCurveTo(44, 19, 46, -29);
            g.quadraticCurveTo(22, -5, -8, -5);
            g.lineTo(-8, -23);
            g.close();
        };

        // Dark warm-brown outer outline + pure white fill
        g.strokeColor = outlineColor;
        g.lineJoin = Graphics.LineJoin.ROUND;
        g.lineWidth = 10;
        buildArrowPath();
        g.stroke();

        g.fillColor = Color.WHITE;
        buildArrowPath();
        g.fill();
        root.addChild(iconNode);

        // Live red undo-count badge in top-right corner (pure Sprite — atomic reveal, ZERO bare text flash!)
        const badge = new Node('UndoBadge');
        badge.layer = Layers.Enum.UI_2D;
        badge.setPosition(size * 0.36, size * 0.40, 8);
        badge.addComponent(UITransform).setContentSize(82, 82);
        const badgeOp = badge.addComponent(UIOpacity);
        badgeOp.opacity = 0;
        const badgeSp = badge.addComponent(Sprite);
        badgeSp.sizeMode = Sprite.SizeMode.CUSTOM;
        this.undoBadgeLabel = this.makeLabel(badge, 'UndoCount', '0', 0, 2, 58, 58, 38, '#FFFFFF', true);
        badge.active = false;
        root.addChild(badge);
        this.undoBadgeNode = badge;

        const badgePath = 'ui/hud/undo_red_badge/spriteFrame';
        const cachedBadge = resources.get(badgePath, SpriteFrame);
        if (cachedBadge) {
            badgeSp.spriteFrame = cachedBadge;
            badgeOp.opacity = 255;
        } else {
            resources.load(badgePath, SpriteFrame, (err, sf) => {
                if (!err && sf && badgeSp.isValid) {
                    badgeSp.spriteFrame = sf;
                    if (badgeOp.isValid) badgeOp.opacity = 255;
                }
            });
        }

        root.on(Node.EventType.TOUCH_START, () => {
            Tween.stopAllByTarget(root);
            tween(root).to(0.06, { scale: new Vec3(0.90, 0.90, 1) }, { easing: 'quadOut' }).start();
        });
        root.on(Node.EventType.TOUCH_CANCEL, () => {
            Tween.stopAllByTarget(root);
            tween(root).to(0.10, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
        });
        root.on(Node.EventType.TOUCH_END, () => {
            this.playButtonTapFeedback(root, rippleNode);
            onClick();
        });

        return root;
    }

    private makeButton(
        parent: Node,
        name: string,
        text: string,
        x: number,
        y: number,
        w: number,
        h: number,
        fill: string,
        stroke: string,
        onClick: () => void
    ): Node {
        const btn = this.makeRoundRect(parent, name, x, y, w, h, fill, stroke, 6, 38);
        const btnOp = btn.addComponent(UIOpacity);
        btnOp.opacity = 255;
        this.makeLabel(btn, `${name}_Label`, text, 0, 2, w - 30, h - 20, 44, '#FFFFFF', true);
        btn.on(Node.EventType.TOUCH_START, () => {
            Tween.stopAllByTarget(btn);
            Tween.stopAllByTarget(btnOp);
            tween(btn).to(0.06, { scale: new Vec3(0.91, 0.91, 1) }, { easing: 'quadOut' }).start();
            btnOp.opacity = 225;
        });
        btn.on(Node.EventType.TOUCH_CANCEL, () => {
            Tween.stopAllByTarget(btn);
            Tween.stopAllByTarget(btnOp);
            tween(btn).to(0.10, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
            tween(btnOp).to(0.10, { opacity: 255 }, { easing: 'quadOut' }).start();
        });
        btn.on(Node.EventType.TOUCH_END, () => {
            SoundManager.playCardLift();
            Tween.stopAllByTarget(btn);
            Tween.stopAllByTarget(btnOp);
            tween(btnOp).to(0.14, { opacity: 255 }, { easing: 'quadOut' }).start();
            tween(btn)
                .to(0.06, { scale: new Vec3(0.90, 0.90, 1) }, { easing: 'quadOut' })
                .to(0.11, { scale: new Vec3(1.06, 1.06, 1) }, { easing: 'backOut' })
                .to(0.08, { scale: new Vec3(1, 1, 1) }, { easing: 'sineOut' })
                .start();
            onClick();
        });
        return btn;
    }

    private makeRoundRect(
        parent: Node,
        name: string,
        x: number,
        y: number,
        w: number,
        h: number,
        fill: string,
        stroke: string,
        lineWidth: number,
        radius: number
    ): Node {
        const n = new Node(name);
        n.layer = Layers.Enum.UI_2D;
        n.setPosition(x, y, 0);
        n.addComponent(UITransform).setContentSize(w, h);
        const g = n.addComponent(Graphics);
        g.fillColor = new Color().fromHEX(fill);
        g.strokeColor = new Color().fromHEX(stroke);
        g.lineWidth = lineWidth;
        g.roundRect(-w / 2, -h / 2, w, h, Math.min(radius, w / 2, h / 2));
        g.fill();
        if (lineWidth > 0) g.stroke();
        parent.addChild(n);
        return n;
    }

    private makeLabel(
        parent: Node,
        name: string,
        text: string,
        x: number,
        y: number,
        w: number,
        h: number,
        fontSize: number,
        color: string,
        bold: boolean
    ): Label {
        const n = new Node(name);
        n.layer = Layers.Enum.UI_2D;
        n.setPosition(x, y, 0);
        n.addComponent(UITransform).setContentSize(w, h);
        const l = n.addComponent(Label);
        l.string = text;
        l.fontSize = fontSize;
        l.lineHeight = Math.round(fontSize * 1.15);
        l.color = new Color().fromHEX(color);
        l.isBold = bold;
        l.horizontalAlign = Label.HorizontalAlign.CENTER;
        l.verticalAlign = Label.VerticalAlign.CENTER;
        l.overflow = Label.Overflow.SHRINK;
        parent.addChild(n);
        return l;
    }
}
