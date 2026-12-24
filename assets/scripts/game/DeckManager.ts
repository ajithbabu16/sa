import { CardData } from './GameTypes';

/**
 * Manages card registry lookups and deterministic shuffling for repeatable, fair level deals.
 */
export class DeckManager {
    private registry: Map<string, CardData> = new Map();

    public registerCards(cards: CardData[]): void {
        this.registry.clear();
        for (const c of cards) {
            this.registry.set(c.id, c);
        }
    }

    public getCard(id: string): CardData | undefined {
        return this.registry.get(id);
    }

    public getAllCards(): CardData[] {
        return Array.from(this.registry.values());
    }

    /**
     * Deterministic seeded Fisher-Yates shuffle so Level 1..30 deals stay consistent and fair.
     */
    public shuffleSeeded<T>(items: T[], seed: number): T[] {
        const result = items.slice();
        let state = (seed * 1664525 + 1013904223) >>> 0;
        const nextRand = (): number => {
            state = (state * 1664525 + 1013904223) >>> 0;
            return state / 4294967296;
        };

        for (let i = result.length - 1; i > 0; i--) {
            const j = Math.floor(nextRand() * (i + 1));
            const tmp = result[i];
            result[i] = result[j];
            result[j] = tmp;
        }
        return result;
    }
}
