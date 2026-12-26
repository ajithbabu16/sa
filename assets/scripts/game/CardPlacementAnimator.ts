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
interface ActiveFlipTask {
    card: Node;
    kind: 'draw' | 'reveal';
    elapsed: number;
    duration: number;
    startX: number;
    startY: number;
    targetX: number;
    targetY: number;
    flipped: boolean;
    onMidFlip: () => void;
    done?: () => void;
}

@ccclass('CardPlacementAnimator')
export class CardPlacementAnimator extends Component {
    private activeFlipTasks = new Map<Node, ActiveFlipTask>();

    /** Stops both direct node tweens AND any active per-frame flip/deal task on this card. */
    public stopCardTweens(card: Node): void {
        Tween.stopAllByTarget(card);
        this.activeFlipTasks.delete(card);
    }

    protected update(dt: number): void {
        if (this.activeFlipTasks.size === 0) return;
        const step = Math.min(Math.max(dt, 0), 0.05);
        const completed: ActiveFlipTask[] = [];

        this.activeFlipTasks.forEach((task) => {
            const { card } = task;
            if (!card || !card.isValid) {
                completed.push(task);
                return;
            }

            task.elapsed += step;
            const raw = Math.min(1, task.elapsed / task.duration);
            const u = task.kind === 'draw'
                ? 1 - Math.pow(1 - raw, 3) // cubicOut
                : -(Math.cos(Math.PI * raw) - 1) * 0.5; // sineInOut

            if (task.kind === 'draw') {
                const x = task.startX + (task.targetX - task.startX) * u;
                const y = task.startY + (task.targetY - task.startY) * u + Math.sin(u * Math.PI) * 28;
                card.setPosition(x, y, 8);
            }

            if (!task.flipped && u >= 0.5) {
                task.flipped = true;
                task.onMidFlip();
            }

            const sx = Math.max(0.04, Math.abs(Math.cos(u * Math.PI)));
            const sy = 1 + Math.sin(u * Math.PI) * (task.kind === 'draw' ? 0.06 : 0.05);
            card.setScale(sx, sy, 1);

            if (raw >= 1) {
                completed.push(task);
            }
        });

        for (const task of completed) {
            this.activeFlipTasks.delete(task.card);
            const card = task.card;
            if (!card || !card.isValid) {
                task.done?.();
                continue;
            }
            if (task.kind === 'draw') {
                card.setPosition(task.targetX, task.targetY, 8);
                card.setScale(1, 1, 1);
                tween(card)
                    .to(0.06, { scale: new Vec3(1.03, 1.03, 1) }, { easing: 'sineOut' })
                    .to(0.08, { scale: new Vec3(1, 1, 1) }, { easing: 'sineInOut' })
                    .call(() => task.done?.())
                    .start();
            } else {
                card.setScale(1, 1, 1);
                tween(card)
                    .to(0.07, { scale: new Vec3(1.035, 1.015, 1) }, { easing: 'sineOut' })
                    .to(0.08, { scale: new Vec3(1, 1, 1) }, { easing: 'sineInOut' })
                    .call(() => task.done?.())
                    .start();
            }
        }
    }

    public lift(card: Node): void {
        this.stopCardTweens(card);
        card.setScale(1.06, 1.06, 1);
        if (card.parent) {
            card.setSiblingIndex(card.parent.children.length - 1);
        }
    }

    public follow(card: Node, x: number, y: number): void {
        card.setPosition(x, y, card.position.z);
    }

    public returnTo(card: Node, x: number, y: number, done?: () => void): void {
        this.stopCardTweens(card);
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
        this.stopCardTweens(card);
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
        this.stopCardTweens(card);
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
        this.stopCardTweens(card);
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

    /**
     * Unified single-tween StockDealAnimation (works reliably on Android JSB & Web):
     * - Smoothly moves stock -> waste AND flips 3D cosine scaleX in ONE onUpdate callback
     *   (avoids Cocos 3.8 JSB dual-tween conflict on the same node!).
     */
    public drawFlipToWaste(
        card: Node,
        startX: number,
        startY: number,
        targetX: number,
        targetY: number,
        onMidFlip: () => void,
        done?: () => void
    ): void {
        const dealDuration = 0.30;

        this.stopCardTweens(card);
        card.setPosition(startX, startY, 8);
        card.setScale(1, 1, 1);

        this.activeFlipTasks.set(card, {
            card,
            kind: 'draw',
            elapsed: 0,
            duration: dealDuration,
            startX,
            startY,
            targetX,
            targetY,
            flipped: false,
            onMidFlip,
            done,
        });
    }

    /** Smoothly glides an existing waste card from its old X to its new right strip slot. */
    public slideWasteCard(card: Node, targetX: number, targetY: number): void {
        this.stopCardTweens(card);
        tween(card)
            .to(0.28, { position: new Vec3(targetX, targetY, 0), scale: new Vec3(1, 1, 1) }, { easing: 'cubicOut' })
            .start();
    }

    /** Unified smooth 3D cosine flip (0.28s) driven in update(dt) so flips are smooth on Android & Web. */
    public flipReveal(card: Node, onMidFlip: () => void, done?: () => void): void {
        this.stopCardTweens(card);
        this.activeFlipTasks.set(card, {
            card,
            kind: 'reveal',
            elapsed: 0,
            duration: 0.28,
            startX: card.position.x,
            startY: card.position.y,
            targetX: card.position.x,
            targetY: card.position.y,
            flipped: false,
            onMidFlip,
            done,
        });
    }

    /**
     * Golden sparkle burst around a placed category card or matched child word
     * (exact visual feel of Screenshot 1: Kitchen 0/4 with shimmering stars around left & right edges).
     */
    public sparkleBurst(parent: Node, cx: number, cy: number, width: number, height: number): void {
        const starPositions = [
            // Left side sparkles
            { x: -width * 0.56, y: height * 0.24, r: 16, dx: -26, dy: 14, delay: 0.0 },
            { x: -width * 0.62, y: -height * 0.02, r: 22, dx: -36, dy: 0, delay: 0.05 },
            { x: -width * 0.55, y: -height * 0.26, r: 14, dx: -24, dy: -16, delay: 0.09 },
            { x: -width * 0.48, y: height * 0.40, r: 13, dx: -18, dy: 24, delay: 0.12 },
            { x: -width * 0.58, y: -height * 0.14, r: 12, dx: -30, dy: -8, delay: 0.14 },
            // Right side sparkles
            { x: width * 0.56, y: height * 0.26, r: 16, dx: 26, dy: 14, delay: 0.02 },
            { x: width * 0.63, y: height * 0.02, r: 24, dx: 38, dy: 2, delay: 0.04 },
            { x: width * 0.56, y: -height * 0.22, r: 15, dx: 24, dy: -12, delay: 0.08 },
            { x: width * 0.50, y: height * 0.42, r: 12, dx: 18, dy: 22, delay: 0.11 },
            { x: width * 0.60, y: -height * 0.34, r: 13, dx: 28, dy: -20, delay: 0.13 },
        ];

        for (const s of starPositions) {
            const n = new Node('GoldSparkle');
            n.layer = Layers.Enum.UI_2D;
            n.setPosition(cx + s.x, cy + s.y, 18);
            n.addComponent(UITransform).setContentSize(s.r * 3, s.r * 3);
            const op = n.addComponent(UIOpacity);
            op.opacity = 0;

            const g = n.addComponent(Graphics);
            // Soft outer warm gold glow halo
            g.fillColor = new Color(255, 224, 96, 120);
            g.circle(0, 0, s.r * 1.1);
            g.fill();

            // Crisp bright 4-point sparkle star
            const sr = s.r;
            const ctrl = sr * 0.24;
            g.fillColor = new Color(255, 248, 178, 255);
            g.moveTo(0, sr);
            g.quadraticCurveTo(ctrl, ctrl, sr, 0);
            g.quadraticCurveTo(ctrl, -ctrl, 0, -sr);
            g.quadraticCurveTo(-ctrl, -ctrl, -sr, 0);
            g.quadraticCurveTo(-ctrl, ctrl, 0, sr);
            g.close();
            g.fill();

            parent.addChild(n);
            n.setScale(0.15, 0.15, 1);

            tween(op)
                .delay(s.delay)
                .to(0.14, { opacity: 255 }, { easing: 'quadOut' })
                .delay(0.22)
                .to(0.28, { opacity: 0 }, { easing: 'quadIn' })
                .start();

            tween(n)
                .delay(s.delay)
                .to(
                    0.22,
                    {
                        scale: new Vec3(1.15, 1.15, 1),
                        position: new Vec3(cx + s.x + s.dx * 0.6, cy + s.y + s.dy * 0.6, 18),
                    },
                    { easing: 'backOut' }
                )
                .to(
                    0.38,
                    {
                        scale: new Vec3(0.2, 0.2, 1),
                        position: new Vec3(cx + s.x + s.dx, cy + s.y + s.dy, 18),
                    },
                    { easing: 'sineIn' }
                )
                .call(() => {
                    if (n.isValid) n.destroy();
                })
                .start();
        }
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
