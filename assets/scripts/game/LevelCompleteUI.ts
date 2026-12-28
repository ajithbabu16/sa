import {
    _decorator,
    BlockInputEvents,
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
    Tween,
    tween,
    UIOpacity,
    UITransform,
    Vec3,
    view,
} from 'cc';
import { SoundManager } from './SoundManager';

const { ccclass, property } = _decorator;

/**
 * Studio-quality Victory Outro screen matching the reference design across Levels 1–30:
 * - Full-screen radiant sunburst, top party bunting, confetti, and bottom floral corners (outro_bg.png).
 * - Continuously rotating golden sunburst sheen rays behind the Victory card stack.
 * - Gleaming royal crown + red-and-cream ribbon banner (outro_ribbon_banner.png) with centered Level text.
 * - Smooth fade/scale entrance for the gold-bordered Victory card stack (zero thin-sliver flash).
 * - Crisp twinkling 4-point golden sparkles and clean fade-out transition directly into the next level.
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
    private runToken = 0;

    protected start(): void {
        if (this.autoBuildOnStart) {
            this.show(this.completedLevel);
        }
    }

    /**
     * Smoothly dissolves the Outro screen over the ENTIRE puzzle board (Sprites + Labels + Graphics
     * all fade uniformly with zero Cocos 3.8 Graphics UIOpacity glitches!), then hides puzzleRoot.
     */
    public show(levelNumber?: number): void {
        if (this.isTransitioning) {
            return;
        }
        if (levelNumber !== undefined) {
            this.completedLevel = levelNumber;
            this.nextLevel = levelNumber + 1;
        }
        this.isTransitioning = false;
        this.runToken++;
        const token = this.runToken;
        this.node.active = true;
        this.node.layer = Layers.Enum.UI_2D;
        if (this.node.parent) {
            this.node.setSiblingIndex(this.node.parent.children.length - 1);
        }

        this.createUI(token);
        SoundManager.playVictory();

        // IMPORTANT (Android Native/GLES bug fix): NEVER set puzzleRoot.active = false!
        // Toggling active off/on drops cc.Graphics GPU buffers in Cocos 3.8 native JSB,
        // making HUD pills, buttons, and category slots vanish until app restart.
        // LevelCompleteRoot has BlockInputEvents + full-screen opaque outro_bg.png.
        if (this.puzzleRoot && this.puzzleRoot.isValid) {
            Tween.stopAllByTarget(this.puzzleRoot);
            tween(this.puzzleRoot)
                .to(0.32, { scale: new Vec3(0.96, 0.96, 1) }, { easing: 'sineOut' })
                .start();
        }
    }

    public hide(): void {
        this.runToken++;
        this.stopAllTweensRecursive(this.root);
        this.node.removeAllChildren();
        this.root = null;
        this.isTransitioning = false;
        this.node.active = false;

        if (this.puzzleRoot && this.puzzleRoot.isValid) {
            Tween.stopAllByTarget(this.puzzleRoot);
            this.puzzleRoot.active = true;
            this.puzzleRoot.setScale(1, 1, 1);
            const pOp = this.puzzleRoot.getComponent(UIOpacity);
            if (pOp && pOp.isValid) {
                Tween.stopAllByTarget(pOp);
                pOp.opacity = 255;
            }
        }
    }

    private stopAllTweensRecursive(node: Node | null): void {
        if (!node || !node.isValid) return;
        Tween.stopAllByTarget(node);
        const op = node.getComponent(UIOpacity);
        if (op && op.isValid) {
            Tween.stopAllByTarget(op);
        }
        for (const child of node.children) {
            this.stopAllTweensRecursive(child);
        }
    }

    private createUI(token: number): void {
        this.stopAllTweensRecursive(this.root);
        this.node.removeAllChildren();

        const visible = view.getVisibleSize();
        const w = visible.width > 100 ? visible.width : 1440;
        const h = visible.height > 100 ? visible.height : 3200;
        const isFinalOutro = this.completedLevel >= this.totalLevels;

        const root = new Node('LevelCompleteRoot');
        root.layer = Layers.Enum.UI_2D;
        root.addComponent(UITransform).setContentSize(w + 40, h + 40);
        root.addComponent(BlockInputEvents);
        const rootOpacity = root.addComponent(UIOpacity);
        rootOpacity.opacity = 0;
        this.node.addChild(root);
        this.root = root;

        // 1. Full-screen radiant sunburst + bunting + corner daisies background
        this.coverSprite(root, 'outro/outro_bg/spriteFrame', 'OutroBg', w + 40, h + 40, 0, token);

        const cardY = -Math.min(h * 0.015, 45);

        // 2. Continuously ROTATING soft-feathered golden ray wheel behind the Victory card stack!
        const raysNode = this.loadSpriteNode(
            root,
            'outro/outro_rays/spriteFrame',
            'RotatingSunburst',
            0,
            cardY,
            1240,
            1240,
            1,
            false,
            token
        );
        const raysOp = raysNode.addComponent(UIOpacity);
        raysOp.opacity = 0;
        tween(raysNode).by(14, { angle: -360 }).repeatForever().start();
        tween(raysOp)
            .delay(0.28)
            .to(0.26, { opacity: 225 }, { easing: 'sineOut' })
            .call(() => {
                if (!raysNode.isValid || token !== this.runToken) return;
                tween(raysOp)
                    .to(2.0, { opacity: 255 }, { easing: 'sineInOut' })
                    .to(2.0, { opacity: 175 }, { easing: 'sineInOut' })
                    .union()
                    .repeatForever()
                    .start();
            })
            .start();

        // Soft pulsing warm golden halo ring
        const glowRing = this.loadSpriteNode(root, 'ui/feedback/gold_glow_ring/spriteFrame', 'OutroGlowRing', 0, cardY, 780, 780, 1, false, token);
        const glowOp = glowRing.addComponent(UIOpacity);
        glowOp.opacity = 0;
        tween(glowRing)
            .to(1.8, { scale: new Vec3(1.10, 1.10, 1) }, { easing: 'sineInOut' })
            .to(1.8, { scale: new Vec3(0.95, 0.95, 1) }, { easing: 'sineInOut' })
            .union()
            .repeatForever()
            .start();
        tween(glowOp)
            .delay(0.28)
            .to(0.26, { opacity: 140 }, { easing: 'sineOut' })
            .call(() => {
                if (!glowRing.isValid || token !== this.runToken) return;
                tween(glowOp)
                    .to(1.8, { opacity: 205 }, { easing: 'sineInOut' })
                    .to(1.8, { opacity: 95 }, { easing: 'sineInOut' })
                    .union()
                    .repeatForever()
                    .start();
            })
            .start();

        // 3. Crown + Red/Cream celebration ribbon banner with properly centered text
        const ribbonW = Math.min(w * 0.90, 1260);
        const ribbonH = ribbonW * (496 / 1036); // Exact image aspect ratio (1036x496)!
        const ribbonY = Math.min(h * 0.255, 810);
        const bannerContainer = new Node('RibbonBannerContainer');
        bannerContainer.layer = Layers.Enum.UI_2D;
        bannerContainer.setPosition(0, ribbonY, 4);
        bannerContainer.addComponent(UITransform).setContentSize(ribbonW, ribbonH);
        const bannerOp = bannerContainer.addComponent(UIOpacity);
        bannerOp.opacity = 0;
        root.addChild(bannerContainer);

        this.loadSpriteNode(
            bannerContainer,
            'outro/outro_ribbon_banner/spriteFrame',
            'RibbonSprite',
            0,
            0,
            ribbonW,
            ribbonH,
            0,
            true,
            token
        );

        // Centered cleanly inside the cream ribbon body (raised so it NEVER touches the bottom trim!)
        const topLine = isFinalOutro ? 'All 30 Levels' : `Level ${this.completedLevel}`;
        const botLine = 'Completed!';
        const titleFontSize = Math.round(Math.min(w * 0.048, 68));
        const titleNode = this.makeLabel(
            bannerContainer,
            'BannerTitle',
            `${topLine}\n${botLine}`,
            0,
            -ribbonH * 0.04,
            ribbonW * 0.56,
            ribbonH * 0.36,
            titleFontSize,
            new Color(102, 56, 28, 255),
            true
        );
        const tLbl = titleNode.getComponent(Label)!;
        tLbl.lineHeight = Math.round(titleFontSize * 1.12);
        tLbl.enableOutline = true;
        tLbl.outlineColor = new Color(255, 246, 224, 255);
        tLbl.outlineWidth = 4;

        // 4. Fanned Victory Card Stack with smooth fade + pop entrance
        const cw = Math.min(w * 0.39, 540);
        const ch = cw * 1.38;

        const backLeft = this.buildCard(root, 'BackCardLeft', -cw * 0.24, cardY - ch * 0.02, cw * 0.94, ch * 0.94, -14, false);
        const backRight = this.buildCard(root, 'BackCardRight', cw * 0.24, cardY - ch * 0.01, cw * 0.94, ch * 0.94, 13, false);
        const front = this.buildCard(root, 'VictoryCard', 0, cardY, cw, ch, -3, true);

        this.loadSpriteNode(
            front,
            'ui/feedback/complete_01_crown/spriteFrame',
            'VictoryEmoji3D',
            0,
            ch * 0.07,
            cw * 0.72,
            cw * 0.72,
            2,
            false,
            token
        );

        // Crisp red "Victory!" mini-ribbon badge
        const miniW = cw * 0.84;
        const miniH = ch * 0.175;
        const mini = new Node('VictoryBadge');
        mini.layer = Layers.Enum.UI_2D;
        mini.setPosition(0, -ch * 0.30, 3);
        mini.addComponent(UITransform).setContentSize(miniW, miniH);
        const mg = mini.addComponent(Graphics);
        mg.fillColor = new Color(180, 22, 34, 255);
        mg.strokeColor = new Color(255, 206, 64, 255);
        mg.lineWidth = 6;
        mg.roundRect(-miniW * 0.5, -miniH * 0.5, miniW, miniH, miniH * 0.42);
        mg.fill();
        mg.stroke();
        const vLbl = this.makeLabel(
            mini,
            'VictoryText',
            isFinalOutro ? 'Coming Soon!' : 'Victory!',
            0,
            2,
            miniW * 0.88,
            miniH * 0.82,
            isFinalOutro ? Math.round(cw * 0.105) : Math.round(cw * 0.135),
            Color.WHITE,
            true
        );
        const vComp = vLbl.getComponent(Label)!;
        vComp.enableOutline = true;
        vComp.outlineColor = new Color(128, 12, 22, 255);
        vComp.outlineWidth = 5;
        front.addChild(mini);

        if (isFinalOutro) {
            this.makeLabel(
                root,
                'MoreLevelsNote',
                'More levels are on the way!',
                0,
                cardY - ch * 0.62,
                w * 0.86,
                100,
                52,
                new Color(122, 78, 42, 255),
                true
            );
        }

        // 5. Crisp twinkling 4-point concave golden sparkles around card stack
        const sparkleCoords: [number, number, number][] = [
            [-cw * 0.92, cardY + ch * 0.42, 102],
            [cw * 0.94, cardY + ch * 0.30, 88],
            [-cw * 0.96, cardY - ch * 0.34, 78],
            [cw * 0.92, cardY - ch * 0.42, 96],
            [-cw * 0.56, cardY + ch * 0.58, 66],
        ];
        sparkleCoords.forEach(([sx, sy, sz], i) => {
            const sp = this.loadSpriteNode(root, 'ui/feedback/gold_sparkle/spriteFrame', `Sparkle_${i}`, sx, sy, sz, sz, 5, false, token);
            const sop = sp.addComponent(UIOpacity);
            sop.opacity = 0;
            sp.setScale(0.28, 0.28, 1);
            tween(sp)
                .delay(0.30 + i * 0.24)
                .to(0.55, { scale: new Vec3(1.14, 1.14, 1), angle: 8 }, { easing: 'sineOut' })
                .to(0.55, { scale: new Vec3(0.28, 0.28, 1), angle: -4 }, { easing: 'sineIn' })
                .union()
                .repeatForever()
                .start();
            tween(sop)
                .delay(0.30 + i * 0.24)
                .to(0.55, { opacity: 255 }, { easing: 'sineOut' })
                .to(0.55, { opacity: 0 }, { easing: 'sineIn' })
                .union()
                .repeatForever()
                .start();
        });

        // 6. Glossy green "Level X" / "Replay Level 1" CTA
        const btnW = Math.min(w * 0.58, 820);
        const btnH = btnW * (296 / 864);
        const btnY = -Math.min(h * 0.325, 1020);
        const btnText = isFinalOutro ? 'Replay Level 1' : `Level ${this.nextLevel}`;
        const btn = this.buildCTAButton(root, btnText, 0, btnY, btnW, btnH, isFinalOutro, token);

        // ---------------------------------------------------------------------
        // Smooth Choreography Entrance:
        // 1) OutroBg fades in completely (0.00s -> 0.26s) over the puzzle screen
        // 2) Only AFTER OutroBg is opaque do the ribbon & outro cards pop in!
        // ---------------------------------------------------------------------
        tween(rootOpacity).to(0.26, { opacity: 255 }, { easing: 'quadOut' }).start();

        bannerContainer.setPosition(0, ribbonY + 80, 4);
        bannerContainer.setScale(0.88, 0.88, 1);
        tween(bannerOp).delay(0.26).to(0.22, { opacity: 255 }, { easing: 'sineOut' }).start();
        tween(bannerContainer)
            .delay(0.26)
            .to(0.32, { position: new Vec3(0, ribbonY, 4), scale: new Vec3(1, 1, 1) }, { easing: 'backOut' })
            .start();

        const blOp = backLeft.addComponent(UIOpacity);
        blOp.opacity = 0;
        backLeft.setScale(0.76, 0.76, 1);
        backLeft.angle = -2;
        tween(blOp).delay(0.34).to(0.22, { opacity: 255 }, { easing: 'sineOut' }).start();
        tween(backLeft)
            .delay(0.34)
            .to(0.34, { scale: new Vec3(1, 1, 1), angle: -14 }, { easing: 'backOut' })
            .start();

        const brOp = backRight.addComponent(UIOpacity);
        brOp.opacity = 0;
        backRight.setScale(0.76, 0.76, 1);
        backRight.angle = 2;
        tween(brOp).delay(0.38).to(0.22, { opacity: 255 }, { easing: 'sineOut' }).start();
        tween(backRight)
            .delay(0.38)
            .to(0.34, { scale: new Vec3(1, 1, 1), angle: 13 }, { easing: 'backOut' })
            .start();

        // Smooth fade + gentle pop scale (replaces squashed sliver!)
        const fOp = front.addComponent(UIOpacity);
        fOp.opacity = 0;
        front.setScale(0.76, 0.76, 1);
        front.angle = 0;
        tween(fOp).delay(0.42).to(0.24, { opacity: 255 }, { easing: 'sineOut' }).start();
        tween(front)
            .delay(0.42)
            .to(0.28, { scale: new Vec3(1.06, 1.06, 1), angle: -1 }, { easing: 'backOut' })
            .to(0.16, { scale: new Vec3(1.0, 1.0, 1), angle: -3 }, { easing: 'sineOut' })
            .call(() => {
                if (!front.isValid || token !== this.runToken) return;
                tween(front)
                    .to(1.6, { position: new Vec3(0, cardY + 12, 2) }, { easing: 'sineInOut' })
                    .to(1.6, { position: new Vec3(0, cardY - 6, 2) }, { easing: 'sineInOut' })
                    .union()
                    .repeatForever()
                    .start();
            })
            .start();

        const btnOp = btn.addComponent(UIOpacity);
        btnOp.opacity = 0;
        btn.setScale(0.84, 0.84, 1);
        tween(btnOp).delay(0.56).to(0.22, { opacity: 255 }, { easing: 'sineOut' }).start();
        tween(btn)
            .delay(0.56)
            .to(0.30, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' })
            .start();
    }

    private coverSprite(parent: Node, path: string, name: string, targetW: number, targetH: number, z: number, token: number): Node {
        const n = new Node(name);
        n.layer = Layers.Enum.UI_2D;
        n.setPosition(0, 0, z);
        const ut = n.addComponent(UITransform);
        ut.setContentSize(targetW, targetH);
        const sp = n.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        parent.addChild(n);

        const applyFrame = (sf: SpriteFrame) => {
            if (!this.isValid || token !== this.runToken || !sp.isValid) return;
            sp.spriteFrame = sf;
            const rect = sf.rect;
            if (rect.width > 0 && rect.height > 0) {
                const scale = Math.max(targetW / rect.width, targetH / rect.height);
                ut.setContentSize(rect.width * scale, rect.height * scale);
            }
        };
        const cached = resources.get(path, SpriteFrame);
        if (cached) {
            applyFrame(cached);
        } else {
            resources.load(path, SpriteFrame, (err, sf) => {
                if (err || !sf) return;
                applyFrame(sf);
            });
        }
        return n;
    }

    private loadSpriteNode(
        parent: Node,
        path: string,
        name: string,
        x: number,
        y: number,
        w: number,
        h: number,
        z: number,
        keepAspect: boolean,
        token: number
    ): Node {
        const n = new Node(name);
        n.layer = Layers.Enum.UI_2D;
        n.setPosition(x, y, z);
        const ut = n.addComponent(UITransform);
        ut.setContentSize(w, h);
        const sp = n.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        parent.addChild(n);

        resources.load(path, SpriteFrame, (err, sf) => {
            if (!this.isValid || token !== this.runToken || err || !sf || !sp.isValid) return;
            sp.spriteFrame = sf;
            if (keepAspect && sf.rect.width > 0 && sf.rect.height > 0) {
                const nh = w * (sf.rect.height / sf.rect.width);
                ut.setContentSize(w, nh);
            }
        });
        return n;
    }

    private buildCard(parent: Node, name: string, x: number, y: number, w: number, h: number, angle: number, gold: boolean): Node {
        const n = new Node(name);
        n.layer = Layers.Enum.UI_2D;
        parent.addChild(n);
        n.setPosition(x, y, gold ? 2 : 1);
        n.angle = angle;
        n.addComponent(UITransform).setContentSize(w, h);
        const g = n.addComponent(Graphics);
        const r = w * 0.09;

        g.fillColor = new Color(115, 76, 36, 42);
        g.roundRect(-w / 2 + 4, -h / 2 - 14, w, h, r);
        g.fill();

        g.fillColor = gold ? new Color(250, 196, 32, 255) : new Color(235, 222, 198, 255);
        g.roundRect(-w / 2, -h / 2, w, h, r);
        g.fill();

        if (gold) {
            g.lineWidth = 6;
            g.strokeColor = new Color(255, 232, 134, 255);
            g.roundRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8, r * 0.9);
            g.stroke();
        }

        const inset = w * 0.048;
        g.fillColor = gold ? new Color(255, 255, 250, 255) : new Color(255, 248, 234, 255);
        g.roundRect(-w / 2 + inset, -h / 2 + inset, w - inset * 2, h - inset * 2, r * 0.78);
        g.fill();
        return n;
    }

    private buildCTAButton(
        parent: Node,
        text: string,
        x: number,
        y: number,
        w: number,
        h: number,
        isFinalOutro: boolean,
        token: number
    ): Node {
        const btn = new Node('ContinueButton');
        btn.layer = Layers.Enum.UI_2D;
        btn.setPosition(x, y, 6);
        btn.addComponent(UITransform).setContentSize(w, h);
        const sp = btn.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        parent.addChild(btn);

        resources.load('ui/home/level_cta_green/spriteFrame', SpriteFrame, (err, sf) => {
            if (!this.isValid || token !== this.runToken || err || !sf || !sp.isValid) return;
            sp.spriteFrame = sf;
        });

        const lblNode = this.makeLabel(
            btn,
            'CTALabel',
            text,
            0,
            5,
            w * 0.82,
            h * 0.56,
            Math.round(h * 0.34),
            Color.WHITE,
            true
        );
        const lbl = lblNode.getComponent(Label)!;
        lbl.enableOutline = true;
        lbl.outlineColor = new Color(22, 110, 0, 255);
        lbl.outlineWidth = 8;
        lbl.enableShadow = true;
        lbl.shadowColor = new Color(12, 76, 0, 180);
        lbl.shadowOffset.set(0, -5);
        lbl.shadowBlur = 2;

        btn.on(Node.EventType.TOUCH_START, () => {
            if (this.isTransitioning) return;
            Tween.stopAllByTarget(btn);
            tween(btn).to(0.06, { scale: new Vec3(0.92, 0.92, 1) }, { easing: 'quadOut' }).start();
        });
        btn.on(Node.EventType.TOUCH_CANCEL, () => {
            Tween.stopAllByTarget(btn);
            tween(btn).to(0.10, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
        });
        btn.on(Node.EventType.TOUCH_END, () => {
            if (this.isTransitioning) return;
            this.isTransitioning = true;
            SoundManager.playCardLift();
            Tween.stopAllByTarget(btn);
            tween(btn)
                .to(0.06, { scale: new Vec3(0.92, 0.92, 1) }, { easing: 'quadOut' })
                .to(0.11, { scale: new Vec3(1.05, 1.05, 1) }, { easing: 'backOut' })
                .to(0.08, { scale: new Vec3(1, 1, 1) }, { easing: 'sineOut' })
                .call(() => this.proceed(isFinalOutro))
                .start();
        });

        return btn;
    }

    private proceed(isFinalOutro: boolean): void {
        // Restore puzzleRoot & cleanly hide the Outro so there is NEVER a blank lingering card.
        this.hide();

        if (isFinalOutro && this.onReplayAllCallback) {
            this.onReplayAllCallback();
        } else if (!isFinalOutro && this.onContinueCallback) {
            this.onContinueCallback(this.nextLevel);
        } else if (this.nextLevelScene) {
            director.loadScene(this.nextLevelScene);
        }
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
        color: Color,
        bold: boolean
    ): Node {
        const n = new Node(name);
        n.layer = Layers.Enum.UI_2D;
        n.setPosition(x, y, 2);
        n.addComponent(UITransform).setContentSize(w, h);
        const lbl = n.addComponent(Label);
        lbl.string = text;
        lbl.fontSize = fontSize;
        lbl.lineHeight = Math.round(fontSize * 1.15);
        lbl.color = color;
        lbl.isBold = bold;
        lbl.horizontalAlign = Label.HorizontalAlign.CENTER;
        lbl.verticalAlign = Label.VerticalAlign.CENTER;
        lbl.enableWrapText = true;
        lbl.overflow = Label.Overflow.SHRINK;
        parent.addChild(n);
        return n;
    }
}
