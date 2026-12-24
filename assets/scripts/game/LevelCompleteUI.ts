import {
    _decorator,
    Color,
    Component,
    director,
    Graphics,
    Label,
    Layers,
    Node,
    resources,
    Sprite,
    SpriteFrame,
    tween,
    UIOpacity,
    UITransform,
    Vec3,
    view,
} from 'cc';
import { SoundManager } from './SoundManager';

const { ccclass, property } = _decorator;

/**
 * Pixel-accurate Level Complete Outro matching Screenshot 2 + Level 30 "Coming Soon..." finale.
 * Loads real PNG sprites from assets/resources/outro/:
 *   - ribbon_top.png
 *   - ribbon_bottom.png
 *   - crown.png
 *   - emoji_victory.png
 */
@ccclass('LevelCompleteUI')
export class LevelCompleteUI extends Component {
    @property({ type: Node })
    public puzzleRoot: Node | null = null;

    @property
    public completedLevel = 1;

    @property
    public nextLevel = 2;

    @property
    public totalLevels = 30;

    @property
    public nextLevelScene = 'GameScene';

    @property
    public autoBuildOnStart = false;

    public onContinueCallback: ((nextLevel: number) => void) | null = null;
    public onReplayAllCallback: (() => void) | null = null;

    private root: Node | null = null;
    private isTransitioning = false;

    protected start(): void {
        if (this.autoBuildOnStart) {
            this.show(this.completedLevel);
        }
    }

    /** Smoothly fades out the puzzle board, then presents the Outro screen with victory fanfare. */
    public show(levelNumber?: number): void {
        if (this.isTransitioning) {
            return;
        }
        if (levelNumber !== undefined) {
            this.completedLevel = levelNumber;
            this.nextLevel = levelNumber + 1;
        }
        this.isTransitioning = false;
        this.node.active = true;
        this.node.layer = Layers.Enum.UI_2D;

        const openOutro = () => {
            this.createUI();
            SoundManager.playVictory();
        };

        if (this.puzzleRoot && this.puzzleRoot.isValid) {
            const pOp = this.puzzleRoot.getComponent(UIOpacity) ?? this.puzzleRoot.addComponent(UIOpacity);
            tween(this.puzzleRoot).to(0.22, { scale: new Vec3(0.96, 0.96, 1) }, { easing: 'sineIn' }).start();
            tween(pOp)
                .to(0.26, { opacity: 0 }, { easing: 'quadOut' })
                .call(() => openOutro())
                .start();
        } else {
            openOutro();
        }
    }

    public hide(): void {
        this.node.removeAllChildren();
        this.root = null;
        this.isTransitioning = false;
        this.node.active = false;

        if (this.puzzleRoot && this.puzzleRoot.isValid) {
            this.puzzleRoot.setScale(1, 1, 1);
            const pOp = this.puzzleRoot.getComponent(UIOpacity);
            if (pOp) pOp.opacity = 255;
        }
    }

    private createUI(): void {
        this.node.removeAllChildren();

        const visible = view.getVisibleSize();
        const w = visible.width > 100 ? visible.width : 1440;
        const h = visible.height > 100 ? visible.height : 3200;
        const isFinalOutro = this.completedLevel >= this.totalLevels;

        const root = new Node('LevelCompleteRoot');
        root.layer = Layers.Enum.UI_2D;
        root.addComponent(UITransform).setContentSize(w + 40, h + 40);
        const rootOpacity = root.addComponent(UIOpacity);
        rootOpacity.opacity = 0;
        this.node.addChild(root);
        this.root = root;

        // Warm ivory background matching Screenshot 2
        this.rect(root, 'CreamBackground', 0, 0, w + 40, h + 40, new Color(255, 249, 239, 255));

        // Soft warm radial halo behind the Victory card stack
        this.softGlow(root, 'WarmHalo', 0, h * 0.01, Math.min(w, h) * 0.34);

        // Real PNG bunting ribbons across top edge (Screenshot 2 exact drape)
        const ribbonW = w * 1.06;
        const ribbonH = ribbonW * (420 / 1200);
        this.sprite(root, 'ribbon_top', 0, h * 0.435, ribbonW, ribbonH);
        this.sprite(root, 'ribbon_bottom', 0, h * 0.365, ribbonW, ribbonH);

        // Title ("Level 1\ncompleted !" or "All 30 Levels\nCompleted !")
        const line1 = isFinalOutro ? 'All 30 Levels' : `Level ${this.completedLevel}`;
        const line2 = isFinalOutro ? 'Completed !' : 'completed !';
        const titleSize = Math.round(h * 0.036);
        this.label(root, line1, 0, h * 0.238, w * 0.86, h * 0.055, titleSize, new Color(91, 57, 40, 255), true);
        this.label(root, line2, 0, h * 0.175, w * 0.9, h * 0.055, titleSize, new Color(91, 57, 40, 255), true);

        // Tilted card stack with gold-bordered front Victory card
        const cardY = -h * 0.005;
        const cw = Math.min(w * 0.365, 520);
        const ch = cw * 1.38;

        this.card(root, 'BackCardLeft', -cw * 0.21, cardY - ch * 0.02, cw * 0.94, ch * 0.94, -12, false);
        this.card(root, 'BackCardRight', cw * 0.21, cardY - ch * 0.01, cw * 0.94, ch * 0.94, 11, false);
        const front = this.card(root, 'VictoryCard', 0, cardY, cw, ch, -3, true);

        // Real PNG crown & victory laughing face on front card
        this.sprite(front, 'crown', 0, ch * 0.33, cw * 0.24, cw * 0.24 * (300 / 512));
        this.sprite(front, 'emoji_victory', 0, ch * 0.02, cw * 0.56, cw * 0.56);
        this.label(
            front,
            isFinalOutro ? 'Coming Soon!' : 'Victory!',
            0,
            -ch * 0.33,
            cw * 0.88,
            ch * 0.16,
            isFinalOutro ? Math.round(cw * 0.115) : Math.round(cw * 0.145),
            new Color(91, 65, 52, 255),
            true
        );

        if (isFinalOutro) {
            this.label(
                root,
                'More levels are on the way!',
                0,
                cardY - ch * 0.66,
                w * 0.85,
                h * 0.05,
                Math.round(h * 0.022),
                new Color(139, 102, 82, 255),
                false
            );
        }

        // Crisp glossy green Continue / Replay button matching Screenshot 2
        const btnW = Math.min(w * 0.56, 760);
        const btnH = Math.min(h * 0.072, 210);
        const btnText = isFinalOutro ? 'Replay Level 1' : 'Continue';
        const btn = this.button(root, btnText, 0, -h * 0.305, btnW, btnH, isFinalOutro);

        // Smooth entrance animations
        tween(rootOpacity).to(0.28, { opacity: 255 }, { easing: 'quadOut' }).start();

        front.setScale(0.62, 0.62, 1);
        tween(front)
            .to(0.42, { scale: new Vec3(1.06, 1.06, 1), angle: 0 }, { easing: 'backOut' })
            .to(0.14, { scale: new Vec3(1, 1, 1), angle: -3 }, { easing: 'sineOut' })
            .start();

        btn.setScale(0.84, 0.84, 1);
        tween(btn)
            .delay(0.16)
            .to(0.32, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' })
            .start();
    }

    private sprite(parent: Node, name: string, x: number, y: number, w: number, h: number): void {
        const n = new Node(name);
        n.layer = Layers.Enum.UI_2D;
        n.setPosition(x, y, 2);
        const ut = n.addComponent(UITransform);
        ut.setContentSize(w, h);
        const sp = n.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        parent.addChild(n);

        resources.load(`outro/${name}/spriteFrame`, SpriteFrame, (err, frame) => {
            if (err || !frame) {
                console.error(`[LevelCompleteUI] Missing assets/resources/outro/${name}.png`, err);
                return;
            }
            if (sp.isValid) {
                sp.spriteFrame = frame;
                ut.setContentSize(w, h);
            }
        });
    }

    private card(parent: Node, name: string, x: number, y: number, w: number, h: number, angle: number, gold: boolean): Node {
        const n = new Node(name);
        n.layer = Layers.Enum.UI_2D;
        parent.addChild(n);
        n.setPosition(x, y, gold ? 2 : 1);
        n.angle = angle;
        n.addComponent(UITransform).setContentSize(w, h);
        const g = n.addComponent(Graphics);
        const r = w * 0.085;

        // Soft warm drop shadow
        g.fillColor = new Color(115, 86, 56, 30);
        g.roundRect(-w / 2 + 4, -h / 2 - 10, w, h, r);
        g.fill();

        // Outer border frame
        g.fillColor = gold ? new Color(246, 195, 45, 255) : new Color(235, 224, 206, 255);
        g.roundRect(-w / 2, -h / 2, w, h, r);
        g.fill();

        if (gold) {
            g.lineWidth = 6;
            g.strokeColor = new Color(255, 228, 128, 255);
            g.roundRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8, r * 0.9);
            g.stroke();
        }

        // Inner cream/white card body
        const inset = w * 0.045;
        g.fillColor = gold ? new Color(255, 255, 252, 255) : new Color(255, 250, 240, 255);
        g.roundRect(-w / 2 + inset, -h / 2 + inset, w - inset * 2, h - inset * 2, r * 0.78);
        g.fill();
        return n;
    }

    private softGlow(parent: Node, name: string, x: number, y: number, radius: number): void {
        const n = new Node(name);
        n.layer = Layers.Enum.UI_2D;
        n.setPosition(x, y, 0);
        n.addComponent(UITransform).setContentSize(radius * 2, radius * 2);
        const g = n.addComponent(Graphics);
        g.fillColor = new Color(255, 243, 214, 150);
        g.circle(0, 0, radius);
        g.fill();
        g.fillColor = new Color(255, 248, 228, 130);
        g.circle(0, 0, radius * 0.72);
        g.fill();
        parent.addChild(n);
    }

    private button(parent: Node, text: string, x: number, y: number, w: number, h: number, isFinalOutro: boolean): Node {
        const n = new Node('ContinueButton');
        n.layer = Layers.Enum.UI_2D;
        parent.addChild(n);
        n.setPosition(x, y, 3);
        n.addComponent(UITransform).setContentSize(w, h);
        const g = n.addComponent(Graphics);
        const r = h * 0.28;

        // 3-layer glossy pill shadow + white rim + bright green face
        g.fillColor = new Color(112, 128, 136, 52);
        g.roundRect(-w / 2, -h / 2 - 12, w, h, r);
        g.fill();

        g.fillColor = new Color(204, 218, 222, 255);
        g.roundRect(-w / 2, -h / 2 - 5, w, h, r);
        g.fill();

        g.fillColor = new Color(255, 255, 255, 255);
        g.roundRect(-w / 2, -h / 2 + 2, w, h, r);
        g.fill();

        g.fillColor = new Color(0, 200, 92, 255);
        g.roundRect(-w / 2 + 11, -h / 2 + 12, w - 22, h - 22, r * 0.85);
        g.fill();

        this.label(n, text, 0, 2, w * 0.88, h * 0.78, Math.round(h * 0.41), new Color(255, 255, 255, 255), true);

        n.on(Node.EventType.TOUCH_END, () => this.onActionPressed(isFinalOutro), this);
        return n;
    }

    private onActionPressed(isFinalOutro: boolean): void {
        if (this.isTransitioning || !this.root) {
            return;
        }
        this.isTransitioning = true;

        const btn = this.root.getChildByName('ContinueButton');
        const go = () => {
            const op = this.root!.getComponent(UIOpacity)!;
            tween(op)
                .to(0.24, { opacity: 0 }, { easing: 'quadIn' })
                .call(() => {
                    if (isFinalOutro && this.onReplayAllCallback) {
                        this.hide();
                        this.onReplayAllCallback();
                        return;
                    }
                    if (!isFinalOutro && this.onContinueCallback) {
                        this.hide();
                        this.onContinueCallback(this.nextLevel);
                        return;
                    }
                    director.loadScene(this.nextLevelScene, (err) => {
                        if (err) {
                            this.isTransitioning = false;
                            op.opacity = 255;
                            console.error('[LevelCompleteUI] Cannot load scene:', this.nextLevelScene, err);
                        }
                    });
                })
                .start();
        };

        if (btn) {
            tween(btn)
                .to(0.07, { scale: new Vec3(0.94, 0.94, 1) })
                .to(0.08, { scale: new Vec3(1, 1, 1) })
                .call(go)
                .start();
        } else {
            go();
        }
    }

    private rect(parent: Node, name: string, x: number, y: number, w: number, h: number, color: Color): void {
        const n = new Node(name);
        n.layer = Layers.Enum.UI_2D;
        parent.addChild(n);
        n.setPosition(x, y, 0);
        n.addComponent(UITransform).setContentSize(w, h);
        const g = n.addComponent(Graphics);
        g.fillColor = color;
        g.rect(-w / 2, -h / 2, w, h);
        g.fill();
    }

    private label(
        parent: Node,
        text: string,
        x: number,
        y: number,
        w: number,
        h: number,
        fontSize: number,
        color: Color,
        bold: boolean
    ): void {
        const n = new Node(`Label_${text}`);
        n.layer = Layers.Enum.UI_2D;
        parent.addChild(n);
        n.setPosition(x, y, 3);
        n.addComponent(UITransform).setContentSize(w, h);
        const l = n.addComponent(Label);
        l.string = text;
        l.fontSize = fontSize;
        l.lineHeight = Math.round(fontSize * 1.15);
        l.color = color;
        l.isBold = bold;
        l.horizontalAlign = Label.HorizontalAlign.CENTER;
        l.verticalAlign = Label.VerticalAlign.CENTER;
        l.overflow = Label.Overflow.SHRINK;
    }
}
