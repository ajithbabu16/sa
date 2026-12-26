import {
    _decorator,
    Component,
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

const { ccclass, property } = _decorator;

const PLACEMENT_EMOJI_NAMES = [
    'placement_01_laugh',
    'placement_02_heart_eyes',
    'placement_03_star_eyes',
    'placement_04_cool',
    'placement_05_wink',
    'placement_06_blush',
    'placement_07_thumbs_up',
    'placement_08_kiss',
    'placement_09_clap',
];

const COMPLETION_EMOJI_NAMES = [
    'complete_01_crown',
    'complete_02_party',
    'complete_03_trophy',
    'complete_04_fire',
    'complete_05_rocket',
    'complete_06_love_stars',
];

/**
 * High-craft Emoji Feedback Animator for Solitaire Associations.
 * - Automatically loads all placement & completion SpriteFrames from `resources/ui/feedback/`.
 * - Pops crisp 3D glossy emojis + gold sparkles on valid card placements.
 * - Plays celebratory badge + gold glow ring + confetti + heart burst on category completion.
 */
@ccclass('CardFeedbackAnimator')
export class CardFeedbackAnimator extends Component {
    @property(Node) feedbackLayer: Node | null = null;
    @property placementEmojiSize = 112;
    @property completionEmojiSize = 196;

    private placementFrames: SpriteFrame[] = [];
    private completionFrames: SpriteFrame[] = [];
    private goldSparkleFrame: SpriteFrame | null = null;
    private pinkHeartFrame: SpriteFrame | null = null;
    private confettiFrame: SpriteFrame | null = null;
    private goldRingFrame: SpriteFrame | null = null;

    private placementIndex = 0;
    private completionIndex = 0;
    private completedCategoryIds = new Set<string>();
    private activeNodes: Node[] = [];
    private loaded = false;

    public initialize(layer: Node): void {
        this.feedbackLayer = layer;
        this.preloadAssets();
    }

    public preloadAssets(): void {
        if (this.loaded) return;
        this.loaded = true;

        for (const name of PLACEMENT_EMOJI_NAMES) {
            resources.load(`ui/feedback/${name}/spriteFrame`, SpriteFrame, (err, sf) => {
                if (!this.isValid || err || !sf) return;
                this.placementFrames.push(sf);
            });
        }

        for (const name of COMPLETION_EMOJI_NAMES) {
            resources.load(`ui/feedback/${name}/spriteFrame`, SpriteFrame, (err, sf) => {
                if (!this.isValid || err || !sf) return;
                this.completionFrames.push(sf);
            });
        }

        resources.load('ui/feedback/gold_sparkle/spriteFrame', SpriteFrame, (err, sf) => {
            if (!this.isValid || err || !sf) return;
            this.goldSparkleFrame = sf;
        });
        resources.load('ui/feedback/pink_heart_particle/spriteFrame', SpriteFrame, (err, sf) => {
            if (!this.isValid || err || !sf) return;
            this.pinkHeartFrame = sf;
        });
        resources.load('ui/feedback/confetti_particle/spriteFrame', SpriteFrame, (err, sf) => {
            if (!this.isValid || err || !sf) return;
            this.confettiFrame = sf;
        });
        resources.load('ui/feedback/gold_glow_ring/spriteFrame', SpriteFrame, (err, sf) => {
            if (!this.isValid || err || !sf) return;
            this.goldRingFrame = sf;
        });
    }

    public resetForNewLevel(): void {
        this.completedCategoryIds.clear();
        this.clearAllActiveEffects();
    }

    /** Stops and destroys any in-flight emojis/rings so none bleed across levels. */
    public clearAllActiveEffects(): void {
        for (const n of this.activeNodes) {
            if (n && n.isValid) {
                Tween.stopAllByTarget(n);
                const op = n.getComponent(UIOpacity);
                if (op && op.isValid) {
                    Tween.stopAllByTarget(op);
                }
                n.destroy();
            }
        }
        this.activeNodes = [];
    }

    private untrackNode(node: Node): void {
        const idx = this.activeNodes.indexOf(node);
        if (idx >= 0) {
            this.activeNodes.splice(idx, 1);
        }
    }

    protected onDestroy(): void {
        this.clearAllActiveEffects();
    }

    /** Call after a valid card snaps into a category slot or matching tableau stack. */
    public playCardPlacement(localPos: Vec3): void {
        if (!this.feedbackLayer || !this.feedbackLayer.isValid) return;
        const frame = this.nextPlacementFrame();
        if (!frame) return;

        const emojiPos = new Vec3(localPos.x, localPos.y + 42, 0);
        this.spawnPopFloat(frame, emojiPos, this.placementEmojiSize, 0, 0.56, 72, 0.16);

        if (this.goldSparkleFrame) {
            this.spawnPopFloat(
                this.goldSparkleFrame,
                new Vec3(localPos.x + 56, localPos.y + 84, 0),
                56,
                0.06,
                0.38,
                38,
                0.14
            );
            this.spawnPopFloat(
                this.goldSparkleFrame,
                new Vec3(localPos.x - 54, localPos.y + 62, 0),
                42,
                0.10,
                0.34,
                30,
                0.12
            );
        }
    }

    /** Call only on the exact transition to full category progress (e.g. 3/4 -> 4/4). */
    public playCategoryComplete(categoryId: string, localPos: Vec3): void {
        if (!this.feedbackLayer || !this.feedbackLayer.isValid) return;
        if (this.completedCategoryIds.has(categoryId)) return;
        this.completedCategoryIds.add(categoryId);

        const frame = this.nextCompletionFrame();
        if (!frame) return;

        if (this.goldRingFrame) {
            this.spawnRingExpand(this.goldRingFrame, localPos, 300, 0.72);
        }
        this.spawnPopFloat(frame, new Vec3(localPos.x, localPos.y + 18, 0), this.completionEmojiSize, 0.04, 1.05, 58, 0.20);

        if (this.confettiFrame) {
            this.spawnPopFloat(this.confettiFrame, new Vec3(localPos.x, localPos.y + 24, 0), 270, 0.08, 0.78, 48, 0.14);
        }
        if (this.pinkHeartFrame) {
            this.spawnPopFloat(
                this.pinkHeartFrame,
                new Vec3(localPos.x + 76, localPos.y + 72, 0),
                58,
                0.14,
                0.62,
                52,
                0.14
            );
            this.spawnPopFloat(
                this.pinkHeartFrame,
                new Vec3(localPos.x - 74, localPos.y + 54, 0),
                46,
                0.20,
                0.56,
                44,
                0.14
            );
        }
    }

    private nextPlacementFrame(): SpriteFrame | null {
        if (this.placementFrames.length === 0) return null;
        const sf = this.placementFrames[this.placementIndex % this.placementFrames.length];
        this.placementIndex++;
        return sf;
    }

    private nextCompletionFrame(): SpriteFrame | null {
        if (this.completionFrames.length === 0) return null;
        const sf = this.completionFrames[this.completionIndex % this.completionFrames.length];
        this.completionIndex++;
        return sf;
    }

    private spawnPopFloat(
        frame: SpriteFrame,
        localPos: Vec3,
        size: number,
        delay: number,
        life: number,
        rise: number,
        popDur: number
    ): void {
        if (!this.feedbackLayer || !this.feedbackLayer.isValid) return;

        const node = new Node(`Emoji_${frame.name}`);
        node.layer = Layers.Enum.UI_2D;
        node.setPosition(localPos);
        node.addComponent(UITransform).setContentSize(size, size);
        const sp = node.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.spriteFrame = frame;

        const op = node.addComponent(UIOpacity);
        op.opacity = 0;
        node.setScale(new Vec3(0.32, 0.32, 1));
        this.feedbackLayer.addChild(node);
        this.activeNodes.push(node);
        node.setSiblingIndex(this.feedbackLayer.children.length - 1);

        const end = new Vec3(localPos.x, localPos.y + rise, localPos.z);

        tween(node)
            .delay(delay)
            .parallel(
                tween(node)
                    .to(popDur, { scale: new Vec3(1.18, 1.18, 1) }, { easing: 'backOut' })
                    .to(0.11, { scale: new Vec3(1.0, 1.0, 1) }, { easing: 'sineOut' }),
                tween(op).to(0.10, { opacity: 255 })
            )
            .to(life, { position: end }, { easing: 'sineOut' })
            .call(() => {
                if (!node.isValid) return;
                tween(op)
                    .to(0.22, { opacity: 0 }, { easing: 'sineIn' })
                    .call(() => {
                        this.untrackNode(node);
                        if (node.isValid) node.destroy();
                    })
                    .start();
            })
            .start();
    }

    private spawnRingExpand(frame: SpriteFrame, localPos: Vec3, targetSize: number, duration: number): void {
        if (!this.feedbackLayer || !this.feedbackLayer.isValid) return;

        const node = new Node('GoldGlowRing');
        node.layer = Layers.Enum.UI_2D;
        node.setPosition(localPos);
        node.addComponent(UITransform).setContentSize(targetSize, targetSize);
        const sp = node.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.spriteFrame = frame;

        const op = node.addComponent(UIOpacity);
        op.opacity = 240;
        node.setScale(new Vec3(0.42, 0.42, 1));
        this.feedbackLayer.addChild(node);
        this.activeNodes.push(node);

        tween(node)
            .to(duration, { scale: new Vec3(1.32, 1.32, 1) }, { easing: 'quadOut' })
            .start();
        tween(op)
            .to(duration, { opacity: 0 }, { easing: 'quadOut' })
            .call(() => {
                this.untrackNode(node);
                if (node.isValid) node.destroy();
            })
            .start();
    }
}
