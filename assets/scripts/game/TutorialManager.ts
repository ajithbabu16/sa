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

const { ccclass } = _decorator;

/**
 * Level 1 FTUE coach UI (zero cross-file imports so Cocos 3.8 packer-driver always resolves cleanly):
 * - Dark-navy rounded instruction banner with bright cyan border at the bottom of the screen.
 * - Exact white cartoon glove hand pointer (blue cuff) with looping tap and drag nudges.
 * - Multi-card ghost stack clone (1, 3, or 4 cards stacked tightly) gliding under the hand.
 * - Crisp red circular stack-count badge ("3", "4") pinned to the top-right corner of the ghost stack.
 */
@ccclass('TutorialManager')
export class TutorialManager extends Component {
    private bannerNode: Node | null = null;
    private bannerLabel: Label | null = null;
    private isActive: boolean = false;

    private handLayer: Node | null = null;
    private handNode: Node | null = null;
    private handOpacity: UIOpacity | null = null;
    private handLoaded = false;

    private ghostStackNode: Node | null = null;
    private ghostStackOpacity: UIOpacity | null = null;
    private ghostStackBadge: Node | null = null;
    private ghostStackBadgeLabel: Label | null = null;

    private cachedFaceFrame: SpriteFrame | null = null;
    private cachedCardFramesLoaded = false;

    public init(parent: Node, posY = -1180): void {
        if (this.bannerNode && this.bannerNode.isValid) {
            return;
        }

        // 1. Exact dark-navy rounded prompt banner matching FTUE reference screenshot
        const bw = 1320;
        const bh = 214;
        const r = 56;
        const n = new Node('TutorialBanner');
        n.layer = Layers.Enum.UI_2D;
        n.setPosition(0, posY, 30);
        n.addComponent(UITransform).setContentSize(bw + 24, bh + 28);
        n.addComponent(UIOpacity).opacity = 0;

        const g = n.addComponent(Graphics);
        // Soft outer drop shadow
        g.fillColor = new Color(4, 24, 58, 95);
        g.roundRect(-bw * 0.5, -bh * 0.5 - 16, bw, bh, r);
        g.fill();

        // Deep teal-cyan 3D bottom lip (#0078A8)
        g.fillColor = new Color(0, 120, 168, 255);
        g.roundRect(-bw * 0.5, -bh * 0.5 - 10, bw, bh, r);
        g.fill();

        // Bright sky-cyan outer rim (#5AD6FF)
        g.fillColor = new Color(90, 214, 255, 255);
        g.roundRect(-bw * 0.5, -bh * 0.5, bw, bh, r);
        g.fill();

        // Inner dark royal-navy fill (#164084)
        const pad = 9;
        g.fillColor = new Color(22, 64, 132, 255);
        g.roundRect(-bw * 0.5 + pad, -bh * 0.5 + pad, bw - pad * 2, bh - pad * 2, r - 8);
        g.fill();

        // Subtle dark bottom edge inside the navy body for plush depth
        g.fillColor = new Color(28, 76, 150, 110);
        g.roundRect(-bw * 0.5 + pad + 18, bh * 0.5 - pad - 24, bw - (pad + 18) * 2, 16, 8);
        g.fill();

        const lblNode = new Node('TutorialBannerText');
        lblNode.layer = Layers.Enum.UI_2D;
        lblNode.setPosition(0, 2, 1);
        lblNode.addComponent(UITransform).setContentSize(bw - 110, bh - 44);
        const lbl = lblNode.addComponent(Label);
        lbl.fontSize = 46;
        lbl.lineHeight = 62;
        lbl.isBold = true;
        lbl.color = Color.WHITE;
        lbl.horizontalAlign = Label.HorizontalAlign.CENTER;
        lbl.verticalAlign = Label.VerticalAlign.CENTER;
        lbl.enableWrapText = true;
        lbl.enableShadow = true;
        lbl.shadowColor = new Color(6, 22, 58, 175);
        lbl.shadowOffset.set(0, -3);
        lbl.shadowBlur = 2;
        lbl.overflow = Label.Overflow.SHRINK;
        n.addChild(lblNode);

        parent.addChild(n);
        this.bannerNode = n;
        this.bannerLabel = lbl;
    }

    /**
     * Attaches the ghost-stack container + looping cartoon glove pointer to the top overlay layer.
     */
    public initHandOverlay(overlayParent: Node): void {
        if (this.handNode && this.handNode.isValid) {
            return;
        }
        this.handLayer = overlayParent;

        // Visual-only ghost card stack container (zero touch listeners)
        const ghostStack = new Node('FTUEGhostStack');
        ghostStack.layer = Layers.Enum.UI_2D;
        ghostStack.addComponent(UITransform).setContentSize(312, 424);
        const gOp = ghostStack.addComponent(UIOpacity);
        gOp.opacity = 0;
        ghostStack.active = false;
        overlayParent.addChild(ghostStack);

        // Red circular stack-count badge ("3", "4") pinned to top-right corner of the ghost stack
        const badge = new Node('FTUEStackBadge');
        badge.layer = Layers.Enum.UI_2D;
        badge.setPosition(142, 186, 10);
        badge.addComponent(UITransform).setContentSize(76, 76);
        const bg = badge.addComponent(Graphics);
        bg.fillColor = new Color(22, 12, 16, 115);
        bg.circle(0, -4, 34);
        bg.fill();
        bg.fillColor = new Color(230, 22, 30, 255);
        bg.strokeColor = new Color(118, 12, 16, 255);
        bg.lineWidth = 4;
        bg.circle(0, 0, 32);
        bg.fill();
        bg.stroke();

        const bLblNode = new Node('Count');
        bLblNode.layer = Layers.Enum.UI_2D;
        bLblNode.addComponent(UITransform).setContentSize(60, 60);
        const bLbl = bLblNode.addComponent(Label);
        bLbl.string = '';
        bLbl.fontSize = 40;
        bLbl.lineHeight = 46;
        bLbl.isBold = true;
        bLbl.color = Color.WHITE;
        bLbl.horizontalAlign = Label.HorizontalAlign.CENTER;
        bLbl.verticalAlign = Label.VerticalAlign.CENTER;
        badge.addChild(bLblNode);
        badge.active = false;
        ghostStack.addChild(badge);

        // Cartoon white glove hand pointer (blue cuff) riding above ghost stack
        const hand = new Node('FTUEHandPointer');
        hand.layer = Layers.Enum.UI_2D;
        const ut = hand.addComponent(UITransform);
        ut.setContentSize(224, 178);
        // Anchor directly at the pointing index fingertip
        ut.setAnchorPoint(0.08, 0.90);
        const op = hand.addComponent(UIOpacity);
        op.opacity = 0;
        const sp = hand.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        hand.active = false;
        overlayParent.addChild(hand);

        this.ghostStackNode = ghostStack;
        this.ghostStackOpacity = gOp;
        this.ghostStackBadge = badge;
        this.ghostStackBadgeLabel = bLbl;
        this.handNode = hand;
        this.handOpacity = op;

        if (!this.handLoaded) {
            this.handLoaded = true;
            resources.load('ui/ftue/ftue_hand/spriteFrame', SpriteFrame, (err, sf) => {
                if (!this.isValid || err || !sf || !sp.isValid) return;
                sp.spriteFrame = sf;
                const rect = sf.rect;
                if (rect.width > 0 && rect.height > 0) {
                    const w = 224;
                    const h = Math.round(w * (rect.height / rect.width));
                    ut.setContentSize(w, h);
                }
            });
        }

        if (!this.cachedCardFramesLoaded) {
            this.cachedCardFramesLoaded = true;
            const cachedFace = resources.get('branding/card_face/spriteFrame', SpriteFrame);
            if (cachedFace) {
                this.cachedFaceFrame = cachedFace;
            } else {
                resources.load('branding/card_face/spriteFrame', SpriteFrame, (err, sf) => {
                    if (!this.isValid || err || !sf) return;
                    this.cachedFaceFrame = sf;
                });
            }
        }
    }

    public showTip(message: string): void {
        if (!this.bannerNode || !this.bannerLabel || !this.bannerNode.isValid) {
            return;
        }
        this.isActive = true;
        this.bannerLabel.string = message;
        if (this.bannerNode.parent) {
            this.bannerNode.setSiblingIndex(this.bannerNode.parent.children.length - 1);
        }
        const opacity = this.bannerNode.getComponent(UIOpacity)!;
        Tween.stopAllByTarget(opacity);
        tween(opacity).to(0.22, { opacity: 255 }, { easing: 'sineOut' }).start();
    }

    public hide(): void {
        this.hideHand();
        if (!this.bannerNode || !this.bannerNode.isValid) {
            return;
        }
        this.isActive = false;
        const opacity = this.bannerNode.getComponent(UIOpacity)!;
        Tween.stopAllByTarget(opacity);
        tween(opacity).to(0.22, { opacity: 0 }, { easing: 'sineInOut' }).start();
    }

    /**
     * Loops a smooth duplicate ghost-card (or multi-card ghost stack) drag nudge from `fromPos` to `toPos`.
     * Real cards on the board remain untouched & draggable.
     */
    public showDragHand(
        fromPos: Vec3,
        toPos: Vec3,
        stackCount?: number,
        ghostCard?: { type: string; word: string; categoryName: string; totalInCategory: number },
        cardW = 312,
        cardH = 424
    ): void {
        if (!this.handNode || !this.handOpacity || !this.handNode.isValid) {
            return;
        }
        this.stopHandTweens();

        const h = this.handNode;
        const op = this.handOpacity;
        const gStack = this.ghostStackNode;
        const gOp = this.ghostStackOpacity;
        const count = stackCount && stackCount > 1 ? stackCount : 1;

        const useGhost = !!(ghostCard && gStack && gOp && gStack.isValid);
        if (useGhost && gStack && ghostCard) {
            this.rebuildGhostStackVisual(gStack, ghostCard, count, cardW, cardH);
            gStack.active = true;
            if (this.handLayer && this.handLayer.isValid) {
                gStack.setSiblingIndex(this.handLayer.children.length - 1);
            }
        } else if (gStack && gStack.isValid) {
            gStack.active = false;
        }

        if (this.handLayer && this.handLayer.isValid) {
            h.setSiblingIndex(this.handLayer.children.length - 1);
        }

        h.active = true;

        // Fingertip lands near top-center of the front card matching Screenshot 2
        const handFrom = new Vec3(fromPos.x - 16, fromPos.y + (count > 1 ? 156 : 70), 0);
        const handTo = new Vec3(toPos.x - 16, toPos.y + (count > 1 ? 156 : 70), 0);

        const loopDrag = () => {
            if (!this.isValid || !h.isValid || !h.active) return;

            h.setPosition(handFrom);
            h.setScale(1.04, 1.04, 1);
            op.opacity = 0;

            tween(op)
                .to(0.18, { opacity: 255 }, { easing: 'sineOut' })
                .delay(0.14 + 0.88 + 0.22)
                .to(0.20, { opacity: 0 }, { easing: 'sineIn' })
                .start();

            tween(h)
                .delay(0.18)
                .to(0.14, { scale: new Vec3(0.92, 0.92, 1) }, { easing: 'quadOut' })
                .to(0.88, { position: handTo.clone() }, { easing: 'sineInOut' })
                .to(0.12, { scale: new Vec3(1.02, 1.02, 1) }, { easing: 'quadOut' })
                .delay(0.45)
                .call(loopDrag)
                .start();

            if (useGhost && gStack && gOp && gStack.isValid && gOp.isValid) {
                gStack.setPosition(fromPos);
                gStack.setScale(1.0, 1.0, 1);
                gOp.opacity = 0;

                tween(gOp)
                    .to(0.18, { opacity: 238 }, { easing: 'sineOut' })
                    .delay(0.14 + 0.88 + 0.22)
                    .to(0.20, { opacity: 0 }, { easing: 'sineIn' })
                    .start();

                tween(gStack)
                    .delay(0.18)
                    .to(0.14, { scale: new Vec3(1.05, 1.05, 1) }, { easing: 'quadOut' })
                    .to(0.88, { position: toPos.clone() }, { easing: 'sineInOut' })
                    .to(0.12, { scale: new Vec3(1.0, 1.0, 1) }, { easing: 'quadOut' })
                    .start();
            }
        };

        loopDrag();
    }

    /**
     * Loops a tactile tap bounce gesture over `targetPos` (used on the Draw Pile step).
     */
    public showTapHand(targetPos: Vec3): void {
        if (!this.handNode || !this.handOpacity || !this.handNode.isValid) {
            return;
        }
        this.stopHandTweens();
        if (this.ghostStackNode && this.ghostStackNode.isValid) {
            this.ghostStackNode.active = false;
        }

        const h = this.handNode;
        const op = this.handOpacity;
        if (this.handLayer && this.handLayer.isValid) {
            h.setSiblingIndex(this.handLayer.children.length - 1);
        }

        h.active = true;
        h.setPosition(targetPos);
        h.setScale(1, 1, 1);
        op.opacity = 255;

        const base = targetPos.clone();
        const pressed = new Vec3(targetPos.x - 8, targetPos.y + 8, targetPos.z);

        const loopTap = () => {
            if (!this.isValid || !h.isValid || !h.active) return;
            tween(h)
                .to(0.26, { position: pressed, scale: new Vec3(0.86, 0.86, 1) }, { easing: 'sineInOut' })
                .to(0.28, { position: base, scale: new Vec3(1.02, 1.02, 1) }, { easing: 'backOut' })
                .delay(0.45)
                .call(loopTap)
                .start();
        };

        loopTap();
    }

    public hideHand(): void {
        this.stopHandTweens();
        if (this.handNode && this.handNode.isValid) {
            this.handNode.active = false;
        }
        if (this.handOpacity && this.handOpacity.isValid) {
            this.handOpacity.opacity = 0;
        }
        if (this.ghostStackNode && this.ghostStackNode.isValid) {
            this.ghostStackNode.active = false;
        }
        if (this.ghostStackOpacity && this.ghostStackOpacity.isValid) {
            this.ghostStackOpacity.opacity = 0;
        }
    }

    /**
     * Rebuilds the ghost stack visual layers (1..N stacked cards + red badge on top-right corner).
     */
    private rebuildGhostStackVisual(
        container: Node,
        card: { type: string; word: string; categoryName: string; totalInCategory: number },
        count: number,
        w: number,
        h: number
    ): void {
        // Remove previous card layer children while preserving the red badge node
        const badgeRef = this.ghostStackBadge;
        const toRemove: Node[] = [];
        for (const child of container.children) {
            if (child !== badgeRef) {
                toRemove.push(child);
            }
        }
        for (const c of toRemove) {
            c.destroy();
        }

        const isCategory = card.type === 'category';
        const layers = Math.min(4, Math.max(1, count));
        const stepY = 18; // Crisp fanned card edge visible behind the front card

        for (let i = 0; i < layers; i++) {
            const isFront = i === layers - 1;
            const layerOffsetY = (layers - 1 - i) * stepY;

            const cardNode = new Node(`GhostLayer_${i}`);
            cardNode.layer = Layers.Enum.UI_2D;
            cardNode.setPosition(0, layerOffsetY, i);
            cardNode.addComponent(UITransform).setContentSize(w, h);

            if (!isCategory && isFront && this.cachedFaceFrame) {
                // High-res cream card face sprite for front word card
                const sp = cardNode.addComponent(Sprite);
                sp.sizeMode = Sprite.SizeMode.CUSTOM;
                sp.spriteFrame = this.cachedFaceFrame;
            } else {
                const g = cardNode.addComponent(Graphics);
                // Soft drop shadow on bottom-most layer
                if (i === 0) {
                    g.fillColor = new Color(18, 52, 108, 72);
                    g.roundRect(-w * 0.5, -h * 0.5 - 10, w, h, 28);
                    g.fill();
                }

                if (isCategory && isFront) {
                    // Gold diamond category card (matches Kitchen 0/4 & Sky 0/5)
                    g.fillColor = new Color(238, 160, 18, 255);
                    g.roundRect(-w * 0.5, -h * 0.5, w, h, 28);
                    g.fill();
                    g.fillColor = new Color(255, 214, 42, 255);
                    g.roundRect(-w * 0.5 + 3, -h * 0.5 + 3, w - 6, h - 6, 26);
                    g.fill();
                    g.fillColor = new Color(255, 248, 232, 255);
                    g.roundRect(-w * 0.5 + 12, -h * 0.5 + 12, w - 24, h - 24, 20);
                    g.fill();

                    // Gold 4-point diamond symbol
                    const dy = 74;
                    const dr = 34;
                    g.fillColor = new Color(255, 204, 18, 255);
                    g.moveTo(0, dy + dr);
                    g.quadraticCurveTo(dr * 0.25, dy + dr * 0.25, dr, dy);
                    g.quadraticCurveTo(dr * 0.25, dy - dr * 0.25, 0, dy - dr);
                    g.quadraticCurveTo(-dr * 0.25, dy - dr * 0.25, -dr, dy);
                    g.quadraticCurveTo(-dr * 0.25, dy + dr * 0.25, 0, dy + dr);
                    g.close();
                    g.fill();
                } else {
                    // Clean cream word card edge / stacked layer
                    g.fillColor = Color.WHITE;
                    g.strokeColor = new Color(204, 186, 160, 220);
                    g.lineWidth = 3;
                    g.roundRect(-w * 0.5, -h * 0.5, w, h, 26);
                    g.fill();
                    g.stroke();

                    g.fillColor = isFront
                        ? new Color(255, 246, 230, 255)
                        : new Color(248, 238, 222, 255);
                    g.roundRect(-w * 0.5 + 8, -h * 0.5 + 8, w - 16, h - 16, 20);
                    g.fill();
                }
            }

            if (isFront) {
                const titleNode = new Node('GhostWord');
                titleNode.layer = Layers.Enum.UI_2D;
                titleNode.setPosition(0, isCategory ? -12 : 0, 1);
                titleNode.addComponent(UITransform).setContentSize(w - 40, 100);
                const tLbl = titleNode.addComponent(Label);
                tLbl.string = isCategory ? card.categoryName : card.word;
                tLbl.fontSize = 54;
                tLbl.lineHeight = 64;
                tLbl.isBold = true;
                tLbl.color = new Color(98, 60, 37, 255);
                tLbl.horizontalAlign = Label.HorizontalAlign.CENTER;
                tLbl.verticalAlign = Label.VerticalAlign.CENTER;
                tLbl.overflow = Label.Overflow.SHRINK;
                cardNode.addChild(titleNode);

                if (isCategory) {
                    const cntNode = new Node('GhostCount');
                    cntNode.layer = Layers.Enum.UI_2D;
                    cntNode.setPosition(0, -h * 0.5 + 56, 1);
                    cntNode.addComponent(UITransform).setContentSize(w - 40, 56);
                    const cLbl = cntNode.addComponent(Label);
                    cLbl.string = `0/${card.totalInCategory}`;
                    cLbl.fontSize = 40;
                    cLbl.lineHeight = 48;
                    cLbl.isBold = true;
                    cLbl.color = new Color(157, 94, 35, 255);
                    cLbl.horizontalAlign = Label.HorizontalAlign.CENTER;
                    cLbl.verticalAlign = Label.VerticalAlign.CENTER;
                    cardNode.addChild(cntNode);
                }
            }

            container.addChild(cardNode);
        }

        // Keep red stack count badge pinned on top-right corner of the fanned stack
        if (this.ghostStackBadge && this.ghostStackBadgeLabel) {
            if (count > 1) {
                this.ghostStackBadge.active = true;
                this.ghostStackBadgeLabel.string = String(count);
                this.ghostStackBadge.setPosition(
                    w * 0.5 - 12,
                    h * 0.5 + (layers - 1) * stepY - 12,
                    20
                );
                this.ghostStackBadge.setSiblingIndex(container.children.length - 1);
            } else {
                this.ghostStackBadge.active = false;
            }
        }
    }

    private stopHandTweens(): void {
        if (this.handNode && this.handNode.isValid) {
            Tween.stopAllByTarget(this.handNode);
        }
        if (this.handOpacity && this.handOpacity.isValid) {
            Tween.stopAllByTarget(this.handOpacity);
        }
        if (this.ghostStackNode && this.ghostStackNode.isValid) {
            Tween.stopAllByTarget(this.ghostStackNode);
        }
        if (this.ghostStackOpacity && this.ghostStackOpacity.isValid) {
            Tween.stopAllByTarget(this.ghostStackOpacity);
        }
    }

    public pulseNode(target: Node): void {
        Tween.stopAllByTarget(target);
        tween(target)
            .to(0.25, { scale: new Vec3(1.06, 1.06, 1) })
            .to(0.25, { scale: new Vec3(1, 1, 1) })
            .start();
    }

    onDestroy(): void {
        this.stopHandTweens();
        if (this.bannerNode && this.bannerNode.isValid) {
            const op = this.bannerNode.getComponent(UIOpacity);
            if (op && op.isValid) Tween.stopAllByTarget(op);
        }
    }
}
