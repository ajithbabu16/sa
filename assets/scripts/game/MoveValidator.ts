import { AssociationEngine } from './AssociationEngine';
import { CategoryManager } from './CategoryManager';
import { ColumnManager } from './ColumnManager';
import { CardData } from './GameTypes';

export interface ValidationResult {
    valid: boolean;
    reason?: string;
}

/**
 * Pure move validation engine:
 * - Gold diamond category cards -> empty category slots only.
 * - Word cards -> matching active category slot.
 * - Single card or same-category stack -> matching top card in tableau column OR empty column.
 */
export class MoveValidator {
    constructor(
        private association: AssociationEngine,
        private categories: CategoryManager,
        private columns: ColumnManager,
        private getCard: (id: string) => CardData | undefined
    ) {}

    public canPlaceOnCategorySlot(stackIds: string[], slotIndex: number): ValidationResult {
        if (stackIds.length === 0) {
            return { valid: false, reason: 'No cards selected.' };
        }
        const slot = this.categories.getSlot(slotIndex);
        if (!slot) {
            return { valid: false, reason: 'Invalid slot.' };
        }

        const cards: CardData[] = [];
        for (const id of stackIds) {
            const c = this.getCard(id);
            if (!c || !c.faceUp) {
                return { valid: false, reason: 'Card is not face up.' };
            }
            cards.push(c);
        }

        const first = cards[0];
        if (first.type === 'category') {
            if (stackIds.length !== 1) {
                return { valid: false, reason: 'Category cards move individually.' };
            }
            if (slot.categoryId === null) {
                return { valid: true };
            }
            return { valid: false, reason: 'Category slot is already occupied.' };
        }

        // One or more matching same-category word cards -> matching active category slot
        if (slot.categoryId === null) {
            return { valid: false, reason: 'Place a gold diamond Category card first.' };
        }
        if (cards.every((c) => this.association.doesWordMatchCategory(c, slot.categoryId))) {
            return { valid: true };
        }
        return { valid: false, reason: `${first.word} does not belong in ${slot.categoryName}.` };
    }

    public canPlaceOnTableauColumn(stackIds: string[], targetColIndex: number, sourceColIndex?: number): ValidationResult {
        if (stackIds.length === 0) {
            return { valid: false, reason: 'No cards selected.' };
        }
        if (sourceColIndex !== undefined && sourceColIndex === targetColIndex) {
            return { valid: false, reason: 'Already in this column.' };
        }

        const cards: CardData[] = [];
        for (const id of stackIds) {
            const c = this.getCard(id);
            if (!c) {
                return { valid: false, reason: 'Missing card data.' };
            }
            cards.push(c);
        }

        if (!this.association.isMovableStack(cards)) {
            return { valid: false, reason: 'Selected cards cannot move together.' };
        }

        const topTargetId = this.columns.getTopCardId(targetColIndex);
        if (!topTargetId) {
            // Empty column accepts any single face-up card or valid same-category stack
            return { valid: true };
        }

        const topTarget = this.getCard(topTargetId);
        if (!topTarget || !topTarget.faceUp) {
            return { valid: false, reason: 'Target card is face down.' };
        }

        if (this.association.canCardsStack(topTarget, cards[0])) {
            return { valid: true };
        }

        return { valid: false, reason: 'Cards must match the same category to stack.' };
    }
}
