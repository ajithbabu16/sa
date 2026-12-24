import { _decorator, Color, Component, Graphics, Layers, Node, Tween, tween, UIOpacity, UITransform, Vec3 } from 'cc';

const { ccclass } = _decorator;

/**
 * Reusable card animation engine adapted from SolitaireAssociations_CardFlow_Cocos38:
 * - lift: scale up + raise z-order on pickup
 * - follow: smooth drag tracking
 * - returnTo: eased return to origin
 * - place: slight arc overshoot + backOut settle
 * - invalid: playful horizontal rejection shake + reset scale
 * - categoryPulse: celebratory scale bounce on category match/activation
 * - drawPop: crisp pop-in when drawing a card from the draw pile
 * - flipReveal: smooth horizontal flip when exposing a face-down card
 */
@ccclass('CardPlacementAnimator')
export class CardPlacementAnimator extends Component {
    public lift(card: Node): void {
        Tween.stopAllByTarget(card);
        card.setScale(1.06, 1.06, 1);
        if (card.parent) {
            card.setSiblingIndex(card.parent.children.length - 1);
        }
    }

    public follow(card: Node, x: number, y: number): void {
        card.setPosition(x, y, card.position.z);
    }

    public returnTo(card: Node, x: number, y: number, done?: () => void): void {
        Tween.stopAllByTarget(card);
        tween(card)
            .to(
                0.22,
                { position: new Vec3(x, y, card.position.z), scale: new Vec3(1, 1, 1) },
                { easing: 'sineOut' }
            )
            .call(() => done?.())
            .start();
    }

    public place(card: Node, x: number, y: number, done?: () => void): void {
        Tween.stopAllByTarget(card);
        tween(card)
            .to(0.18, { position: new Vec3(x, y + 24, card.position.z) }, { easing: 'sineOut' })
            .to(
                0.13,
                { position: new Vec3(x, y, card.position.z), scale: new Vec3(1.05, 1.05, 1) },
                { easing: 'backOut' }
            )
            .to(0.08, { scale: new Vec3(1, 1, 1) }, { easing: 'sineOut' })
            .call(() => done?.())
            .start();
    }

    public invalid(card: Node, originX: number, originY: number, done?: () => void): void {
        Tween.stopAllByTarget(card);
        tween(card)
            .to(0.07, { position: new Vec3(originX + 14, originY, card.position.z) })
            .to(0.07, { position: new Vec3(originX - 12, originY, card.position.z) })
            .to(0.06, { position: new Vec3(originX + 6, originY, card.position.z) })
            .to(
                0.08,
                { position: new Vec3(originX, originY, card.position.z), scale: new Vec3(1, 1, 1) },
                { easing: 'sineOut' }
            )
            .call(() => done?.())
            .start();
    }

    public categoryPulse(categoryNode: Node): void {
        Tween.stopAllByTarget(categoryNode);
        categoryNode.setScale(1, 1, 1);
        tween(categoryNode)
            .to(0.1, { scale: new Vec3(1.09, 1.09, 1) }, { easing: 'sineOut' })
            .to(0.15, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' })
            .start();
    }

    public drawPop(card: Node, targetX: number, targetY: number, done?: () => void): void {
        Tween.stopAllByTarget(card);
        card.setScale(0.75, 0.75, 1);
        tween(card)
            .to(
                0.24,
                { position: new Vec3(targetX, targetY, card.position.z), scale: new Vec3(1, 1, 1) },
                { easing: 'backOut' }
            )
            .call(() => done?.())
            .start();
    }

    public flipReveal(card: Node, onMidFlip: () => void, done?: () => void): void {
        Tween.stopAllByTarget(card);
        tween(card)
            .to(0.11, { scale: new Vec3(0.06, 1.04, 1) }, { easing: 'quadIn' })
            .call(() => onMidFlip())
            .to(0.14, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' })
            .call(() => done?.())
            .start();
    }

    /**
     * Plays a glowing gold border celebration pulse around a completed 4/4 category card,
     * then scales & fades it cleanly away before firing done().
     */
    public goldCompleteAndDisappear(card: Node, width: number, height: number, done?: () => void): void {
        Tween.stopAllByTarget(card);

        const glow = new Node('GoldCompleteGlow');
        glow.layer = Layers.Enum.UI_2D;
        glow.addComponent(UITransform).setContentSize(width + 32, height + 32);
        const g = glow.addComponent(Graphics);
        const r = Math.min(34, width * 0.11);

        // Soft outer bright-gold aura
        g.strokeColor = new Color(255, 240, 124, 180);
        g.lineWidth = 24;
        g.roundRect(-(width + 14) * 0.5, -(height + 14) * 0.5, width + 14, height + 14, r + 4);
        g.stroke();

        // Crisp inner gold border ring
        g.strokeColor = new Color(255, 208, 0, 255);
        g.lineWidth = 14;
        g.roundRect(-width * 0.5, -height * 0.5, width, height, r);
        g.stroke();

        card.addChild(glow);
        glow.setSiblingIndex(card.children.length - 1);

        const op = card.getComponent(UIOpacity) ?? card.addComponent(UIOpacity);
        op.opacity = 255;

        tween(card)
            .to(0.14, { scale: new Vec3(1.12, 1.12, 1) }, { easing: 'sineOut' })
            .to(0.12, { scale: new Vec3(1.04, 1.04, 1) }, { easing: 'sineInOut' })
            .to(0.14, { scale: new Vec3(1.14, 1.14, 1) }, { easing: 'sineOut' })
            .parallel(
                tween(card).to(0.28, { scale: new Vec3(0.22, 0.22, 1) }, { easing: 'backIn' }),
                tween(op).to(0.26, { opacity: 0 }, { easing: 'quadIn' })
            )
            .call(() => {
                if (glow.isValid) glow.destroy();
                op.opacity = 255;
                card.setScale(1, 1, 1);
                card.active = false;
                done?.();
            })
            .start();
    }
}
