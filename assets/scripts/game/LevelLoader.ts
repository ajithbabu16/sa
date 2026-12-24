import { JsonAsset, resources } from 'cc';
import { CardData, LevelCategoryJson, LevelJson, LevelsFileJson } from './GameTypes';

/**
 * Loads level definitions from assets/resources/levels/levels.json using Cocos Creator 3.8 resources.load.
 * Supports the updated schema (levelId, requiredCount, cardIds, cards[], board) as well as legacy v1 fields.
 */
export class LevelLoader {
    private static cachedData: LevelsFileJson | null = null;

    public static readonly DEFAULT_PATH = 'levels/levels';

    public static loadAllLevels(path: string = LevelLoader.DEFAULT_PATH): Promise<LevelsFileJson> {
        if (this.cachedData) {
            return Promise.resolve(this.cachedData);
        }

        return new Promise<LevelsFileJson>((resolve, reject) => {
            resources.load(path, JsonAsset, (err, asset) => {
                if (err || !asset || !asset.json) {
                    reject(err ?? new Error(`Failed to load ${path}.json`));
                    return;
                }
                const data = asset.json as LevelsFileJson;
                if (!data || !Array.isArray(data.levels) || data.levels.length === 0) {
                    reject(new Error('Invalid levels.json: missing non-empty "levels" array.'));
                    return;
                }
                this.cachedData = data;
                resolve(data);
            });
        });
    }

    public static getTotalLevels(): number {
        return this.cachedData ? this.cachedData.levels.length : 30;
    }

    public static getLevelNumber(level: LevelJson): number {
        return level.levelId ?? level.level ?? 1;
    }

    public static getLevel(data: LevelsFileJson, levelNumber: number): LevelJson | null {
        const found = data.levels.find((lv) => this.getLevelNumber(lv) === levelNumber);
        return found ?? null;
    }

    /**
     * Converts a LevelJson into clean CardData arrays (gold diamond category cards + word cards)
     * preserving the exact card IDs and category links from the updated levels.json.
     */
    public static buildCardsForLevel(level: LevelJson): {
        categoryCards: CardData[];
        wordCards: CardData[];
        categories: LevelCategoryJson[];
    } {
        const categoryCards: CardData[] = [];
        const wordCards: CardData[] = [];

        if (!level || !Array.isArray(level.categories)) {
            return { categoryCards, wordCards, categories: [] };
        }

        const levelNum = this.getLevelNumber(level);
        const catInfoMap = new Map<string, { name: string; count: number }>();

        for (const cat of level.categories) {
            const catId = cat.id.trim().toLowerCase();
            const catName = cat.name.trim();
            const required =
                typeof cat.requiredCount === 'number' && cat.requiredCount > 0
                    ? cat.requiredCount
                    : Array.isArray(cat.cardIds) && cat.cardIds.length > 0
                        ? cat.cardIds.length
                        : Array.isArray(cat.words)
                            ? cat.words.length
                            : 4;

            catInfoMap.set(catId, { name: catName, count: required });

            categoryCards.push({
                id: `lv${levelNum}_cat_${catId}`,
                type: 'category',
                categoryId: catId,
                categoryName: catName,
                word: catName,
                faceUp: true,
                totalInCategory: required,
            });
        }

        // Preferred updated schema: level.cards[]
        if (Array.isArray(level.cards) && level.cards.length > 0) {
            for (const c of level.cards) {
                const catId = c.categoryId.trim().toLowerCase();
                const info = catInfoMap.get(catId);
                wordCards.push({
                    id: c.id,
                    type: 'word',
                    categoryId: catId,
                    categoryName: info?.name ?? catId,
                    word: c.name.trim(),
                    faceUp: !!c.initialFaceUp,
                    totalInCategory: info?.count ?? 4,
                });
            }
        } else {
            // Legacy fallback: category.words[]
            for (const cat of level.categories) {
                const catId = cat.id.trim().toLowerCase();
                const info = catInfoMap.get(catId);
                const safeWords = Array.isArray(cat.words) ? cat.words.filter((w) => w && w.trim().length > 0) : [];
                safeWords.forEach((word, idx) => {
                    wordCards.push({
                        id: `lv${levelNum}_word_${catId}_${idx}`,
                        type: 'word',
                        categoryId: catId,
                        categoryName: info?.name ?? cat.name.trim(),
                        word: word.trim(),
                        faceUp: false,
                        totalInCategory: info?.count ?? safeWords.length,
                    });
                });
            }
        }

        return { categoryCards, wordCards, categories: level.categories };
    }
}
