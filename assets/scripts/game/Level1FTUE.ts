import { CardData, LevelCategoryJson } from './GameTypes';

export type FTUEMode = 'drag_to_slot' | 'drag_to_card' | 'drag_to_empty_col' | 'tap_draw' | 'wait_reveal' | 'complete';

export interface FTUEStepDef {
    step: number;
    mode: FTUEMode;
    banner: string;
    sourceCardId?: string;
    targetSlotIndex?: number;
    targetCardId?: string;
    targetColIndex?: number;
    stackBadge?: number;
}

/**
 * Exact scripted Level 1 FTUE matching the 12 reference screenshots:
 * - Pre-filled Slot 1: Tree (Branch 2/4)
 * - Col 0: Roots (down), Spatula (down), Cloud (up)
 * - Col 1: Spoon (down), Airplane (down), Moon (up)
 * - Col 2: Star (down), Rainbow (up)
 * - Col 3: Fork (down), Kitchen (up, gold diamond 0/4)
 * - Draw Pile (3 cards, top -> bottom): Sky (gold diamond 0/5), Leaf (Tree), Plate (Kitchen)
 *
 * Category card IDs follow BoardManager's `lv1_cat_<categoryId>` convention so
 * slot rendering, pulses, sparkle bursts, and completion animations work natively!
 */
export const FTUE_STEPS: FTUEStepDef[] = [
    {
        step: 1,
        mode: 'drag_to_slot',
        sourceCardId: 'lv1_cat_kitchen',
        targetSlotIndex: 0,
        banner: 'Move the diamond card "Kitchen" to the\nempty diamond slot!',
    },
    {
        step: 2,
        mode: 'drag_to_slot',
        sourceCardId: 'ftue_w_fork',
        targetSlotIndex: 0,
        banner: 'Cards in the puzzle are related to the theme!\nMove "Fork" to the "Kitchen" card!',
    },
    {
        step: 3,
        mode: 'drag_to_card',
        sourceCardId: 'ftue_w_moon',
        targetCardId: 'ftue_w_cloud',
        banner: 'You can move cards across columns! Move\n"Moon" and place it on "Cloud"',
    },
    {
        step: 4,
        mode: 'drag_to_card',
        sourceCardId: 'ftue_w_airplane',
        targetCardId: 'ftue_w_moon',
        banner: 'Keep stacking! Move "Airplane" and place it\non "Moon"',
    },
    {
        step: 5,
        mode: 'drag_to_card',
        sourceCardId: 'ftue_w_cloud',
        targetCardId: 'ftue_w_rainbow',
        stackBadge: 3,
        banner: 'You can move multiple cards of the same\ntheme! Move the stack to "Rainbow"',
    },
    {
        step: 6,
        mode: 'tap_draw',
        banner: 'Tap the Draw Pile to open up more cards!',
    },
    {
        step: 7,
        mode: 'wait_reveal',
        banner: 'Tap the Draw Pile to open up more cards!',
    },
    {
        step: 8,
        mode: 'drag_to_slot',
        sourceCardId: 'lv1_cat_sky',
        targetSlotIndex: 2,
        banner: 'Move the diamond card "Sky" to the\ndiamond slot!',
    },
    {
        step: 9,
        mode: 'drag_to_slot',
        sourceCardId: 'ftue_w_rainbow',
        targetSlotIndex: 2,
        stackBadge: 4,
        banner: 'Now move your stack of theme cards to\n"Sky!"',
    },
    {
        step: 10,
        mode: 'drag_to_slot',
        sourceCardId: 'ftue_w_star',
        targetSlotIndex: 2,
        banner: 'Complete the theme by moving "Star" to\n"Sky!"',
    },
    {
        step: 11,
        mode: 'drag_to_empty_col',
        sourceCardId: 'ftue_w_spatula',
        targetColIndex: 2,
        banner: 'You can also move cards to empty columns!',
    },
    {
        step: 12,
        mode: 'complete',
        banner: "Well done! You're all set! Complete all\nthemes to clear the level!",
    },
];

export interface Level1FTUEDeal {
    categories: LevelCategoryJson[];
    allCards: CardData[];
    columns: string[][];
    drawIds: string[];
    preFilledSlot: {
        slotIndex: number;
        categoryId: string;
        categoryName: string;
        targetCount: number;
        collectedIds: string[];
    };
}

export function buildLevel1FTUEDeal(): Level1FTUEDeal {
    const categories: LevelCategoryJson[] = [
        {
            id: 'kitchen',
            name: 'Kitchen',
            requiredCount: 4,
            cardIds: ['ftue_w_fork', 'ftue_w_spatula', 'ftue_w_spoon', 'ftue_w_plate'],
            slotIndex: 0,
        },
        {
            id: 'tree',
            name: 'Tree',
            requiredCount: 4,
            cardIds: ['ftue_w_twig', 'ftue_w_branch', 'ftue_w_roots', 'ftue_w_leaf'],
            slotIndex: 1,
        },
        {
            id: 'sky',
            name: 'Sky',
            requiredCount: 5,
            cardIds: ['ftue_w_cloud', 'ftue_w_moon', 'ftue_w_airplane', 'ftue_w_rainbow', 'ftue_w_star'],
            slotIndex: 2,
        },
    ];

    const makeWord = (
        id: string,
        word: string,
        categoryId: string,
        categoryName: string,
        totalInCategory: number,
        faceUp: boolean
    ): CardData => ({
        id,
        type: 'word',
        categoryId,
        categoryName,
        word,
        faceUp,
        totalInCategory,
    });

    const makeCat = (
        id: string,
        categoryId: string,
        categoryName: string,
        totalInCategory: number,
        faceUp: boolean
    ): CardData => ({
        id,
        type: 'category',
        categoryId,
        categoryName,
        word: categoryName,
        faceUp,
        totalInCategory,
    });

    const allCards: CardData[] = [
        // Category parent cards (match BoardManager's `lv1_cat_<id>` lookup)
        makeCat('lv1_cat_kitchen', 'kitchen', 'Kitchen', 4, true),
        makeCat('lv1_cat_tree', 'tree', 'Tree', 4, true),
        makeCat('lv1_cat_sky', 'sky', 'Sky', 5, false),

        // Kitchen words (4)
        makeWord('ftue_w_fork', 'Fork', 'kitchen', 'Kitchen', 4, false),
        makeWord('ftue_w_spatula', 'Spatula', 'kitchen', 'Kitchen', 4, false),
        makeWord('ftue_w_spoon', 'Spoon', 'kitchen', 'Kitchen', 4, false),
        makeWord('ftue_w_plate', 'Plate', 'kitchen', 'Kitchen', 4, false),

        // Tree words (4) — Twig & Branch are pre-collected in Slot 1 (2/4, Branch shown)
        makeWord('ftue_w_twig', 'Twig', 'tree', 'Tree', 4, true),
        makeWord('ftue_w_branch', 'Branch', 'tree', 'Tree', 4, true),
        makeWord('ftue_w_roots', 'Roots', 'tree', 'Tree', 4, false),
        makeWord('ftue_w_leaf', 'Leaf', 'tree', 'Tree', 4, false),

        // Sky words (5)
        makeWord('ftue_w_cloud', 'Cloud', 'sky', 'Sky', 5, true),
        makeWord('ftue_w_moon', 'Moon', 'sky', 'Sky', 5, true),
        makeWord('ftue_w_airplane', 'Airplane', 'sky', 'Sky', 5, false),
        makeWord('ftue_w_rainbow', 'Rainbow', 'sky', 'Sky', 5, true),
        makeWord('ftue_w_star', 'Star', 'sky', 'Sky', 5, false),
    ];

    // Exact initial columns (bottom -> top)
    const columns: string[][] = [
        ['ftue_w_roots', 'ftue_w_spatula', 'ftue_w_cloud'],
        ['ftue_w_spoon', 'ftue_w_airplane', 'ftue_w_moon'],
        ['ftue_w_star', 'ftue_w_rainbow'],
        ['ftue_w_fork', 'lv1_cat_kitchen'],
    ];

    // Draw pile pops from the END of drawIds, so put Sky at the end (top of draw pile)
    const drawIds: string[] = ['ftue_w_plate', 'ftue_w_leaf', 'lv1_cat_sky'];

    return {
        categories,
        allCards,
        columns,
        drawIds,
        preFilledSlot: {
            slotIndex: 1,
            categoryId: 'tree',
            categoryName: 'Tree',
            targetCount: 4,
            collectedIds: ['ftue_w_twig', 'ftue_w_branch'],
        },
    };
}
