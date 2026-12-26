export type CardType = 'category' | 'word';

export type CardZone = 'tableau' | 'category' | 'draw' | 'waste';

export interface LevelCategoryJson {
    id: string;
    name: string;
    requiredCount?: number;
    matchedCardIds?: string[];
    cardIds?: string[];
    slotIndex?: number;
    /** Legacy v1 schema support */
    words?: string[];
}

export interface LevelCardJson {
    id: string;
    name: string;
    categoryId: string;
    initialLocation?: string;
    initialFaceUp?: boolean;
}

export interface LevelBoardJson {
    columns: string[][];
    drawPile: string[];
    wastePile: string[];
    layoutStatus?: string;
}

export interface LevelJson {
    levelId?: number;
    /** Legacy v1 schema support */
    level?: number;
    /** Initial move budget for this level (counted down from Level 2 onwards) */
    moves?: number;
    categories: LevelCategoryJson[];
    cards?: LevelCardJson[];
    board?: LevelBoardJson;
}

export interface LevelsFileJson {
    schemaVersion: string;
    game: string;
    sourceNote?: string;
    designResolution?: { width: number; height: number };
    rules?: Record<string, unknown>;
    levels: LevelJson[];
}

export interface CardData {
    id: string;
    type: CardType;
    categoryId: string;
    categoryName: string;
    word: string;
    faceUp: boolean;
    totalInCategory: number;
    /** Optional future artwork key (kept optional so Graphics cards always work). */
    imageKey?: string;
}

export interface CardLocation {
    zone: CardZone;
    index: number;
    stackIndex: number;
}

export interface MoveHint {
    cardId: string;
    stackIds: string[];
    fromZone: CardZone;
    fromIndex: number;
    toZone: CardZone;
    toIndex: number;
    reason: string;
}

export interface GameSnapshot {
    columns: string[][];
    categorySlots: {
        categoryId: string | null;
        categoryName: string;
        targetCount: number;
        collectedCardIds: string[];
        isComplete: boolean;
    }[];
    drawPile: string[];
    wastePile: string[];
    faceUpMap: Record<string, boolean>;
    completedCategoryIds: string[];
    moves: number;
}

export interface LayoutConfig {
    designWidth: number;
    designHeight: number;
    cardWidth: number;
    cardHeight: number;
    columnGap: number;
    tableauOverlapDown: number;
    tableauOverlapUp: number;
    categoryRowY: number;
    tableauTopY: number;
    drawPileX: number;
    drawPileY: number;
    wastePileX: number;
    wastePileY: number;
    hudY: number;
    bottomBarY: number;
}
