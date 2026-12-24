import { CategoryManager } from './CategoryManager';
import { ColumnManager } from './ColumnManager';
import { DrawPileManager } from './DrawPileManager';
import { CardData, MoveHint } from './GameTypes';
import { MoveValidator } from './MoveValidator';

/**
 * Computes the highest-value legal move on the current board:
 * 1. Word card -> matching active category slot.
 * 2. Gold diamond category card -> empty category slot.
 * 3. Merge same-category cards between tableau columns (preferring moves that reveal face-down cards).
 * 4. Move waste card to matching tableau column or empty slot.
 * 5. Tap draw pile if cards remain.
 */
export class HintManager {
    constructor(
        private columns: ColumnManager,
        private categories: CategoryManager,
        private drawPile: DrawPileManager,
        private validator: MoveValidator,
        private getCard: (id: string) => CardData | undefined
    ) {}

    public findBestHint(): MoveHint | null {
        const emptySlotIdx = this.categories.findEmptySlotIndex();

        // 1. Word card -> active matching category slot (tableau top cards)
        for (let c = 0; c < this.columns.columnCount; c++) {
            const topId = this.columns.getTopCardId(c);
            if (!topId) continue;
            const card = this.getCard(topId);
            if (!card || !card.faceUp || card.type !== 'word') continue;

            const activeIdx = this.categories.findActiveSlotForCategory(card.categoryId);
            if (activeIdx >= 0 && this.validator.canPlaceOnCategorySlot([topId], activeIdx).valid) {
                return {
                    cardId: topId,
                    stackIds: [topId],
                    fromZone: 'tableau',
                    fromIndex: c,
                    toZone: 'category',
                    toIndex: activeIdx,
                    reason: `Place "${card.word}" into ${card.categoryName}`,
                };
            }
        }

        // 1b. Waste top word card -> matching active category slot
        const wasteTopId = this.drawPile.getTopWasteCardId();
        if (wasteTopId) {
            const wCard = this.getCard(wasteTopId);
            if (wCard && wCard.type === 'word') {
                const activeIdx = this.categories.findActiveSlotForCategory(wCard.categoryId);
                if (activeIdx >= 0 && this.validator.canPlaceOnCategorySlot([wasteTopId], activeIdx).valid) {
                    return {
                        cardId: wasteTopId,
                        stackIds: [wasteTopId],
                        fromZone: 'waste',
                        fromIndex: 0,
                        toZone: 'category',
                        toIndex: activeIdx,
                        reason: `Place "${wCard.word}" into ${wCard.categoryName}`,
                    };
                }
            }
        }

        // 2. Category card -> empty diamond slot (tableau or waste)
        if (emptySlotIdx >= 0) {
            for (let c = 0; c < this.columns.columnCount; c++) {
                const topId = this.columns.getTopCardId(c);
                if (!topId) continue;
                const card = this.getCard(topId);
                if (card && card.faceUp && card.type === 'category') {
                    return {
                        cardId: topId,
                        stackIds: [topId],
                        fromZone: 'tableau',
                        fromIndex: c,
                        toZone: 'category',
                        toIndex: emptySlotIdx,
                        reason: `Place "${card.categoryName}" category into an empty diamond slot`,
                    };
                }
            }
            if (wasteTopId) {
                const wCard = this.getCard(wasteTopId);
                if (wCard && wCard.type === 'category') {
                    return {
                        cardId: wasteTopId,
                        stackIds: [wasteTopId],
                        fromZone: 'waste',
                        fromIndex: 0,
                        toZone: 'category',
                        toIndex: emptySlotIdx,
                        reason: `Place "${wCard.categoryName}" category into an empty diamond slot`,
                    };
                }
            }
        }

        // 3. Tableau -> matching tableau column (combine same category)
        for (let from = 0; from < this.columns.columnCount; from++) {
            const col = this.columns.getColumn(from);
            for (let idx = 0; idx < col.length; idx++) {
                const cardId = col[idx];
                const card = this.getCard(cardId);
                if (!card || !card.faceUp) continue;
                const stack = this.columns.getStackFromCard(from, cardId);
                for (let to = 0; to < this.columns.columnCount; to++) {
                    if (to === from) continue;
                    const topTargetId = this.columns.getTopCardId(to);
                    if (!topTargetId) continue; // Prefer stacking onto matching card first
                    if (this.validator.canPlaceOnTableauColumn(stack, to, from).valid) {
                        const targetCard = this.getCard(topTargetId);
                        return {
                            cardId,
                            stackIds: stack,
                            fromZone: 'tableau',
                            fromIndex: from,
                            toZone: 'tableau',
                            toIndex: to,
                            reason: `Stack "${card.word}" onto "${targetCard?.word ?? 'match'}"`,
                        };
                    }
                }
            }
        }

        // 4. Move waste card to tableau (matching or empty column)
        if (wasteTopId) {
            const wCard = this.getCard(wasteTopId);
            if (wCard) {
                for (let to = 0; to < this.columns.columnCount; to++) {
                    if (this.validator.canPlaceOnTableauColumn([wasteTopId], to).valid) {
                        return {
                            cardId: wasteTopId,
                            stackIds: [wasteTopId],
                            fromZone: 'waste',
                            fromIndex: 0,
                            toZone: 'tableau',
                            toIndex: to,
                            reason: `Move "${wCard.word}" to column ${to + 1}`,
                        };
                    }
                }
            }
        }

        // 5. Draw pile suggestion
        if (this.drawPile.getDrawCount() > 0) {
            return {
                cardId: '',
                stackIds: [],
                fromZone: 'draw',
                fromIndex: 0,
                toZone: 'waste',
                toIndex: 0,
                reason: 'Tap the Draw Pile to reveal a new card',
            };
        }

        if (this.drawPile.getWasteCount() > 0) {
            return {
                cardId: '',
                stackIds: [],
                fromZone: 'draw',
                fromIndex: 0,
                toZone: 'draw',
                toIndex: 0,
                reason: 'Tap the empty Draw Pile to recycle cards',
            };
        }

        return null;
    }
}
