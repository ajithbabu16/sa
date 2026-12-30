import { _decorator, Color, Component, Graphics, Label, Layers, Node, resources, Sprite, SpriteFrame, Tween, tween, UIOpacity, UITransform, Vec3 } from 'cc';
import { AssociationEngine } from './AssociationEngine';
import { Card } from './Card';
import { CardPlacementAnimator } from './CardPlacementAnimator';
import { CategoryManager } from './CategoryManager';
import { ColumnManager } from './ColumnManager';
import { DeckManager } from './DeckManager';
import { DragDropController } from './DragDropController';
import { DrawPileManager } from './DrawPileManager';
import { CardData, GameSnapshot, LayoutConfig, LevelJson } from './GameTypes';
import { GameUIManager } from './GameUIManager';
import { HintManager } from './HintManager';
import { LevelLoader } from './LevelLoader';
import { buildLevel1FTUEDeal, FTUE_STEPS, FTUEStepDef } from './Level1FTUE';
import { MoveValidator } from './MoveValidator';
import { SaveManager } from './SaveManager';
import { SoundManager } from './SoundManager';
import { TutorialManager } from './TutorialManager';
import { UndoManager } from './UndoManager';
import { CardFeedbackAnimator } from '../ui/CardFeedbackAnimator';

const { ccclass } = _decorator;

/**
 * Core gameplay coordinator:
 * - Builds responsive 4 category diamond slots, 4 tableau columns, and upper-right draw/waste pile.
 * - Connects drag-and-drop, tap-to-auto-move, undo, hint, category completion animations, and win callback.
 */
@ccclass('BoardManager')
export class BoardManager extends Component {
    public onLevelWon: ((levelNumber: number) => void) | null = null;
    public onOutOfMoves: (() => void) | null = null;

    private deck = new DeckManager();
    private association = new AssociationEngine();
    private columns = new ColumnManager();
    private categories = new CategoryManager();
    private drawPile = new DrawPileManager();
    private undoManager = new UndoManager();
    private validator!: MoveValidator;
    private hintManager!: HintManager;
    private dragDrop!: DragDropController;
    private uiManager!: GameUIManager;
    private tutorial!: TutorialManager;
    private animator!: CardPlacementAnimator;
    private feedbackAnimator!: CardFeedbackAnimator;

    private cardNodes: Map<string, Node> = new Map();
    private cardComps: Map<string, Card> = new Map();
    private categorySlotNodes: Node[] = [];
    private tableauSlotNodes: Node[] = [];
    private drawPileNode: Node | null = null;
    private drawCountLabel: Label | null = null;
    private drawStackGfx: Graphics | null = null;
    private drawRecycleIcon: Node | null = null;
    private drawBaseBackNode: Node | null = null;

    private boardLayer!: Node;
    private cardLayer!: Node;
    private overlayLayer!: Node;
    private drawCountBadgeNode: Node | null = null;

    private currentLevelNumber = 1;
    private moves = 0;
    private isBusy = false;
    private canPersistBoard = false;
    private wasteDragShifted = false;
    private hintedCardIds: string[] = [];

    // Level 1 FTUE state (0 = inactive / Levels 2–30)
    private ftueActive = false;
    private ftueStepIndex = 0;

    // Impressive, bold portrait card proportions matching the 1440 x 3200 design canvas
    private readonly layout: LayoutConfig = {
        designWidth: 1440,
        designHeight: 3200,
        cardWidth: 312,
        cardHeight: 424,
        columnGap: 30,
        tableauOverlapDown: 56,
        tableauOverlapUp: 88,
        categoryRowY: 325,
        tableauTopY: -140,
        drawPileX: 513,
        drawPileY: 960,
        wastePileX: 171,
        wastePileY: 960,
        hudY: 1320,
        bottomBarY: -1210,
    };

    public initialize(uiManager: GameUIManager, tutorial: TutorialManager): void {
        this.uiManager = uiManager;
        this.tutorial = tutorial;
        this.animator = this.getComponent(CardPlacementAnimator) ?? this.addComponent(CardPlacementAnimator);

        this.validator = new MoveValidator(
            this.association,
            this.categories,
            this.columns,
            (id) => this.deck.getCard(id)
        );
        this.hintManager = new HintManager(
            this.columns,
            this.categories,
            this.drawPile,
            this.validator,
            (id) => this.deck.getCard(id)
        );

        this.boardLayer = new Node('BoardLayer');
        this.boardLayer.layer = Layers.Enum.UI_2D;
        this.boardLayer.addComponent(UITransform).setContentSize(this.layout.designWidth, this.layout.designHeight);
        this.node.addChild(this.boardLayer);

        this.cardLayer = new Node('CardLayer');
        this.cardLayer.layer = Layers.Enum.UI_2D;
        this.cardLayer.addComponent(UITransform).setContentSize(this.layout.designWidth, this.layout.designHeight);
        this.node.addChild(this.cardLayer);

        this.overlayLayer = new Node('OverlayLayer');
        this.overlayLayer.layer = Layers.Enum.UI_2D;
        this.overlayLayer.addComponent(UITransform).setContentSize(this.layout.designWidth, this.layout.designHeight);
        this.node.addChild(this.overlayLayer);

        this.dragDrop = new DragDropController(
            this.cardLayer,
            (id) => this.cardNodes.get(id),
            {
                canDragCard: (card) => this.getMovableStackForCard(card),
                onCardTapped: (card, stackIds) => this.handleCardTap(card, stackIds),
                onStackDragging: (card, stackIds, worldPos) => this.handleStackDragging(card, stackIds, worldPos),
                onStackDropped: (card, stackIds, worldPos) => this.handleStackDrop(card, stackIds, worldPos),
                onDrawCardTapped: () => this.onDrawPileTapped(),
            },
            this.animator
        );

        this.buildStaticSlots();
        this.tutorial.initHandOverlay(this.overlayLayer);
        this.feedbackAnimator = this.getComponent(CardFeedbackAnimator) ?? this.addComponent(CardFeedbackAnimator);
        this.feedbackAnimator.initialize(this.overlayLayer);
    }

    public startLevel(level: LevelJson, forceFresh = false): void {
        const levelNum = LevelLoader.getLevelNumber(level);
        this.currentLevelNumber = levelNum;
        this.moves = (typeof level.moves === 'number' && level.moves > 0)
            ? Math.floor(level.moves)
            : 50;
        this.isBusy = false;
        this.canPersistBoard = false;
        this.clearHints();
        this.undoManager.clear();
        this.feedbackAnimator?.resetForNewLevel();

        if (forceFresh) {
            SaveManager.clearBoardState();
        }

        // Clear existing card nodes (preserve drawCountBadgeNode inside cardLayer!)
        const badgeRef = this.drawCountBadgeNode;
        if (badgeRef && badgeRef.parent === this.cardLayer) {
            badgeRef.removeFromParent();
        }
        this.cardLayer.removeAllChildren();
        if (badgeRef && badgeRef.isValid) {
            this.cardLayer.addChild(badgeRef);
        }
        this.cardNodes.clear();
        this.cardComps.clear();

        // Use exact scripted FTUE layout on Level 1; Levels 2–30 use levels.json untouched.
        let allCards: CardData[];
        if (levelNum === 1) {
            const ftueDeal = buildLevel1FTUEDeal();
            this.association.initialize(ftueDeal.categories);
            this.categories.reset();
            this.deck.registerCards(ftueDeal.allCards);
            allCards = ftueDeal.allCards;

            // Pre-fill Slot 1: Tree (2/4, Branch visible)
            const pf = ftueDeal.preFilledSlot;
            this.categories.activateCategory(pf.slotIndex, pf.categoryId, pf.categoryName, pf.targetCount);
            for (const cid of pf.collectedIds) {
                this.categories.addWordToSlot(pf.slotIndex, cid);
            }

            this.columns.reset(ftueDeal.columns);
            this.drawPile.reset(ftueDeal.drawIds, []);
            this.ftueActive = true;
            this.ftueStepIndex = 0;
        } else {
            this.ftueActive = false;
            this.ftueStepIndex = 0;
            const { categoryCards, wordCards, categories } = LevelLoader.buildCardsForLevel(level);
            this.association.initialize(categories);
            this.categories.reset();

            allCards = [...categoryCards, ...wordCards];
            this.deck.registerCards(allCards);

            // Deterministic fair deal across 4 tableau columns + draw pile
            const shuffledCats = this.deck.shuffleSeeded(categoryCards, levelNum * 17 + 3);
            const shuffledWords = this.deck.shuffleSeeded(wordCards, levelNum * 31 + 7);

            const cols: string[][] = [[], [], [], []];
            const drawIds: string[] = [];

            const initialCatsOnBoard = Math.min(2, shuffledCats.length);
            const remainingCats = shuffledCats.slice(initialCatsOnBoard);
            const pool = [...remainingCats, ...shuffledWords];

            const dealtPool = this.deck.shuffleSeeded(pool, levelNum * 53 + 11);
            const staircaseDownCounts = levelNum >= 2 ? [4, 3, 2, 1] : [3, 2, 2, 1];
            for (let c = 0; c < 4; c++) {
                const downCount = staircaseDownCounts[c];
                for (let d = 0; d < downCount; d++) {
                    const next = dealtPool.pop();
                    if (next) {
                        next.faceUp = false;
                        cols[c].push(next.id);
                    }
                }
                if (c < initialCatsOnBoard) {
                    const catCard = shuffledCats[c];
                    catCard.faceUp = true;
                    cols[c].push(catCard.id);
                } else {
                    const top = dealtPool.pop();
                    if (top) {
                        top.faceUp = true;
                        cols[c].push(top.id);
                    }
                }
            }

            while (dealtPool.length > 0) {
                const card = dealtPool.pop()!;
                card.faceUp = false;
                drawIds.push(card.id);
            }

            this.columns.reset(cols);
            this.drawPile.reset(drawIds, []);
        }

        // Restore partial in-progress board state if player killed & relaunched mid-level!
        let restoredFromSave = false;
        if (!forceFresh) {
            const rawSaved = SaveManager.loadBoardState(levelNum);
            if (rawSaved) {
                try {
                    const parsed = JSON.parse(rawSaved) as {
                        snapshot?: GameSnapshot;
                        ftueStepIndex?: number;
                    };
                    if (
                        parsed?.snapshot &&
                        Array.isArray(parsed.snapshot.columns) &&
                        parsed.snapshot.columns.length === 4 &&
                        Array.isArray(parsed.snapshot.categorySlots) &&
                        Array.isArray(parsed.snapshot.drawPile) &&
                        Array.isArray(parsed.snapshot.wastePile) &&
                        parsed.snapshot.faceUpMap &&
                        (levelNum === 1 || parsed.snapshot.moves > 0)
                    ) {
                        this.restoreSnapshot(parsed.snapshot);
                        // Safety guard: the exposed top card of every non-empty tableau column must always be face-up
                        for (let c = 0; c < 4; c++) {
                            const col = this.columns.getColumn(c);
                            if (col.length > 0) {
                                const topCard = this.deck.getCard(col[col.length - 1]);
                                if (topCard && !topCard.faceUp) {
                                    topCard.faceUp = true;
                                }
                            }
                        }
                        if (typeof parsed.ftueStepIndex === 'number' && parsed.ftueStepIndex >= 0) {
                            this.ftueStepIndex = parsed.ftueStepIndex;
                            if (
                                this.ftueStepIndex >= FTUE_STEPS.length ||
                                FTUE_STEPS[this.ftueStepIndex]?.mode === 'complete'
                            ) {
                                this.ftueActive = false;
                            }
                        }
                        restoredFromSave = true;
                    } else if (parsed?.snapshot && levelNum >= 2 && parsed.snapshot.moves <= 0) {
                        // Saved at Out-of-Moves (KPP): clear so level resets cleanly on relaunch
                        SaveManager.clearBoardState();
                    }
                } catch {
                    SaveManager.clearBoardState();
                }
            }
        }

        // Create card visual nodes
        for (const cardData of allCards) {
            const n = new Node(`Card_${cardData.id}`);
            n.layer = Layers.Enum.UI_2D;
            const comp = n.addComponent(Card);
            comp.init(cardData, this.layout.cardWidth, this.layout.cardHeight);
            this.cardLayer.addChild(n);
            this.cardNodes.set(cardData.id, n);
            this.cardComps.set(cardData.id, comp);
            this.dragDrop.bindCardNode(n, comp);
        }

        this.refreshAllVisuals();
        this.updateHUD();
        // Enable auto-save AFTER initial load/restore completes
        this.canPersistBoard = true;
        if (!restoredFromSave) {
            this.persistBoardProgress();
        }

        if (levelNum === 1) {
            this.uiManager.setMovesInfinite(true);
            this.uiManager.setSettingsButtonVisible(false);
            this.uiManager.setBottomControlsVisible(false);
            this.scheduleOnce(() => {
                if (this.isValid && this.ftueActive) {
                    this.showCurrentFTUEStep();
                }
            }, 0.25);
        } else {
            this.uiManager.setMovesInfinite(false);
            this.uiManager.setSettingsButtonVisible(true);
            this.uiManager.setBottomControlsVisible(true);
            this.tutorial.hide();
        }
    }

    public addMoves(extra: number): void {
        if (extra <= 0) return;
        this.moves = Math.max(0, this.moves + Math.floor(extra));
        this.isBusy = false;
        this.uiManager.animateAddedMoves(Math.floor(extra), this.moves);
        this.persistBoardProgress();
    }

    private isLevelComplete(): boolean {
        const total = this.association.getTotalCategoryCount();
        return total > 0 && this.categories.getCompletedCount() >= total;
    }

    private checkOutOfMoves(): void {
        if (this.currentLevelNumber < 2) return;
        if (this.moves > 0) return;
        if (this.isLevelComplete()) return;
        // Clear saved board state while KPP is shown so kill & relaunch resets this level cleanly;
        // if player buys +10 or watches ad for +5, addMoves() re-saves the resumed progress.
        SaveManager.clearBoardState();
        this.onOutOfMoves?.();
    }

    /**
     * Pre-stacks all tableau cards face-down at the Draw Pile BEFORE Home / Loading fades out,
     * so no fully laid-out cards ever show behind the fading Solitaire Word Journey logo!
     */
    public prepareEnterDealStaged(): void {
        if (this.ftueActive || this.currentLevelNumber === 1) return;
        const deckX = this.layout.drawPileX;
        const deckY = this.layout.drawPileY;
        let idx = 0;
        for (let c = 0; c < 4; c++) {
            const colIds = this.columns.getColumn(c);
            for (let r = 0; r < colIds.length; r++) {
                const id = colIds[r];
                const node = this.cardNodes.get(id);
                const comp = this.cardComps.get(id);
                if (!node || !comp || !node.active) continue;
                Tween.stopAllByTarget(node);
                node.setPosition(deckX, deckY, idx * 0.01);
                // Keep hidden inside Draw Pile until playEnterDealAnimation launches each card
                node.setScale(0, 0, 1);
                node.angle = 0;
                idx++;
            }
        }
    }

    /**
     * Smooth, fine-tuned Puzzle Enter Deal Animation:
     * - Staggered curved arc flight from the upper-right Draw Pile into all 4 tableau columns.
     * - Subtle rotation tilt during travel returning smoothly to 0° on landing.
     * - Exposed top cards flip smoothly face-up upon landing with card-flip SFX.
     * - Disables input (isBusy = true) until every card settles, keeping stock pile & HUD stationary.
     */
    public playEnterDealAnimation(): void {
        if (this.ftueActive || this.currentLevelNumber === 1) return;

        // Deal row-by-row (r = 0..max) across the 4 columns so all columns fill evenly together!
        const dealQueue: Array<{ node: Node; comp: Card; targetPos: Vec3; shouldFlip: boolean; tilt: number }> = [];
        let maxRows = 0;
        for (let c = 0; c < 4; c++) {
            maxRows = Math.max(maxRows, this.columns.getColumn(c).length);
        }

        let sib = 0;
        for (let r = 0; r < maxRows; r++) {
            for (let c = 0; c < 4; c++) {
                const colIds = this.columns.getColumn(c);
                if (r >= colIds.length) continue;
                const id = colIds[r];
                const node = this.cardNodes.get(id);
                const comp = this.cardComps.get(id);
                if (!node || !comp || !node.active) continue;

                // Lock final back-to-front sibling order BEFORE animation starts (zero Z-pop!)
                node.setSiblingIndex(sib++);
                const isTop = r === colIds.length - 1;
                const tilt = (c - 1.5) * -3.0;
                dealQueue.push({
                    node,
                    comp,
                    targetPos: comp.homePos.clone(),
                    shouldFlip: isTop && comp.data.faceUp,
                    tilt,
                });
            }
        }

        if (dealQueue.length === 0) return;

        this.isBusy = true;
        const deckX = this.layout.drawPileX;
        const deckY = this.layout.drawPileY;
        const firstCardDelay = 0.06;
        const stagger = 0.065;
        const flightDuration = 0.44;
        const arcHeight = 140;

        // Keep every card hidden at the stock pile origin until its own launch tick (zero pile glitch!)
        for (let i = 0; i < dealQueue.length; i++) {
            const item = dealQueue[i];
            Tween.stopAllByTarget(item.node);
            item.node.setPosition(deckX, deckY, 0);
            item.node.setScale(0, 0, 1);
            item.node.angle = 0;
            if (item.shouldFlip) {
                item.comp.data.faceUp = false;
                item.comp.refreshVisual(undefined, undefined, false);
            }
        }

        let completed = 0;
        let finished = false;
        const finishDeal = () => {
            if (finished) return;
            finished = true;
            this.isBusy = false;
            this.refreshAllVisuals();
        };

        dealQueue.forEach((item, index) => {
            const { node, comp, targetPos, shouldFlip, tilt } = item;
            const delay = firstCardDelay + index * stagger;
            const ctrlX = (deckX + targetPos.x) * 0.5;
            const ctrlY = Math.max(deckY, targetPos.y) + arcHeight;
            const anim = { t: 0 };

            tween(anim)
                .delay(delay)
                .call(() => {
                    if (!node.isValid) return;
                    node.setScale(0.78, 0.78, 1);
                    if (index % 3 === 0) SoundManager.playCardLift();
                })
                .to(flightDuration, { t: 1 }, {
                    easing: 'cubicOut',
                    onUpdate: () => {
                        if (!node.isValid) return;
                        const u = anim.t;
                        const inv = 1 - u;
                        // Single continuous quadratic Bezier curve — ZERO mid-air hitch or pause!
                        const x = inv * inv * deckX + 2 * inv * u * ctrlX + u * u * targetPos.x;
                        const y = inv * inv * deckY + 2 * inv * u * ctrlY + u * u * targetPos.y;
                        node.setPosition(x, y, 0);
                        const sc = 0.78 + 0.22 * u;
                        node.setScale(sc, sc, 1);
                        // Gentle tilt peaking mid-flight and settling smoothly to 0° on landing
                        node.angle = tilt * Math.sin(u * Math.PI);
                    },
                })
                .call(() => {
                    if (!node.isValid) {
                        completed++;
                        if (completed >= dealQueue.length) finishDeal();
                        return;
                    }
                    node.setPosition(targetPos);
                    node.angle = 0;

                    if (shouldFlip) {
                        this.animator.flipReveal(
                            node,
                            () => {
                                comp.data.faceUp = true;
                                comp.refreshVisual(undefined, undefined, false);
                                SoundManager.playCardFlip();
                            },
                            () => {
                                node.setScale(1, 1, 1);
                                node.angle = 0;
                                node.setPosition(targetPos);
                                completed++;
                                if (completed >= dealQueue.length) finishDeal();
                            }
                        );
                    } else {
                        node.setScale(1, 1, 1);
                        completed++;
                        if (completed >= dealQueue.length) finishDeal();
                    }
                })
                .start();
        });

        // Safety fallback so input is never permanently locked
        const maxTotal = firstCardDelay + dealQueue.length * stagger + flightDuration + 0.65;
        this.scheduleOnce(() => finishDeal(), maxTotal);
    }

    public triggerUndo(): void {
        if (this.isBusy) return;
        const snap = this.undoManager.popSnapshot();
        if (!snap) {
            this.uiManager.showToast('Nothing to undo');
            return;
        }
        this.clearHints();

        // 1. Capture current visible positions, face states, and stock count BEFORE restoring snapshot
        const prevDrawCount = this.drawPile.getDrawCount();
        const oldPositions = new Map<string, Vec3>();
        const oldFaceUp = new Map<string, boolean>();
        this.cardNodes.forEach((n, id) => {
            const c = this.cardComps.get(id);
            if (n.active && c) {
                oldPositions.set(id, n.position.clone());
                oldFaceUp.set(id, c.data.faceUp);
            }
        });

        // 2. Restore logical snapshot & lay out final resting positions (homePos)
        this.restoreSnapshot(snap);
        this.refreshAllVisuals();
        SoundManager.playUndo();

        // Update HUD immediately EXCEPT hold draw count until reverse flip finishes landing on deck
        const newDrawCount = this.drawPile.getDrawCount();
        const isDrawUndo = newDrawCount > prevDrawCount;
        this.uiManager.setLevel(this.currentLevelNumber);
        this.uiManager.setMoves(this.moves);
        this.uiManager.setUndoCount(this.undoManager.getCount());
        this.uiManager.setProgress(
            this.categories.getCompletedCount(),
            this.association.getTotalCategoryCount()
        );
        this.persistBoardProgress();
        if (isDrawUndo && this.drawCountLabel) {
            this.drawCountLabel.string = String(prevDrawCount);
        }

        // 3. Play smooth reverse animations with deterministic Z-order:
        //    - Flipping tableau cards stay BELOW returning moving cards
        //    - Moving/returning cards ALWAYS stay on TOP
        //    - Every tween is stopped & scale/angle normalized before starting (zero stuck flips!)
        let pendingAnims = 0;
        let finishedSync = false;
        const syncWhenDone = () => {
            if (finishedSync) return;
            finishedSync = true;
            this.isBusy = false;
            this.refreshAllVisuals();
        };

        const finishOne = () => {
            pendingAnims--;
            if (pendingAnims <= 0) {
                syncWhenDone();
            }
        };

        const flipAnims: Array<{ node: Node; comp: Card; prevPos: Vec3; targetPos: Vec3 }> = [];
        const moveAnims: Array<{ node: Node; comp: Card; prevPos: Vec3; targetPos: Vec3; targetSib: number }> = [];

        this.cardNodes.forEach((node, id) => {
            const comp = this.cardComps.get(id);
            if (!node.active || !comp) return;

            const prevPos = oldPositions.get(id);
            const prevFace = oldFaceUp.get(id);
            const targetPos = comp.homePos.clone();

            if (!prevPos) return;

            const dist = Math.hypot(prevPos.x - targetPos.x, prevPos.y - targetPos.y);
            const faceChanged = prevFace !== undefined && prevFace !== comp.data.faceUp;

            if (dist < 4 && !faceChanged) return;

            if (faceChanged && prevFace === true && comp.data.faceUp === false) {
                flipAnims.push({ node, comp, prevPos, targetPos });
            } else {
                moveAnims.push({ node, comp, prevPos, targetPos, targetSib: node.getSiblingIndex() });
            }
        });

        // Start underneath flip-back animations FIRST so they render behind returning cards
        for (const item of flipAnims) {
            const { node, comp, prevPos, targetPos } = item;
            pendingAnims++;
            this.animator.stopCardTweens(node);
            node.setScale(1, 1, 1);
            node.angle = 0;
            node.setPosition(prevPos);

            if (comp.zone === 'draw') {
                // Draw pile card returning from waste: keep next card-back stationary underneath
                const drawIds = this.drawPile.getDrawPile();
                if (drawIds.length >= 2) {
                    const underId = drawIds[drawIds.length - 2];
                    const underNode = this.cardNodes.get(underId);
                    const underComp = this.cardComps.get(underId);
                    if (underNode && underComp) {
                        this.animator.stopCardTweens(underNode);
                        underNode.active = true;
                        underNode.setScale(1, 1, 1);
                        underNode.angle = 0;
                        underComp.zone = 'draw';
                        underComp.data.faceUp = false;
                        underComp.refreshVisual(undefined, undefined, false);
                        underNode.setPosition(this.layout.drawPileX, this.layout.drawPileY, 0);
                        underNode.setSiblingIndex(0);
                    }
                }
                if (this.drawBaseBackNode) {
                    this.drawBaseBackNode.active = true;
                }
                node.setSiblingIndex(this.cardLayer.children.length - 1);
                comp.data.faceUp = true;
                comp.refreshVisual(undefined, undefined, false);
                this.animator.drawFlipToWaste(
                    node,
                    prevPos.x,
                    prevPos.y,
                    targetPos.x,
                    targetPos.y,
                    () => {
                        comp.data.faceUp = false;
                        comp.refreshVisual(undefined, undefined, false);
                    },
                    () => {
                        node.setScale(1, 1, 1);
                        node.angle = 0;
                        node.setPosition(targetPos);
                        finishOne();
                    }
                );
            } else {
                // Tableau card underneath flipping back face-down: keep its resting slot & lower z-order!
                node.setPosition(targetPos);
                comp.data.faceUp = true;
                comp.refreshVisual(undefined, undefined, false);
                this.animator.flipReveal(
                    node,
                    () => {
                        comp.data.faceUp = false;
                        comp.refreshVisual(undefined, undefined, false);
                    },
                    () => {
                        node.setScale(1, 1, 1);
                        node.angle = 0;
                        node.setPosition(targetPos);
                        finishOne();
                    }
                );
            }
        }

        // Start returning/moving cards LAST and raised strictly on top (never clipped by flipping card!)
        // Sort by targetSib ascending so waste fan (depth 2 -> 1 -> 0) and tableau stacks preserve exact Z-order!
        moveAnims.sort((a, b) => a.targetSib - b.targetSib);
        for (const item of moveAnims) {
            const { node, prevPos, targetPos } = item;
            pendingAnims++;
            this.animator.stopCardTweens(node);
            node.setScale(1, 1, 1);
            node.angle = 0;
            node.setPosition(prevPos);
            node.setSiblingIndex(this.cardLayer.children.length - 1);
            this.animator.returnTo(node, targetPos.x, targetPos.y, () => {
                node.setScale(1, 1, 1);
                node.angle = 0;
                node.setPosition(targetPos);
                finishOne();
            });
        }

        if (pendingAnims > 0) {
            this.isBusy = true;
            // Generous safety fallback only if a tween is interrupted externally
            this.scheduleOnce(() => syncWhenDone(), 0.75);
        } else {
            this.refreshAllVisuals();
        }
    }

    public triggerHint(): void {
        if (this.isBusy) return;
        this.clearHints();
        const hint = this.hintManager.findBestHint();
        if (!hint) {
            this.uiManager.showToast('No moves available');
            return;
        }
        this.uiManager.showToast(hint.reason, 2.2);

        if (hint.fromZone === 'draw' && this.drawPileNode) {
            this.tutorial.pulseNode(this.drawPileNode);
            this.tutorial.showTapHand(new Vec3(this.layout.drawPileX, this.layout.drawPileY - 30, 0));
            return;
        }

        for (const id of hint.stackIds) {
            const comp = this.cardComps.get(id);
            const node = this.cardNodes.get(id);
            if (comp) {
                comp.setHinted(true);
                this.hintedCardIds.push(id);
            }
            if (node) {
                this.tutorial.pulseNode(node);
            }
        }

        // Play the exact same ghost-card + cartoon glove drag nudge for the hinted move!
        const topId = hint.stackIds[hint.stackIds.length - 1];
        const topNode = this.cardNodes.get(topId);
        const topComp = this.cardComps.get(topId);
        if (!topNode || !topComp) return;

        const fromPos = new Vec3(topNode.position.x, topNode.position.y, 0);
        let toPos: Vec3 | null = null;
        if (hint.toZone === 'category') {
            const slotNode = this.categorySlotNodes[hint.toIndex];
            if (slotNode) {
                toPos = new Vec3(slotNode.position.x, slotNode.position.y, 0);
            }
        } else if (hint.toZone === 'tableau') {
            const targetCol = this.columns.getColumn(hint.toIndex);
            if (targetCol.length > 0) {
                const dstNode = this.cardNodes.get(targetCol[targetCol.length - 1]);
                if (dstNode) {
                    toPos = new Vec3(dstNode.position.x, dstNode.position.y - 30, 0);
                }
            } else {
                toPos = new Vec3(this.getColumnX(hint.toIndex), this.layout.tableauTopY, 0);
            }
        }

        if (toPos) {
            this.tutorial.showDragHand(
                fromPos,
                toPos,
                hint.stackIds.length,
                topComp.data,
                this.layout.cardWidth,
                this.layout.cardHeight
            );
        }
    }

    private clearHints(): void {
        for (const id of this.hintedCardIds) {
            this.cardComps.get(id)?.setHinted(false);
        }
        this.hintedCardIds = [];
        if (!this.ftueActive) {
            this.tutorial.hideHand();
        }
    }

    private getColumnX(colIndex: number): number {
        const totalW = this.layout.cardWidth * 4 + this.layout.columnGap * 3;
        return -totalW * 0.5 + this.layout.cardWidth * 0.5 + colIndex * (this.layout.cardWidth + this.layout.columnGap);
    }

    private buildStaticSlots(): void {
        this.categorySlotNodes = [];
        this.tableauSlotNodes = [];

        for (let i = 0; i < 4; i++) {
            const x = this.getColumnX(i);

            // Empty diamond category slot
            const catSlot = this.createSlotNode(`CategorySlot_${i}`, x, this.layout.categoryRowY, true);
            this.boardLayer.addChild(catSlot);
            this.categorySlotNodes.push(catSlot);

            // Empty tableau slot
            const tabSlot = this.createSlotNode(`TableauSlot_${i}`, x, this.layout.tableauTopY, false);
            this.boardLayer.addChild(tabSlot);
            this.tableauSlotNodes.push(tabSlot);
        }

        // 3D stacked card thickness under the Draw Pile (dynamically thins as cards are drawn!)
        const stackNode = new Node('DrawStackThickness');
        stackNode.layer = Layers.Enum.UI_2D;
        stackNode.setPosition(this.layout.drawPileX, this.layout.drawPileY, -1);
        stackNode.addComponent(UITransform).setContentSize(this.layout.cardWidth + 16, this.layout.cardHeight + 64);
        this.drawStackGfx = stackNode.addComponent(Graphics);
        this.boardLayer.addChild(stackNode);

        // Draw pile slot (upper right) — exact recessed "Restore Stock" slot matching reference!
        const dp = new Node('DrawPile');
        dp.layer = Layers.Enum.UI_2D;
        dp.setPosition(this.layout.drawPileX, this.layout.drawPileY, 0);
        dp.addComponent(UITransform).setContentSize(this.layout.cardWidth, this.layout.cardHeight);
        const g = dp.addComponent(Graphics);
        const dhw = this.layout.cardWidth * 0.5;
        const dhh = this.layout.cardHeight * 0.5;
        // Bright outer sky-blue rim
        g.fillColor = new Color(112, 186, 244, 255);
        g.roundRect(-dhw, -dhh, this.layout.cardWidth, this.layout.cardHeight, 30);
        g.fill();
        // Subtle darker inner recessed bevel along top/left
        g.fillColor = new Color(24, 82, 146, 255);
        g.roundRect(-dhw + 6, -dhh + 6, this.layout.cardWidth - 12, this.layout.cardHeight - 12, 26);
        g.fill();
        // Main medium-blue inner slot face
        g.fillColor = new Color(46, 114, 188, 255);
        g.roundRect(-dhw + 10, -dhh + 4, this.layout.cardWidth - 20, this.layout.cardHeight - 14, 24);
        g.fill();

        // Restore Stock container (shown strictly when drawIds.length === 0)
        const restoreGroup = new Node('RecycleIcon');
        restoreGroup.layer = Layers.Enum.UI_2D;
        restoreGroup.addComponent(UITransform).setContentSize(this.layout.cardWidth, this.layout.cardHeight);
        dp.addChild(restoreGroup);

        // Smooth counter-rotating sky-blue cycle arrows sprite
        const arrowSpriteNode = new Node('RestoreArrows');
        arrowSpriteNode.layer = Layers.Enum.UI_2D;
        arrowSpriteNode.setPosition(0, this.layout.cardHeight * 0.14, 1);
        arrowSpriteNode.addComponent(UITransform).setContentSize(
            Math.round(this.layout.cardWidth * 0.62),
            Math.round(this.layout.cardWidth * 0.62)
        );
        const arrowSp = arrowSpriteNode.addComponent(Sprite);
        arrowSp.sizeMode = Sprite.SizeMode.CUSTOM;
        restoreGroup.addChild(arrowSpriteNode);

        const arrowPath = 'ui/hud/restore_stock_arrows/spriteFrame';
        const cachedArrows = resources.get(arrowPath, SpriteFrame);
        if (cachedArrows) {
            arrowSp.spriteFrame = cachedArrows;
        } else {
            resources.load(arrowPath, SpriteFrame, (err, sf) => {
                if (!err && sf && arrowSp.isValid) {
                    arrowSp.spriteFrame = sf;
                }
            });
        }

        // Crisp sky-blue "Restore\nStock" label beneath the arrows
        const restoreLblNode = new Node('RestoreStockLabel');
        restoreLblNode.layer = Layers.Enum.UI_2D;
        restoreLblNode.setPosition(0, -this.layout.cardHeight * 0.25, 1);
        restoreLblNode.addComponent(UITransform).setContentSize(this.layout.cardWidth - 28, 128);
        const restoreLbl = restoreLblNode.addComponent(Label);
        restoreLbl.string = 'Restore\nStock';
        restoreLbl.fontSize = 48;
        restoreLbl.lineHeight = 56;
        restoreLbl.isBold = true;
        restoreLbl.color = new Color(156, 224, 255, 255);
        restoreLbl.enableOutline = true;
        restoreLbl.outlineColor = new Color(20, 68, 126, 180);
        restoreLbl.outlineWidth = 2;
        restoreLbl.horizontalAlign = Label.HorizontalAlign.CENTER;
        restoreLbl.verticalAlign = Label.VerticalAlign.CENTER;
        restoreGroup.addChild(restoreLblNode);

        this.drawRecycleIcon = restoreGroup;

        // Stationary solid coral-orange card back filler shown whenever drawIds.length > 0
        // so the blue empty slot & recycle (↻) icon can NEVER flash during deals or Undos!
        const filler = new Node('DrawStationaryBack');
        filler.layer = Layers.Enum.UI_2D;
        filler.setPosition(this.layout.drawPileX, this.layout.drawPileY, 0);
        const fComp = filler.addComponent(Card);
        fComp.init({
            id: '__draw_filler__',
            type: 'word',
            categoryId: '',
            categoryName: '',
            word: '',
            faceUp: false,
            totalInCategory: 0,
        }, this.layout.cardWidth, this.layout.cardHeight);
        filler.on(Node.EventType.TOUCH_END, () => this.onDrawPileTapped());
        this.boardLayer.addChild(filler);
        this.drawBaseBackNode = filler;

        // Exact flush white corner count tab tucked seamlessly into bottom-left border of Draw Pile (Screenshot 2!)
        const badgeW = 86;
        const badgeH = 78;
        const badgeNode = new Node('DrawCountBadge');
        badgeNode.layer = Layers.Enum.UI_2D;
        badgeNode.setPosition(
            this.layout.drawPileX - this.layout.cardWidth * 0.5 + badgeW * 0.5,
            this.layout.drawPileY - this.layout.cardHeight * 0.5 + badgeH * 0.5,
            15
        );
        badgeNode.addComponent(UITransform).setContentSize(badgeW, badgeH);
        // Pure Sprite tab with atomic UIOpacity reveal so "18" NEVER flashes without its white tab!
        const badgeOp = badgeNode.addComponent(UIOpacity);
        badgeOp.opacity = 0;
        const badgeSp = badgeNode.addComponent(Sprite);
        badgeSp.sizeMode = Sprite.SizeMode.CUSTOM;
        const tabPath = 'ui/hud/draw_count_tab/spriteFrame';
        const cachedTab = resources.get(tabPath, SpriteFrame);
        if (cachedTab) {
            badgeSp.spriteFrame = cachedTab;
            badgeOp.opacity = 255;
        } else {
            resources.load(tabPath, SpriteFrame, (err, sf) => {
                if (!err && sf && badgeSp.isValid) {
                    badgeSp.spriteFrame = sf;
                    if (badgeOp.isValid) badgeOp.opacity = 255;
                }
            });
        }

        const cntLblNode = new Node('CountLabel');
        cntLblNode.layer = Layers.Enum.UI_2D;
        cntLblNode.setPosition(2, -1, 0);
        cntLblNode.addComponent(UITransform).setContentSize(badgeW - 8, badgeH - 8);
        this.drawCountLabel = cntLblNode.addComponent(Label);
        this.drawCountLabel.fontSize = 42;
        this.drawCountLabel.isBold = true;
        this.drawCountLabel.color = new Color(118, 68, 30, 255);
        this.drawCountLabel.horizontalAlign = Label.HorizontalAlign.CENTER;
        this.drawCountLabel.verticalAlign = Label.VerticalAlign.CENTER;
        badgeNode.addChild(cntLblNode);
        badgeNode.on(Node.EventType.TOUCH_END, () => this.onDrawPileTapped());
        // Add badge to cardLayer so at rest it sits on top of the Draw Pile,
        // AND any lifted/dragged card naturally renders ABOVE the badge (no "48" overlap!).
        this.cardLayer.addChild(badgeNode);
        this.drawCountBadgeNode = badgeNode;

        dp.on(Node.EventType.TOUCH_END, () => this.onDrawPileTapped());
        this.boardLayer.addChild(dp);
        this.drawPileNode = dp;
    }

    private createSlotNode(name: string, x: number, y: number, withDiamond: boolean): Node {
        const n = new Node(name);
        n.layer = Layers.Enum.UI_2D;
        n.setPosition(x, y, 0);
        const w = this.layout.cardWidth;
        const h = this.layout.cardHeight;
        n.addComponent(UITransform).setContentSize(w, h);
        const g = n.addComponent(Graphics);
        g.fillColor = new Color(41, 114, 187, 255); // #2972BB rich royal blue
        g.strokeColor = new Color(106, 176, 232, 230); // #6AB0E8 soft sky rim
        g.lineWidth = 4;
        g.roundRect(-w / 2, -h / 2, w, h, 28);
        g.fill();
        g.stroke();

        if (withDiamond) {
            // Exact concave 4-point sky-blue sparkle diamond matching Screenshot 2
            const ds = 78;
            const ctrl = 23;
            g.fillColor = new Color(87, 191, 252, 255); // #57BFFC
            g.moveTo(0, ds);
            g.quadraticCurveTo(ctrl, ctrl, ds * 0.88, 0);
            g.quadraticCurveTo(ctrl, -ctrl, 0, -ds);
            g.quadraticCurveTo(-ctrl, -ctrl, -ds * 0.88, 0);
            g.quadraticCurveTo(-ctrl, ctrl, 0, ds);
            g.close();
            g.fill();
        }
        return n;
    }

    private getMovableStackForCard(card: Card): string[] | null {
        if (this.isBusy || !card.data.faceUp) {
            return null;
        }
        if (card.zone === 'tableau') {
            const col = this.columns.getColumn(card.zoneIndex);
            const grabIdx = col.indexOf(card.data.id);
            if (grabIdx < 0) {
                return null;
            }

            // If grabbing a face-up word card that belongs to a consecutive same-category
            // face-up stack (e.g. Pig stacked on Sheep), lift the ENTIRE matching stack together!
            if (card.data.type === 'word') {
                let startIdx = grabIdx;
                while (startIdx > 0) {
                    const prevData = this.deck.getCard(col[startIdx - 1]);
                    if (
                        prevData &&
                        prevData.faceUp &&
                        prevData.type === 'word' &&
                        prevData.categoryId === card.data.categoryId
                    ) {
                        startIdx--;
                    } else {
                        break;
                    }
                }
                const fullStack = col.slice(startIdx);
                const datas = fullStack.map((id) => this.deck.getCard(id)).filter((d): d is CardData => !!d);
                if (this.association.isMovableStack(datas)) {
                    return fullStack;
                }
            }

            const stack = this.columns.getStackFromCard(card.zoneIndex, card.data.id);
            const datas = stack.map((id) => this.deck.getCard(id)).filter((d): d is CardData => !!d);
            return this.association.isMovableStack(datas) ? stack : null;
        }
        if (card.zone === 'waste' && this.drawPile.getTopWasteCardId() === card.data.id) {
            return [card.data.id];
        }
        return null;
    }

    private onDrawPileTapped(): void {
        if (this.isBusy) return;
        this.clearHints();

        if (this.ftueActive) {
            const step = this.getCurrentFTUEStep();
            if (step && step.mode !== 'tap_draw') {
                SoundManager.playCardShake();
                return;
            }
            this.tutorial.hideHand();
        } else {
            this.tutorial.hide();
        }

        // Capture old waste card positions BEFORE mutating/refreshing so they glide smoothly instead of snapping!
        const prevWastePositions = new Map<string, Vec3>();
        for (const oldId of this.drawPile.getWastePile()) {
            const oldNode = this.cardNodes.get(oldId);
            if (oldNode && oldNode.active) {
                prevWastePositions.set(oldId, oldNode.position.clone());
            }
        }

        const prevDrawCount = this.drawPile.getDrawCount();
        const before = this.captureSnapshot();
        const res = this.drawPile.drawTop();
        if (res.action === 'empty') {
            this.uiManager.showToast('No cards left in draw pile');
            return;
        }
        this.undoManager.pushSnapshot(before);
        this.moves = Math.max(0, this.moves - 1);

        if (res.action === 'draw' && res.cardId) {
            SoundManager.playCardDraw();
            const card = this.deck.getCard(res.cardId);
            if (!card) return;

            // Keep drawn card face-down until midpoint so flip reveals face seamlessly with zero blink
            card.faceUp = false;
            const wasteIds = this.drawPile.getWastePile();
            const stripStep = 76;
            const rightMostX = this.layout.drawPileX - 356;
            const visibleCount = Math.min(3, wasteIds.length);
            const newestTargetX = rightMostX - (visibleCount - 1) * stripStep;

            this.refreshAllVisuals();

            // Hold old stock count until the deal animation completes,
            // EXCEPT when drawing the very last card (prevDrawCount === 1):
            // hide both the "1" badge and Restore Stock during flight, then reveal Restore Stock on land!
            if (this.drawCountLabel) {
                this.drawCountLabel.string = String(prevDrawCount);
            }
            if (this.drawCountBadgeNode) {
                this.drawCountBadgeNode.active = prevDrawCount > 1;
            }
            if (this.drawRecycleIcon) {
                this.drawRecycleIcon.active = false;
            }
            this.updateDrawStackThickness(prevDrawCount);

            // Smoothly glide previous waste cards from their OLD position to their new right-strip position
            for (let i = Math.max(0, wasteIds.length - visibleCount); i < wasteIds.length - 1; i++) {
                const prevId = wasteIds[i];
                const prevNode = this.cardNodes.get(prevId);
                if (!prevNode) continue;
                const depth = wasteIds.length - 1 - i; // 1 or 2
                const targetX = newestTargetX + depth * stripStep;
                const oldPos = prevWastePositions.get(prevId);
                if (oldPos) {
                    prevNode.setPosition(oldPos);
                }
                this.animator.slideWasteCard(prevNode, targetX, this.layout.wastePileY);
            }

            // Simultaneous move + flip from stationary stock pile into draw position.
            // Stock count updates & drag-and-drop unlocks strictly AFTER settle completes!
            const drawnNode = this.cardNodes.get(res.cardId);
            const drawnComp = this.cardComps.get(res.cardId);
            if (drawnNode && drawnComp) {
                this.isBusy = true;
                drawnNode.active = true;
                drawnComp.data.faceUp = false;
                drawnComp.refreshVisual(undefined, undefined, false);
                drawnNode.setSiblingIndex(this.cardLayer.children.length - 1);

                this.animator.drawFlipToWaste(
                    drawnNode,
                    this.layout.drawPileX,
                    this.layout.drawPileY,
                    newestTargetX,
                    this.layout.wastePileY,
                    () => {
                        card.faceUp = true;
                        drawnComp.refreshVisual(undefined, undefined, false);
                    },
                    () => {
                        const newCount = this.drawPile.getDrawCount();
                        if (this.drawCountLabel) {
                            this.drawCountLabel.string = String(newCount);
                        }
                        if (this.drawCountBadgeNode) {
                            this.drawCountBadgeNode.active = newCount > 0;
                        }
                        if (this.drawRecycleIcon) {
                            this.drawRecycleIcon.active = newCount === 0;
                        }
                        this.updateDrawStackThickness(newCount);
                        drawnNode.setScale(1, 1, 1);
                        drawnNode.angle = 0;
                        drawnNode.setPosition(newestTargetX, this.layout.wastePileY, 0);
                        drawnComp.homePos.set(newestTargetX, this.layout.wastePileY, 0);
                        this.isBusy = false;

                        if (this.ftueActive) {
                            const cur = this.getCurrentFTUEStep();
                            if (cur && (cur.mode === 'tap_draw' || cur.mode === 'wait_reveal')) {
                                // Skip directly past wait_reveal (Step 7) to Step 8 (Sky -> Slot 2)
                                this.ftueStepIndex = 7;
                                this.persistBoardProgress();
                                this.showCurrentFTUEStep();
                            }
                        }
                        this.checkOutOfMoves();
                    }
                );
            }
            this.updateHUD();
            return;
        } else if (res.action === 'recycle') {
            SoundManager.playUndo();
            for (const id of this.drawPile.getDrawPile()) {
                const c = this.deck.getCard(id);
                if (c) c.faceUp = false;
            }
        }

        this.refreshAllVisuals();
        this.updateHUD();
        this.checkOutOfMoves();
    }

    private handleCardTap(_card: Card, stackIds: string[]): void {
        if (this.isBusy) return;
        this.clearHints();
        // Cards move strictly via Drag & Drop (no auto-placement on tap/click).
        // Highlight & shake the ENTIRE stack together around canonical homePos, then re-sync z-order.
        SoundManager.playInvalid();
        let remaining = stackIds.length;
        for (const id of stackIds) {
            const comp = this.cardComps.get(id);
            const node = this.cardNodes.get(id);
            if (!comp || !node) {
                remaining--;
                continue;
            }
            comp.setSelected(true);
            this.animator.invalid(node, comp.homePos.x, comp.homePos.y, () => {
                comp.setSelected(false);
                remaining--;
                if (remaining <= 0) {
                    this.refreshAllVisuals();
                }
            });
        }
    }

    /**
     * Highlights the dragged card(s) with the bright cyan-blue border (#38D4FF) whenever
     * they overlap halfway or more over a valid category slot or tableau target.
     */
    private handleStackDragging(card: Card, stackIds: string[], worldPos: Vec3): void {
        // Stop FTUE / Hint hand nudge & ghost stack immediately as soon as player starts dragging
        if (this.ftueActive || this.hintedCardIds.length > 0) {
            this.tutorial.hideHand();
        }
        // Smoothly shift underneath waste card(s) into the main centered slot while top waste card is dragged!
        if (card.zone === 'waste' && !this.wasteDragShifted) {
            this.shiftWasteCardsForDrag(true);
        }
        const ut = this.cardLayer.getComponent(UITransform);
        const localPos = ut ? ut.convertToNodeSpaceAR(worldPos) : worldPos;
        let isOverValidTarget = false;

        // Check category slots
        for (let i = 0; i < this.categorySlotNodes.length; i++) {
            const slotPos = this.categorySlotNodes[i].position;
            if (Math.hypot(localPos.x - slotPos.x, localPos.y - slotPos.y) < this.layout.cardWidth * 0.65) {
                if (this.validator.canPlaceOnCategorySlot(stackIds, i).valid) {
                    isOverValidTarget = true;
                    break;
                }
            }
        }

        // Check tableau columns
        if (!isOverValidTarget) {
            const srcCol = card.zone === 'tableau' ? card.zoneIndex : undefined;
            for (let c = 0; c < this.tableauSlotNodes.length; c++) {
                const colX = this.getColumnX(c);
                if (Math.abs(localPos.x - colX) < this.layout.cardWidth * 0.6 && localPos.y < this.layout.categoryRowY - 140) {
                    if (this.validator.canPlaceOnTableauColumn(stackIds, c, srcCol).valid) {
                        isOverValidTarget = true;
                        break;
                    }
                }
            }
        }

        for (const id of stackIds) {
            const comp = this.cardComps.get(id);
            if (comp && comp.isSelected !== isOverValidTarget) {
                comp.setSelected(isOverValidTarget);
            }
        }
    }

    private handleStackDrop(card: Card, stackIds: string[], worldPos: Vec3): boolean {
        this.clearHints();
        const ut = this.cardLayer.getComponent(UITransform);
        const localPos = ut ? ut.convertToNodeSpaceAR(worldPos) : worldPos;
        const ftueStep = this.ftueActive ? this.getCurrentFTUEStep() : null;

        // Hide hand temporarily while player drops; re-show if drop is invalid
        if (this.ftueActive) {
            this.tutorial.hideHand();
        }

        // Check category slots first
        for (let i = 0; i < this.categorySlotNodes.length; i++) {
            const slotPos = this.categorySlotNodes[i].position;
            if (Math.hypot(localPos.x - slotPos.x, localPos.y - slotPos.y) < this.layout.cardWidth * 0.65) {
                if (ftueStep) {
                    const matchesSource =
                        !!ftueStep.sourceCardId &&
                        (ftueStep.sourceCardId === card.data.id || stackIds.indexOf(ftueStep.sourceCardId) !== -1);
                    if (
                        ftueStep.mode !== 'drag_to_slot' ||
                        !matchesSource ||
                        ftueStep.targetSlotIndex !== i
                    ) {
                        this.scheduleOnce(() => this.showCurrentFTUEStep(), 0.25);
                        return false;
                    }
                }
                const res = this.validator.canPlaceOnCategorySlot(stackIds, i);
                if (res.valid) {
                    this.wasteDragShifted = false;
                    this.executeMoveToCategory(card, stackIds, i);
                    return true;
                }
                this.uiManager.showToast(res.reason ?? 'Invalid move');
                if (card.zone === 'waste' && this.wasteDragShifted) this.shiftWasteCardsForDrag(false);
                if (ftueStep) this.scheduleOnce(() => this.showCurrentFTUEStep(), 0.25);
                return false;
            }
        }

        // Check tableau columns
        const srcCol = card.zone === 'tableau' ? card.zoneIndex : undefined;
        for (let c = 0; c < this.tableauSlotNodes.length; c++) {
            const colX = this.getColumnX(c);
            if (Math.abs(localPos.x - colX) < this.layout.cardWidth * 0.6 && localPos.y < this.layout.categoryRowY - 140) {
                if (ftueStep) {
                    const colArr = this.columns.getColumn(c);
                    const topId = colArr.length > 0 ? colArr[colArr.length - 1] : null;
                    const matchesSource =
                        !!ftueStep.sourceCardId &&
                        (ftueStep.sourceCardId === card.data.id || stackIds.indexOf(ftueStep.sourceCardId) !== -1);
                    const validCardStep =
                        ftueStep.mode === 'drag_to_card' &&
                        matchesSource &&
                        ftueStep.targetCardId === topId;
                    const validEmptyStep =
                        ftueStep.mode === 'drag_to_empty_col' &&
                        matchesSource &&
                        colArr.length === 0;
                    if (!validCardStep && !validEmptyStep) {
                        this.scheduleOnce(() => this.showCurrentFTUEStep(), 0.25);
                        return false;
                    }
                }
                const res = this.validator.canPlaceOnTableauColumn(stackIds, c, srcCol);
                if (res.valid) {
                    this.wasteDragShifted = false;
                    this.executeMoveToTableau(card, stackIds, c);
                    return true;
                }
                if (c !== srcCol) {
                    this.uiManager.showToast(res.reason ?? 'Cannot stack here');
                }
                if (card.zone === 'waste' && this.wasteDragShifted) this.shiftWasteCardsForDrag(false);
                if (ftueStep) this.scheduleOnce(() => this.showCurrentFTUEStep(), 0.25);
                return false;
            }
        }

        if (card.zone === 'waste' && this.wasteDragShifted) this.shiftWasteCardsForDrag(false);
        if (ftueStep) this.scheduleOnce(() => this.showCurrentFTUEStep(), 0.35);
        return false;
    }

    /**
     * Smoothly shifts the underneath waste card(s) into the main centered slot while dragging
     * the top waste card — and slides them cleanly back to their side-peek strip if dropped back!
     */
    private shiftWasteCardsForDrag(draggingTop: boolean): void {
        const wasteIds = this.drawPile.getWastePile();
        if (wasteIds.length < 2) {
            this.wasteDragShifted = false;
            return;
        }
        this.wasteDragShifted = draggingTop;

        const stripStep = 76;
        const rightMostX = this.layout.drawPileX - 356;
        const draggedId = wasteIds[wasteIds.length - 1];
        const draggedNode = this.cardNodes.get(draggedId);

        if (draggingTop) {
            // Remaining waste cards underneath (exclude the top card being dragged)
            const remaining = wasteIds.slice(0, wasteIds.length - 1);
            const visibleCount = Math.min(3, remaining.length);
            const startIdx = remaining.length - visibleCount;
            const newTopX = rightMostX - (visibleCount - 1) * stripStep;

            // Hide any older waste cards beyond the 3 visible so 4+ cards NEVER overlap or poke out!
            for (let i = 0; i < startIdx; i++) {
                const oldNode = this.cardNodes.get(remaining[i]);
                if (oldNode) {
                    Tween.stopAllByTarget(oldNode);
                    oldNode.active = false;
                }
            }

            // Lay out strictly back-to-front (depth 2 -> depth 1 -> depth 0)
            let sib = 0;
            for (let i = startIdx; i < remaining.length; i++) {
                const wId = remaining[i];
                const node = this.cardNodes.get(wId);
                const comp = this.cardComps.get(wId);
                if (!node || !comp) continue;

                const depth = remaining.length - 1 - i; // 0 = newly exposed front, 1 = mid, 2 = back
                const targetX = newTopX + depth * stripStep;
                const wasHidden = !node.active;
                node.active = true;
                comp.data.faceUp = true;
                comp.refreshVisual(undefined, undefined, depth > 0);
                // Place newly uncovered card at its target slot immediately before sliding/resting
                if (wasHidden) {
                    node.setPosition(targetX, this.layout.wastePileY, 0);
                }
                node.setSiblingIndex(sib++);
                this.animator.slideWasteCard(node, targetX, this.layout.wastePileY);
            }
        } else {
            // Cancelled/invalid drop: hide cards older than top 3 and restore exact back-to-front peek!
            const visibleCount = Math.min(3, wasteIds.length);
            const startIdx = wasteIds.length - visibleCount;
            const topX = rightMostX - (visibleCount - 1) * stripStep;

            for (let i = 0; i < startIdx; i++) {
                const oldNode = this.cardNodes.get(wasteIds[i]);
                if (oldNode) {
                    Tween.stopAllByTarget(oldNode);
                    oldNode.active = false;
                }
            }

            let sib = 0;
            for (let i = startIdx; i < wasteIds.length - 1; i++) {
                const wId = wasteIds[i];
                const node = this.cardNodes.get(wId);
                const comp = this.cardComps.get(wId);
                if (!node || !comp) continue;

                const depth = wasteIds.length - 1 - i; // 1 = mid side-peek, 2 = back side-peek
                node.active = true;
                comp.data.faceUp = true;
                comp.refreshVisual(undefined, undefined, true);
                node.setSiblingIndex(sib++);
                const targetX = topX + depth * stripStep;
                this.animator.slideWasteCard(node, targetX, this.layout.wastePileY);
            }
        }

        // Keep the dragged waste card strictly ABOVE every underneath waste card!
        if (draggedNode && draggedNode.isValid) {
            draggedNode.setSiblingIndex(this.cardLayer.children.length - 1);
        }
    }

    private executeMoveToCategory(card: Card, stackIds: string[], slotIndex: number): void {
        this.undoManager.pushSnapshot(this.captureSnapshot());
        this.moves = Math.max(0, this.moves - 1);
        if (this.ftueActive) {
            this.tutorial.hideHand();
        } else {
            this.tutorial.hide();
        }

        let revealedCard: CardData | null = null;
        if (card.zone === 'tableau') {
            this.columns.removeStack(card.zoneIndex, stackIds);
            revealedCard = this.columns.revealTopIfNeeded(card.zoneIndex, (id) => this.deck.getCard(id));
        } else if (card.zone === 'waste') {
            this.drawPile.removeTopWaste(card.data.id);
        }

        let completedSlot = false;
        const slotNode = this.categorySlotNodes[slotIndex];
        const cardNode = card.node;

        const commit = () => {
            if (card.data.type === 'category') {
                const req = this.association.getRequiredCount(card.data.categoryId);
                this.categories.activateCategory(slotIndex, card.data.categoryId, card.data.categoryName, req);
                SoundManager.playCategoryMatch(0.25);
            } else {
                for (const id of stackIds) {
                    if (this.categories.addWordToSlot(slotIndex, id)) {
                        completedSlot = true;
                    }
                }
                const slotState = this.categories.getSlot(slotIndex);
                const ratio = slotState && slotState.targetCount > 0
                    ? slotState.collectedCardIds.length / slotState.targetCount
                    : 0.5;
                if (completedSlot) {
                    SoundManager.playCategoryComplete();
                } else {
                    SoundManager.playCategoryMatch(ratio);
                }
            }

            // Refresh layout FIRST so flipReveal tween is never cancelled by refreshAllVisuals()!
            this.refreshAllVisuals();
            if (revealedCard) {
                const revNode = this.cardNodes.get(revealedCard.id);
                const revComp = this.cardComps.get(revealedCard.id);
                if (revNode && revComp) {
                    const cardToFlip = revealedCard;
                    cardToFlip.faceUp = false;
                    revComp.refreshVisual();
                    this.animator.flipReveal(revNode, () => {
                        cardToFlip.faceUp = true;
                        revComp.refreshVisual();
                        SoundManager.playCardFlip();
                        this.persistBoardProgress();
                    });
                }
            }
            this.updateHUD();
            if (slotNode) {
                this.animator.categoryPulse(slotNode);
                // Shimmering gold sparkle burst around left & right edges (matches cardgoldanimation.mp4!)
                this.animator.sparkleBurst(
                    this.overlayLayer,
                    slotNode.position.x,
                    slotNode.position.y,
                    this.layout.cardWidth,
                    this.layout.cardHeight
                );
            }
            const activeCatId = this.categories.getSlot(slotIndex)?.categoryId;
            if (activeCatId) {
                const catNode = this.cardNodes.get(`lv${this.currentLevelNumber}_cat_${activeCatId}`);
                if (catNode) this.animator.categoryPulse(catNode);
            }

            if (completedSlot) {
                this.handleCategoryCompleted(slotIndex);
            } else {
                if (slotNode) {
                    this.feedbackAnimator?.playCardPlacement(slotNode.position);
                }
                this.checkOutOfMoves();
            }

            if (this.ftueActive) {
                this.advanceFTUEStep();
            }
        };

        const movingNodes = stackIds
            .map((id) => this.cardNodes.get(id))
            .filter((n): n is Node => !!n && n.isValid);

        if (slotNode && movingNodes.length > 0) {
            this.isBusy = true;
            const targetX = slotNode.position.x;
            const targetY = slotNode.position.y;
            let remaining = movingNodes.length;

            // Animate EVERY card in the stack together into the category slot (no leftover hanging cards!)
            movingNodes.forEach((n, idx) => {
                n.setSiblingIndex(this.cardLayer.children.length - 1);
                this.animator.place(n, targetX, targetY, () => {
                    // Hide trailing cards immediately on arrival; commit() reveals the updated category card
                    if (idx < movingNodes.length - 1) {
                        n.active = false;
                    }
                    remaining--;
                    if (remaining <= 0) {
                        this.isBusy = false;
                        commit();
                    }
                });
            });
        } else {
            commit();
        }
    }

    private executeMoveToTableau(card: Card, stackIds: string[], targetCol: number): void {
        this.undoManager.pushSnapshot(this.captureSnapshot());
        this.moves = Math.max(0, this.moves - 1);
        if (this.ftueActive) {
            this.tutorial.hideHand();
        } else {
            this.tutorial.hide();
        }

        let revealedCard: CardData | null = null;
        if (card.zone === 'tableau') {
            this.columns.removeStack(card.zoneIndex, stackIds);
            revealedCard = this.columns.revealTopIfNeeded(card.zoneIndex, (id) => this.deck.getCard(id));
        } else if (card.zone === 'waste') {
            this.drawPile.removeTopWaste(card.data.id);
        }

        this.columns.pushStack(targetCol, stackIds);
        SoundManager.playCardPlace();
        // Refresh FIRST so the flipReveal tween is never cancelled!
        this.refreshAllVisuals();
        if (revealedCard) {
            const revNode = this.cardNodes.get(revealedCard.id);
            const revComp = this.cardComps.get(revealedCard.id);
            if (revNode && revComp) {
                const cardToFlip = revealedCard;
                cardToFlip.faceUp = false;
                revComp.refreshVisual();
                this.animator.flipReveal(revNode, () => {
                    cardToFlip.faceUp = true;
                    revComp.refreshVisual();
                    SoundManager.playCardFlip();
                    this.persistBoardProgress();
                });
            }
        }
        this.updateHUD();

        // Subtle snap pulse on placed cards + crisp 3D placement emoji pop
        for (const id of stackIds) {
            const n = this.cardNodes.get(id);
            if (n) this.animator.categoryPulse(n);
        }
        const topPlacedNode = this.cardNodes.get(stackIds[stackIds.length - 1]);
        if (topPlacedNode) {
            this.feedbackAnimator?.playCardPlacement(topPlacedNode.position);
        }

        if (this.ftueActive) {
            this.advanceFTUEStep();
        }
        this.checkOutOfMoves();
    }

    private handleCategoryCompleted(slotIndex: number): void {
        const slot = this.categories.getSlot(slotIndex);
        if (!slot) return;
        const slotNode = this.categorySlotNodes[slotIndex];
        if (slot.categoryId && slotNode) {
            this.feedbackAnimator?.playCategoryComplete(slot.categoryId, slotNode.position);
        }

        tween(slotNode)
            .to(0.14, { scale: new Vec3(1.12, 1.12, 1) })
            .to(0.16, { scale: new Vec3(1, 1, 1) })
            .start();

        const totalCats = this.association.getTotalCategoryCount();
        const doneCats = this.categories.getCompletedCount();
        const catCardId = `lv${this.currentLevelNumber}_cat_${slot.categoryId}`;
        const catCardNode = this.cardNodes.get(catCardId);

        const afterDisappear = () => {
            this.categories.clearSlot(slotIndex);
            this.refreshAllVisuals();
            this.updateHUD();

            if (doneCats >= totalCats) {
                this.isBusy = true;
                this.tutorial.hide();
                this.scheduleOnce(() => {
                    this.onLevelWon?.(this.currentLevelNumber);
                }, 0.25);
            } else {
                this.isBusy = false;
                this.checkOutOfMoves();
            }
        };

        this.isBusy = true;
        if (catCardNode && catCardNode.active) {
            catCardNode.setSiblingIndex(this.cardLayer.children.length - 1);
            this.animator.goldCompleteAndDisappear(
                catCardNode,
                this.layout.cardWidth,
                this.layout.cardHeight,
                afterDisappear
            );
        } else {
            this.scheduleOnce(afterDisappear, 0.45);
        }
    }

    /**
     * Debug button helper: instantly completes the current level and smoothly transitions to the Outro screen.
     */
    public debugFinishLevel(): void {
        if (this.isBusy) return;
        this.isBusy = true;
        this.clearHints();
        this.tutorial.hide();
        SoundManager.playCategoryComplete();

        const activeSlots = this.categories.getSlots();
        let animatedAny = false;
        for (let i = 0; i < activeSlots.length; i++) {
            const s = activeSlots[i];
            if (!s.categoryId) continue;
            const node = this.cardNodes.get(`lv${this.currentLevelNumber}_cat_${s.categoryId}`);
            if (node && node.active) {
                animatedAny = true;
                this.animator.goldCompleteAndDisappear(node, this.layout.cardWidth, this.layout.cardHeight);
            }
        }

        this.scheduleOnce(() => {
            this.onLevelWon?.(this.currentLevelNumber);
        }, animatedAny ? 0.65 : 0.25);
    }

    private shakeCard(node: Node): void {
        SoundManager.playInvalid();
        const card = node.getComponent(Card);
        // Always shake around canonical homePos so spam-tapping can NEVER drift the card sideways!
        const originX = card ? card.homePos.x : node.position.x;
        const originY = card ? card.homePos.y : node.position.y;
        this.animator.invalid(node, originX, originY);
    }

    private refreshAllVisuals(): void {
        // Hide all cards first and guarantee clean scale/rotation (no card ever stuck squashed/rotated mid-flip!)
        this.cardNodes.forEach((n) => {
            this.animator.stopCardTweens(n);
            n.setScale(1, 1, 1);
            n.angle = 0;
            n.active = false;
        });

        let sib = 0;

        // 1. Category slots
        const slots = this.categories.getSlots();
        for (let i = 0; i < slots.length; i++) {
            const slot = slots[i];
            if (!slot.categoryId) continue;
            const catCardId = `lv${this.currentLevelNumber}_cat_${slot.categoryId}`;
            const node = this.cardNodes.get(catCardId);
            const comp = this.cardComps.get(catCardId);
            if (!node || !comp) continue;

            node.active = true;
            comp.zone = 'category';
            comp.zoneIndex = i;
            comp.data.faceUp = true;

            const latestWordId = slot.collectedCardIds[slot.collectedCardIds.length - 1];
            const latestWordData = latestWordId ? this.deck.getCard(latestWordId) : null;
            const origWord = comp.data.word;
            if (latestWordData) {
                comp.data.word = latestWordData.word;
            }
            comp.refreshVisual(this.categories.getProgressText(i), slot.categoryName);
            comp.data.word = origWord;

            node.setPosition(this.categorySlotNodes[i].position.x, this.categorySlotNodes[i].position.y, 0);
            comp.homePos.set(node.position);
            node.setSiblingIndex(sib++);
        }

        // 2. Tableau columns
        for (let c = 0; c < 4; c++) {
            const col = this.columns.getColumn(c);
            const x = this.getColumnX(c);
            let y = this.layout.tableauTopY;

            for (let i = 0; i < col.length; i++) {
                const id = col[i];
                const node = this.cardNodes.get(id);
                const comp = this.cardComps.get(id);
                if (!node || !comp) continue;

                node.active = true;
                comp.zone = 'tableau';
                comp.zoneIndex = c;
                comp.refreshVisual();
                node.setPosition(x, y, 0);
                comp.homePos.set(node.position);
                node.setSiblingIndex(sib++);

                y -= comp.data.faceUp ? this.layout.tableauOverlapUp : this.layout.tableauOverlapDown;
            }
        }

        // 3. Draw pile: proportional 3D white/tan stacked edges underneath (rich deck feel for 27, 10, etc.)
        const drawIds = this.drawPile.getDrawPile();
        if (this.drawCountLabel) {
            this.drawCountLabel.string = String(drawIds.length);
        }
        if (this.drawRecycleIcon) {
            this.drawRecycleIcon.active = drawIds.length === 0;
        }
        if (this.drawBaseBackNode) {
            this.drawBaseBackNode.active = drawIds.length > 0;
        }
        this.updateDrawStackThickness(drawIds.length);
        if (drawIds.length > 0) {
            const topDrawId = drawIds[drawIds.length - 1];
            const node = this.cardNodes.get(topDrawId);
            const comp = this.cardComps.get(topDrawId);
            if (node && comp) {
                node.active = true;
                comp.zone = 'draw';
                comp.zoneIndex = 0;
                comp.data.faceUp = false;
                comp.refreshVisual();
                node.setPosition(this.layout.drawPileX, this.layout.drawPileY, 0);
                comp.homePos.set(node.position);
                node.setSiblingIndex(sib++);
            }
        }
        if (this.drawCountBadgeNode) {
            this.drawCountBadgeNode.active = drawIds.length > 0;
            this.drawCountBadgeNode.setSiblingIndex(sib++);
        }

        // 4. Waste pile fan: MAX 3 cards visible!
        //    Slides cleanly beside the Draw Pile: 1 card sits right next to Draw Pile,
        //    2–3 cards fan leftward with slim 76px vertical strips on the right (exact match to multiple card flipping.mp4).
        const wasteIds = this.drawPile.getWastePile();
        const visibleWasteCount = Math.min(3, wasteIds.length);
        const startIdx = wasteIds.length - visibleWasteCount;
        const stripStep = 76;
        const rightMostX = this.layout.drawPileX - 356;
        const newestTargetX = rightMostX - (visibleWasteCount - 1) * stripStep;

        for (let i = startIdx; i < wasteIds.length; i++) {
            const wId = wasteIds[i];
            const node = this.cardNodes.get(wId);
            const comp = this.cardComps.get(wId);
            if (!node || !comp) continue;

            const depthFromTop = wasteIds.length - 1 - i; // 0 = newest left, 1 = mid vertical, 2 = back vertical
            const isSidePeek = depthFromTop > 0;
            node.active = true;
            comp.zone = 'waste';
            comp.zoneIndex = 0;
            comp.data.faceUp = isSidePeek ? true : comp.data.faceUp;
            comp.refreshVisual(undefined, undefined, isSidePeek);
            node.setPosition(
                newestTargetX + depthFromTop * stripStep,
                this.layout.wastePileY,
                0
            );
            comp.homePos.set(node.position);
            node.setSiblingIndex(sib++);
        }
    }

    /** Draws stacked 3D white/cream card lips beneath the orange Draw Pile proportional to remaining count. */
    private updateDrawStackThickness(count: number): void {
        if (!this.drawStackGfx) {
            return;
        }
        const g = this.drawStackGfx;
        g.clear();
        if (count <= 1) {
            return;
        }
        const w = this.layout.cardWidth;
        const h = this.layout.cardHeight;
        const r = Math.min(28, w * 0.1);
        const layers = Math.min(5, Math.max(1, Math.ceil(count / 4)));

        // Subtle drop shadow beneath entire deck
        const bottomDrop = layers * 7 + 8;
        g.fillColor = new Color(18, 62, 118, 70);
        g.roundRect(-w * 0.5 + 4, -h * 0.5 - bottomDrop, w, h, r);
        g.fill();

        // Stacked crisp white/cream card edges (bottom-most first)
        for (let i = layers; i >= 1; i--) {
            const dy = -i * 7;
            g.fillColor = i % 2 === 0 ? new Color(224, 214, 198, 255) : new Color(252, 248, 240, 255);
            g.strokeColor = new Color(196, 184, 166, 220);
            g.lineWidth = 2;
            g.roundRect(-w * 0.5, -h * 0.5 + dy, w, h, r);
            g.fill();
            g.stroke();
        }
    }

    private updateHUD(): void {
        this.uiManager.setLevel(this.currentLevelNumber);
        if (this.currentLevelNumber === 1) {
            this.uiManager.setMovesInfinite(true);
        } else {
            this.uiManager.setMoves(this.moves);
        }
        this.uiManager.setUndoCount(this.undoManager.getCount());
        this.uiManager.setProgress(
            this.categories.getCompletedCount(),
            this.association.getTotalCategoryCount()
        );
        this.persistBoardProgress();
    }

    // -------------------------------------------------------------------------
    // Level 1 FTUE (Steps 1–12) Guided Flow
    // -------------------------------------------------------------------------

    private getCurrentFTUEStep(): FTUEStepDef | null {
        if (!this.ftueActive) return null;
        return FTUE_STEPS[this.ftueStepIndex] ?? null;
    }

    private advanceFTUEStep(): void {
        if (!this.ftueActive) return;
        this.ftueStepIndex++;
        this.persistBoardProgress();
        if (this.ftueStepIndex >= FTUE_STEPS.length) {
            this.ftueActive = false;
            this.tutorial.hideHand();
            this.updateHUD();
            return;
        }
        // Small delay so card placement/flip animations finish cleanly before next nudge
        this.scheduleOnce(() => {
            if (this.isValid && this.ftueActive) {
                this.showCurrentFTUEStep();
            }
        }, 0.42);
    }

    private showCurrentFTUEStep(): void {
        const step = this.getCurrentFTUEStep();
        if (!step) return;

        this.tutorial.showTip(step.banner);

        if (step.mode === 'complete') {
            // Unlock free play, hide hand nudge, KEEP final banner & ∞ & hidden icons until Level 1 clears!
            this.tutorial.hideHand();
            this.ftueActive = false;
            this.updateHUD();
            return;
        }

        if (step.mode === 'tap_draw') {
            const drawPos = new Vec3(this.layout.drawPileX, this.layout.drawPileY - 30, 0);
            this.tutorial.showTapHand(drawPos);
            return;
        }

        if (step.mode === 'wait_reveal') {
            this.tutorial.hideHand();
            return;
        }

        const srcNode = step.sourceCardId ? this.cardNodes.get(step.sourceCardId) : null;
        if (!srcNode) return;
        const fromPos = new Vec3(srcNode.position.x, srcNode.position.y, 0);

        let toPos: Vec3 | null = null;
        if (step.mode === 'drag_to_slot' && step.targetSlotIndex !== undefined) {
            const slotNode = this.categorySlotNodes[step.targetSlotIndex];
            if (slotNode) {
                toPos = new Vec3(slotNode.position.x, slotNode.position.y, 0);
            }
        } else if (step.mode === 'drag_to_card' && step.targetCardId) {
            const dstNode = this.cardNodes.get(step.targetCardId);
            if (dstNode) {
                toPos = new Vec3(dstNode.position.x, dstNode.position.y - 30, 0);
            }
        } else if (step.mode === 'drag_to_empty_col' && step.targetColIndex !== undefined) {
            const colNode = this.tableauSlotNodes[step.targetColIndex];
            if (colNode) {
                toPos = new Vec3(colNode.position.x, this.layout.tableauTopY, 0);
            }
        }

        if (toPos) {
            const srcComp = step.sourceCardId ? this.cardComps.get(step.sourceCardId) : null;
            let frontData = srcComp?.data;
            let ghostFrom = fromPos;
            let stackCount = step.stackBadge;

            // For multi-card stacks (Steps 5 & 9), show the TOP card (e.g. "Airplane") on the front
            // of the ghost stack with the remaining stack cards peeking cleanly behind it!
            if (srcComp && srcComp.zone === 'tableau') {
                const col = this.columns.getColumn(srcComp.zoneIndex);
                const idx = col.indexOf(srcComp.data.id);
                if (idx >= 0 && idx < col.length - 1) {
                    const topId = col[col.length - 1];
                    const topComp = this.cardComps.get(topId);
                    const topNode = this.cardNodes.get(topId);
                    if (topComp && topNode) {
                        frontData = topComp.data;
                        ghostFrom = new Vec3(topNode.position.x, topNode.position.y, 0);
                        stackCount = col.length - idx;
                    }
                }
            }

            this.tutorial.showDragHand(
                ghostFrom,
                toPos,
                stackCount,
                frontData,
                this.layout.cardWidth,
                this.layout.cardHeight
            );
        }
    }

    private captureSnapshot(): GameSnapshot {
        const faceUpMap: Record<string, boolean> = {};
        for (const c of this.deck.getAllCards()) {
            faceUpMap[c.id] = c.faceUp;
        }
        return {
            columns: this.columns.getColumns(),
            categorySlots: this.categories.getSlots(),
            drawPile: this.drawPile.getDrawPile(),
            wastePile: this.drawPile.getWastePile(),
            faceUpMap,
            completedCategoryIds: this.categories.getCompletedCategoryIds(),
            moves: this.moves,
        };
    }

    private persistBoardProgress(): void {
        if (!this.canPersistBoard) return;
        try {
            const payload = JSON.stringify({
                snapshot: this.captureSnapshot(),
                ftueStepIndex: this.ftueStepIndex,
            });
            SaveManager.saveBoardState(this.currentLevelNumber, payload);
        } catch {
            // Ignore serialization errors
        }
    }

    private restoreSnapshot(s: GameSnapshot): void {
        this.columns.reset(s.columns);
        this.categories.restore(s.categorySlots, s.completedCategoryIds);
        this.drawPile.reset(s.drawPile, s.wastePile);
        for (const c of this.deck.getAllCards()) {
            if (s.faceUpMap[c.id] !== undefined) {
                c.faceUp = s.faceUpMap[c.id];
            }
        }
        this.moves = s.moves;
    }
}
