import { GameSnapshot } from './GameTypes';

/**
 * Snapshot-based undo manager so every move (including reveals, draw/recycle, and category progress)
 * can be reversed accurately with zero state drift.
 */
export class UndoManager {
    private history: GameSnapshot[] = [];
    private readonly maxHistory = 100;

    public clear(): void {
        this.history = [];
    }

    public pushSnapshot(snapshot: GameSnapshot): void {
        this.history.push(this.cloneSnapshot(snapshot));
        if (this.history.length > this.maxHistory) {
            this.history.shift();
        }
    }

    public popSnapshot(): GameSnapshot | null {
        if (this.history.length === 0) {
            return null;
        }
        return this.history.pop()!;
    }

    public canUndo(): boolean {
        return this.history.length > 0;
    }

    public getCount(): number {
        return this.history.length;
    }

    private cloneSnapshot(s: GameSnapshot): GameSnapshot {
        return {
            columns: s.columns.map((c) => c.slice()),
            categorySlots: s.categorySlots.map((slot) => ({
                ...slot,
                collectedCardIds: slot.collectedCardIds.slice(),
            })),
            drawPile: s.drawPile.slice(),
            wastePile: s.wastePile.slice(),
            faceUpMap: { ...s.faceUpMap },
            completedCategoryIds: s.completedCategoryIds.slice(),
            moves: s.moves,
        };
    }
}
