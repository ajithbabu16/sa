export interface CategorySlotState {
    categoryId: string | null;
    categoryName: string;
    targetCount: number;
    collectedCardIds: string[];
    isComplete: boolean;
}

/**
 * Manages the 4 diamond category slots at the top of the board.
 * Supports levels with > 4 categories (Levels 2–30) by freeing a slot once its category completes.
 */
export class CategoryManager {
    public readonly slotCount = 4;
    private slots: CategorySlotState[] = [];
    private completedCategoryIds: Set<string> = new Set();

    public reset(): void {
        this.slots = [];
        for (let i = 0; i < this.slotCount; i++) {
            this.slots.push(this.createEmptySlot());
        }
        this.completedCategoryIds.clear();
    }

    private createEmptySlot(): CategorySlotState {
        return {
            categoryId: null,
            categoryName: '',
            targetCount: 0,
            collectedCardIds: [],
            isComplete: false,
        };
    }

    public getSlots(): CategorySlotState[] {
        return this.slots.map((s) => ({
            ...s,
            collectedCardIds: s.collectedCardIds.slice(),
        }));
    }

    public restore(slots: CategorySlotState[], completedIds: string[]): void {
        this.slots = slots.map((s) => ({
            ...s,
            collectedCardIds: s.collectedCardIds.slice(),
        }));
        this.completedCategoryIds = new Set(completedIds);
    }

    public getSlot(index: number): CategorySlotState | null {
        return this.slots[index] ?? null;
    }

    public findEmptySlotIndex(): number {
        return this.slots.findIndex((s) => s.categoryId === null);
    }

    public findActiveSlotForCategory(categoryId: string): number {
        const lower = categoryId.toLowerCase();
        return this.slots.findIndex((s) => s.categoryId !== null && s.categoryId.toLowerCase() === lower);
    }

    public activateCategory(slotIndex: number, categoryId: string, categoryName: string, targetCount: number): boolean {
        const slot = this.slots[slotIndex];
        if (!slot || slot.categoryId !== null) {
            return false;
        }
        slot.categoryId = categoryId;
        slot.categoryName = categoryName;
        slot.targetCount = targetCount;
        slot.collectedCardIds = [];
        slot.isComplete = false;
        return true;
    }

    /** Adds a matching word card to the slot. Returns true if the category just reached completion. */
    public addWordToSlot(slotIndex: number, cardId: string): boolean {
        const slot = this.slots[slotIndex];
        if (!slot || slot.categoryId === null) {
            return false;
        }
        if (slot.collectedCardIds.indexOf(cardId) === -1) {
            slot.collectedCardIds.push(cardId);
        }
        if (slot.targetCount > 0 && slot.collectedCardIds.length >= slot.targetCount) {
            slot.isComplete = true;
            this.completedCategoryIds.add(slot.categoryId.toLowerCase());
            return true;
        }
        return false;
    }

    /** Clears a completed slot so levels with 5–12 categories (Levels 2–30) can reuse it cleanly. */
    public clearSlot(slotIndex: number): void {
        if (this.slots[slotIndex]) {
            this.slots[slotIndex] = this.createEmptySlot();
        }
    }

    public getProgressText(slotIndex: number): string {
        const slot = this.slots[slotIndex];
        if (!slot || slot.categoryId === null) {
            return '';
        }
        return `${slot.collectedCardIds.length}/${slot.targetCount}`;
    }

    public getCompletedCategoryIds(): string[] {
        return Array.from(this.completedCategoryIds);
    }

    public getCompletedCount(): number {
        return this.completedCategoryIds.size;
    }
}
