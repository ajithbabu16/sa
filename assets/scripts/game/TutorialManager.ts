import { _decorator, Color, Component, Label, Layers, Node, tween, UIOpacity, UITransform, Vec3 } from 'cc';

const { ccclass } = _decorator;

/**
 * Subtle, non-blocking Level 1 FTUE coach prompt guiding the player's first moves.
 * Automatically dismisses once the player starts making progress.
 */
@ccclass('TutorialManager')
export class TutorialManager extends Component {
    private bannerNode: Node | null = null;
    private bannerLabel: Label | null = null;
    private isActive: boolean = false;

    public init(parent: Node, posY: number): void {
        const n = new Node('TutorialBanner');
        n.layer = Layers.Enum.UI_2D;
        n.setPosition(0, posY, 10);
        n.addComponent(UITransform).setContentSize(1120, 96);
        n.addComponent(UIOpacity).opacity = 0;

        const lbl = n.addComponent(Label);
        lbl.fontSize = 42;
        lbl.lineHeight = 52;
        lbl.isBold = true;
        lbl.color = Color.WHITE;
        lbl.horizontalAlign = Label.HorizontalAlign.CENTER;
        lbl.verticalAlign = Label.VerticalAlign.CENTER;
        lbl.overflow = Label.Overflow.SHRINK;

        parent.addChild(n);
        this.bannerNode = n;
        this.bannerLabel = lbl;
    }

    public showTip(message: string): void {
        if (!this.bannerNode || !this.bannerLabel) {
            return;
        }
        this.isActive = true;
        this.bannerLabel.string = message;
        const opacity = this.bannerNode.getComponent(UIOpacity)!;
        tween(opacity).stop();
        tween(opacity).to(0.25, { opacity: 255 }).start();
    }

    public hide(): void {
        if (!this.bannerNode || !this.isActive) {
            return;
        }
        this.isActive = false;
        const opacity = this.bannerNode.getComponent(UIOpacity)!;
        tween(opacity).stop();
        tween(opacity).to(0.25, { opacity: 0 }).start();
    }

    public pulseNode(target: Node): void {
        tween(target).stop();
        tween(target)
            .to(0.25, { scale: new Vec3(1.06, 1.06, 1) })
            .to(0.25, { scale: new Vec3(1, 1, 1) })
            .start();
    }
}
