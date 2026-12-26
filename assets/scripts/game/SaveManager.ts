import { sys } from 'cc';

const STORAGE_KEY_LEVEL = 'solitaire_associations_current_level';
const STORAGE_KEY_BEST = 'solitaire_associations_highest_level';
const STORAGE_KEY_MUSIC = 'solitaire_associations_music_enabled';
const STORAGE_KEY_SOUND = 'solitaire_associations_sound_enabled';
const STORAGE_KEY_HAPTICS = 'solitaire_associations_haptics_enabled';
const STORAGE_KEY_COINS = 'solitaire_associations_coins';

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

    private static getBool(key: string, defaultValue = true): boolean {
        try {
            const raw = sys.localStorage.getItem(key);
            if (raw === null || raw === undefined || raw === '') return defaultValue;
            return raw === '1' || raw === 'true';
        } catch {
            return defaultValue;
        }
    }

    private static setBool(key: string, value: boolean): void {
        try {
            sys.localStorage.setItem(key, value ? '1' : '0');
        } catch {
            // Ignore storage quota errors in restricted webviews.
        }
    }

    public static getMusicEnabled(): boolean {
        return this.getBool(STORAGE_KEY_MUSIC, true);
    }

    public static setMusicEnabled(value: boolean): void {
        this.setBool(STORAGE_KEY_MUSIC, value);
    }

    public static getSoundEnabled(): boolean {
        return this.getBool(STORAGE_KEY_SOUND, true);
    }

    public static setSoundEnabled(value: boolean): void {
        this.setBool(STORAGE_KEY_SOUND, value);
    }

    public static getHapticsEnabled(): boolean {
        return this.getBool(STORAGE_KEY_HAPTICS, true);
    }

    public static setHapticsEnabled(value: boolean): void {
        this.setBool(STORAGE_KEY_HAPTICS, value);
    }

    public static getCoins(): number {
        try {
            const raw = sys.localStorage.getItem(STORAGE_KEY_COINS);
            if (raw === null || raw === undefined || raw === '') return 825;
            const parsed = parseInt(raw, 10);
            return Number.isFinite(parsed) && parsed >= 0 ? parsed : 825;
        } catch {
            return 825;
        }
    }

    public static setCoins(value: number): void {
        const safe = Math.max(0, Math.floor(value));
        try {
            sys.localStorage.setItem(STORAGE_KEY_COINS, String(safe));
        } catch {
            // Ignore storage quota errors in restricted webviews.
        }
    }
}
