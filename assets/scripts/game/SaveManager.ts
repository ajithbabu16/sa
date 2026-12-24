import { sys } from 'cc';

const STORAGE_KEY_LEVEL = 'solitaire_associations_current_level';
const STORAGE_KEY_BEST = 'solitaire_associations_highest_level';

/**
 * Persists player level progression safely across sessions on Android, Web, and Preview.
 */
export class SaveManager {
    public static getCurrentLevel(): number {
        try {
            const raw = sys.localStorage.getItem(STORAGE_KEY_LEVEL);
            const parsed = raw ? parseInt(raw, 10) : 1;
            return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
        } catch {
            return 1;
        }
    }

    public static setCurrentLevel(level: number): void {
        const clamped = Math.max(1, Math.floor(level));
        try {
            sys.localStorage.setItem(STORAGE_KEY_LEVEL, String(clamped));
            const best = this.getHighestLevel();
            if (clamped > best) {
                sys.localStorage.setItem(STORAGE_KEY_BEST, String(clamped));
            }
        } catch {
            // Ignore storage quota errors in restricted webviews.
        }
    }

    public static getHighestLevel(): number {
        try {
            const raw = sys.localStorage.getItem(STORAGE_KEY_BEST);
            const parsed = raw ? parseInt(raw, 10) : 1;
            return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
        } catch {
            return 1;
        }
    }

    public static resetProgress(): void {
        this.setCurrentLevel(1);
    }
}
