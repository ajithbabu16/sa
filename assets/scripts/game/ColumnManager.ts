import { CardData } from './GameTypes';

/**
 * Manages the 4 lower tableau columns: card order, stack slicing, and auto-reveal of top face-down cards.
 */
export class ColumnManager {
    public readonly columnCount = 4;
    private columns: string[][] = [[], [], [], []];

    public reset(columns?: string[][]): void {
        if (columns && columns.length === this.columnCount) {
            this.columns = columns.map((c) => c.slice());
        } else {
            this.columns = [[], [], [], []];
        }
    }

    public getColumns(): string[][] {
        return this.columns.map((c) => c.slice());
    }

    public getColumn(colIndex: number): string[] {
        return this.columns[colIndex] ?? [];
    }

    public getTopCardId(colIndex: number): string | null {
        const col = this.columns[colIndex];
        if (!col || col.length === 0) {
            return null;
        }
        return col[col.length - 1];
    }

    public pushCard(colIndex: number, cardId: string): void {
        this.columns[colIndex]?.push(cardId);
    }

    public pushStack(colIndex: number, cardIds: string[]): void {
        const col = this.columns[colIndex];
        if (!col) {
            return;
        }
        for (const id of cardIds) {
            col.push(id);
        }
    }

    /** Returns the slice of card IDs starting at cardId up to the top of its column. */
    public getStackFromCard(colIndex: number, cardId: string): string[] {
        const col = this.columns[colIndex];
        if (!col) {
            return [];
        }
        const idx = col.indexOf(cardId);
        if (idx < 0) {
            return [];
        }
        return col.slice(idx);
    }

    public removeStack(colIndex: number, cardIds: string[]): void {
        const col = this.columns[colIndex];
        if (!col || cardIds.length === 0) {
            return;
        }
        const idx = col.indexOf(cardIds[0]);
        if (idx >= 0) {
            col.splice(idx, cardIds.length);
        }
    }

    public isEmpty(colIndex: number): boolean {
        return (this.columns[colIndex]?.length ?? 0) === 0;
    }

    /**
     * Reveals the newly exposed top card if it was face-down.
     * Returns the revealed CardData or null.
     */
    public revealTopIfNeeded(colIndex: number, getCard: (id: string) => CardData | undefined): CardData | null {
        const topId = this.getTopCardId(colIndex);
        if (!topId) {
            return null;
        }
        const card = getCard(topId);
        if (card && !card.faceUp) {
            card.faceUp = true;
            return card;
        }
        return null;
    }
}
