import { Node } from 'cc';
import { BoardManager } from './BoardManager';
import { LevelJson, LevelsFileJson } from './GameTypes';
import { GameUIManager } from './GameUIManager';
import { LevelLoader } from './LevelLoader';
import { TutorialManager } from './TutorialManager';

/**
 * Reusable level builder connecting levels.json (Levels 1..30) to BoardManager, GameUIManager, and TutorialManager.
 */
export class Level1Builder {
    private cachedFile: LevelsFileJson | null = null;

    public async init(canvas: Node, uiManager: GameUIManager, boardManager: BoardManager, tutorial: TutorialManager): Promise<LevelsFileJson> {
        const data = await LevelLoader.loadAllLevels();
        this.cachedFile = data;

        uiManager.buildHUD(canvas, 1440, 3200);
        tutorial.init(canvas, -1180);
        boardManager.initialize(uiManager, tutorial);

        uiManager.onHintClicked = () => boardManager.triggerHint();
        uiManager.onUndoClicked = () => boardManager.triggerUndo();

        return data;
    }

    public getLevelData(levelNumber: number): LevelJson | null {
        if (!this.cachedFile) {
            return null;
        }
        return LevelLoader.getLevel(this.cachedFile, levelNumber);
    }

    public getTotalLevels(): number {
        return this.cachedFile ? this.cachedFile.levels.length : 30;
    }
}
