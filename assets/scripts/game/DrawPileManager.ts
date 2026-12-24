/**
 * Manages the upper-right draw pile and revealed waste pile.
 * - Tap draw pile to flip top card face-up to waste.
 * - When draw pile is empty, tap again to recycle waste cards back in order.
 */
export class DrawPileManager {
    private drawPile: string[] = [];  // bottom -> top
    private wastePile: string[] = []; // bottom -> top

    public reset(drawCardIds: string[], wasteCardIds: string[] = []): void {
        this.drawPile = drawCardIds.slice();
        this.wastePile = wasteCardIds.slice();
    }

    public getDrawPile(): string[] {
        return this.drawPile.slice();
    }

    public getWastePile(): string[] {
        return this.wastePile.slice();
    }

    public getDrawCount(): number {
        return this.drawPile.length;
    }

    public getWasteCount(): number {
        return this.wastePile.length;
    }

    public getTopWasteCardId(): string | null {
        if (this.wastePile.length === 0) {
            return null;
        }
        return this.wastePile[this.wastePile.length - 1];
    }

    public drawTop(): { action: 'draw' | 'recycle' | 'empty'; cardId: string | null } {
        if (this.drawPile.length > 0) {
            const cardId = this.drawPile.pop()!;
            this.wastePile.push(cardId);
            return { action: 'draw', cardId };
        }

        if (this.wastePile.length > 0) {
            // Recycle waste back to draw pile preserving original cycle order
            this.drawPile = this.wastePile.reverse();
            this.wastePile = [];
            return { action: 'recycle', cardId: null };
        }

        return { action: 'empty', cardId: null };
    }

    public removeTopWaste(cardId: string): boolean {
        if (this.wastePile.length === 0) {
            return false;
        }
        if (this.wastePile[this.wastePile.length - 1] !== cardId) {
            return false;
        }
        this.wastePile.pop();
        return true;
    }
}
