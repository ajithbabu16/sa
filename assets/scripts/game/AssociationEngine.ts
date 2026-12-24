import { CardData, LevelCategoryJson } from './GameTypes';

/**
 * Pure data-driven association engine (no UI dependencies).
 * Supports updated levels.json schema (requiredCount, cardIds) and legacy words[].
 */
export class AssociationEngine {
    private categoryMap: Map<string, LevelCategoryJson> = new Map();
    private wordCountMap: Map<string, number> = new Map();

    public initialize(categories: LevelCategoryJson[]): void {
        this.categoryMap.clear();
        this.wordCountMap.clear();

        for (const cat of categories) {
            const id = cat.id.trim().toLowerCase();
            const count =
                typeof cat.requiredCount === 'number' && cat.requiredCount > 0
                    ? cat.requiredCount
                    : Array.isArray(cat.cardIds) && cat.cardIds.length > 0
                        ? cat.cardIds.length
                        : Array.isArray(cat.words)
                            ? cat.words.length
                            : 4;
            this.categoryMap.set(id, cat);
            this.wordCountMap.set(id, count);
        }
    }

    public getRequiredCount(categoryId: string): number {
        return this.wordCountMap.get(categoryId.toLowerCase()) ?? 4;
    }

    public getCategoryName(categoryId: string): string {
        return this.categoryMap.get(categoryId.toLowerCase())?.name ?? categoryId;
    }

    public getTotalCategoryCount(): number {
        return this.categoryMap.size;
    }

    /** True if a word card belongs to the specified active category slot. */
    public doesWordMatchCategory(card: CardData, categoryId: string | null): boolean {
        if (!categoryId || card.type !== 'word') {
            return false;
        }
        return card.categoryId.toLowerCase() === categoryId.toLowerCase();
    }

    /** True if two face-up cards can be stacked together in a tableau column (same category). */
    public canCardsStack(bottomCard: CardData, topCard: CardData): boolean {
        if (!bottomCard.faceUp || !topCard.faceUp) {
            return false;
        }
        if (bottomCard.type === 'category' || topCard.type === 'category') {
            return false;
        }
        return bottomCard.categoryId.toLowerCase() === topCard.categoryId.toLowerCase();
    }

    /** Checks if a slice of cards (bottom -> top) forms a movable same-category stack. */
    public isMovableStack(cards: CardData[]): boolean {
        if (cards.length === 0) {
            return false;
        }
        if (!cards.every((c) => c.faceUp)) {
            return false;
        }
        if (cards.length === 1) {
            return true;
        }
        if (cards.some((c) => c.type === 'category')) {
            return false;
        }
        const firstCat = cards[0].categoryId.toLowerCase();
        return cards.every((c) => c.categoryId.toLowerCase() === firstCat);
    }

    public isCategoryComplete(categoryId: string, collectedCount: number): boolean {
        const required = this.getRequiredCount(categoryId);
        return required > 0 && collectedCount >= required;
    }
}
