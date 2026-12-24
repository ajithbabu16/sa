import { EventTouch, Node, UITransform, Vec3 } from 'cc';
import { Card } from './Card';
import { CardPlacementAnimator } from './CardPlacementAnimator';
import { SoundManager } from './SoundManager';

export interface DragCallbacks {
    canDragCard: (card: Card) => string[] | null;
    onCardTapped: (card: Card, stackIds: string[]) => void;
    onStackDragging?: (card: Card, stackIds: string[], worldPos: Vec3) => void;
    onStackDropped: (card: Card, stackIds: string[], worldPos: Vec3) => boolean;
    onDrawCardTapped?: () => void;
}

/**
 * Handles smooth touch drag-and-drop AND quick tap-to-auto-move for single cards and same-category stacks,
 * using CardPlacementAnimator for crisp lift, follow, invalid shake, and eased return animations.
 */
export class DragDropController {
    private dragStack: Node[] = [];
    private dragIds: string[] = [];
    private dragCard: Card | null = null;
    private startWorldPos: Vec3 = new Vec3();
    private originalPositions: Vec3[] = [];
    private originalSiblingIndices: number[] = [];
    private hasMovedSignificantly: boolean = false;

    constructor(
        private dragLayerParent: Node,
        private getCardNode: (id: string) => Node | undefined,
        private callbacks: DragCallbacks,
        private animator?: CardPlacementAnimator
    ) {}

    public bindCardNode(cardNode: Node, card: Card): void {
        cardNode.on(Node.EventType.TOUCH_START, (e: EventTouch) => this.onStart(e, card), cardNode);
        cardNode.on(Node.EventType.TOUCH_MOVE, (e: EventTouch) => this.onMove(e), cardNode);
        cardNode.on(Node.EventType.TOUCH_END, (e: EventTouch) => this.onEnd(e), cardNode);
        cardNode.on(Node.EventType.TOUCH_CANCEL, (e: EventTouch) => this.onEnd(e), cardNode);
    }

    private onStart(e: EventTouch, card: Card): void {
        if (card.zone === 'draw') {
            e.propagationStopped = true;
            this.callbacks.onDrawCardTapped?.();
            return;
        }
        const stackIds = this.callbacks.canDragCard(card);
        if (!stackIds || stackIds.length === 0) {
            return;
        }

        e.propagationStopped = true;
        const uiLoc = e.getUILocation();
        this.startWorldPos.set(uiLoc.x, uiLoc.y, 0);
        this.dragCard = card;
        this.dragIds = stackIds;
        this.dragStack = [];
        this.originalPositions = [];
        this.originalSiblingIndices = [];
        this.hasMovedSignificantly = false;

        for (const id of stackIds) {
            const n = this.getCardNode(id);
            if (!n) continue;
            const c = n.getComponent(Card);
            const anchorPos = c ? c.homePos.clone() : n.position.clone();
            this.dragStack.push(n);
            this.originalPositions.push(anchorPos);
            this.originalSiblingIndices.push(n.getSiblingIndex());
            if (this.animator) {
                this.animator.lift(n);
            } else {
                n.setSiblingIndex(this.dragLayerParent.children.length - 1);
            }
        }
        SoundManager.playCardLift();
    }

    private onMove(e: EventTouch): void {
        if (!this.dragCard || this.dragStack.length === 0) {
            return;
        }
        const uiLoc = e.getUILocation();
        const dx = uiLoc.x - this.startWorldPos.x;
        const dy = uiLoc.y - this.startWorldPos.y;
        if (Math.hypot(dx, dy) > 16) {
            this.hasMovedSignificantly = true;
        }

        const ut = this.dragLayerParent.getComponent(UITransform);
        const startLocal = ut ? ut.convertToNodeSpaceAR(new Vec3(this.startWorldPos.x, this.startWorldPos.y, 0)) : this.startWorldPos;
        const curLocal = ut ? ut.convertToNodeSpaceAR(new Vec3(uiLoc.x, uiLoc.y, 0)) : new Vec3(uiLoc.x, uiLoc.y, 0);
        const localDx = curLocal.x - startLocal.x;
        const localDy = curLocal.y - startLocal.y;

        this.dragStack.forEach((n, idx) => {
            const orig = this.originalPositions[idx];
            if (this.animator) {
                this.animator.follow(n, orig.x + localDx, orig.y + localDy);
            } else {
                n.setPosition(orig.x + localDx, orig.y + localDy, 5);
            }
        });

        if (this.hasMovedSignificantly && this.callbacks.onStackDragging) {
            this.callbacks.onStackDragging(this.dragCard, this.dragIds, new Vec3(uiLoc.x, uiLoc.y, 0));
        }
    }

    private onEnd(e: EventTouch): void {
        if (!this.dragCard || this.dragStack.length === 0) {
            return;
        }
        const card = this.dragCard;
        const stackIds = this.dragIds.slice();
        const nodes = this.dragStack.slice();
        const origPos = this.originalPositions.slice();
        const origSib = this.originalSiblingIndices.slice();

        this.dragCard = null;
        this.dragIds = [];
        this.dragStack = [];

        if (!this.hasMovedSignificantly) {
            // Stop any active shake tween and snap strictly back to canonical homePos
            nodes.forEach((n, i) => {
                n.setScale(1, 1, 1);
                n.setPosition(origPos[i]);
                n.setSiblingIndex(origSib[i]);
            });
            this.callbacks.onCardTapped(card, stackIds);
            return;
        }

        const uiLoc = e.getUILocation();
        const dropAccepted = this.callbacks.onStackDropped(card, stackIds, new Vec3(uiLoc.x, uiLoc.y, 0));
        // Always clear cyan hover border on drop release
        for (const id of stackIds) {
            this.getCardNode(id)?.getComponent(Card)?.setSelected(false);
        }
        if (!dropAccepted) {
            SoundManager.playInvalid();
            nodes.forEach((n, i) => {
                if (this.animator) {
                    this.animator.invalid(n, origPos[i].x, origPos[i].y, () => {
                        n.setSiblingIndex(origSib[i]);
                    });
                } else {
                    n.setScale(1, 1, 1);
                    n.setPosition(origPos[i]);
                    n.setSiblingIndex(origSib[i]);
                }
            });
        }
    }
}
