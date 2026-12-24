import { _decorator, Color, Component, Label, tween, UIOpacity, Vec2, Vec3, view } from 'cc';

const { ccclass, property } = _decorator;

/**
 * LandingScene controller with polished spring-bounce entrance and gentle idle float animation,
 * ready for Level 1 FTUE integration.
 */
@ccclass('LandingController')
export class LandingController extends Component {
    @property({ type: Label, tooltip: 'Title label displayed on the LandingScene.' })
    public titleLabel: Label | null = null;

    protected start(): void {
        if (this.titleLabel) {
            this.titleLabel.color = Color.WHITE;
            this.titleLabel.enableShadow = true;
            this.titleLabel.shadowColor = new Color(10, 20, 48, 220);
            this.titleLabel.shadowOffset = new Vec2(0, -5);
            this.titleLabel.shadowBlur = 6;
            this.playLandingAnimation(this.titleLabel);
        }

        view.setResizeCallback(() => {
            // Ready for responsive LandingScene layout updates.
        });
    }

    protected onDestroy(): void {
        if (this.titleLabel) {
            tween(this.titleLabel.node).stop();
        }
    }

    /**
     * Smooth backOut pop-in + fade-in followed by a gentle continuous breathing float.
     */
    private playLandingAnimation(label: Label): void {
        const node = label.node;
        const baseY = node.position.y;

        let opacityComp = node.getComponent(UIOpacity);
        if (!opacityComp) {
            opacityComp = node.addComponent(UIOpacity);
        }

        opacityComp.opacity = 0;
        node.setScale(0.76, 0.76, 1);
        node.setPosition(node.position.x, baseY - 60, 0);

        tween(opacityComp)
            .to(0.45, { opacity: 255 }, { easing: 'quadOut' })
            .start();

        tween(node)
            .to(
                0.6,
                {
                    scale: new Vec3(1, 1, 1),
                    position: new Vec3(node.position.x, baseY, 0),
                },
                { easing: 'backOut' }
            )
            .call(() => {
                // Gentle idle floating loop
                tween(node)
                    .to(1.8, { position: new Vec3(node.position.x, baseY + 12, 0) }, { easing: 'sineInOut' })
                    .to(1.8, { position: new Vec3(node.position.x, baseY, 0) }, { easing: 'sineInOut' })
                    .union()
                    .repeatForever()
                    .start();
            })
            .start();
    }
}
