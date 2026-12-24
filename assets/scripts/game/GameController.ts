import { _decorator, Component, error, Layers, Node, tween, UIOpacity, UITransform } from 'cc';
import { BoardManager } from './BoardManager';
import { GameUIManager } from './GameUIManager';
import { Level1Builder } from './Level1Builder';
import { LevelCompleteUI } from './LevelCompleteUI';
import { SaveManager } from './SaveManager';
import { TutorialManager } from './TutorialManager';
import { SettingsPopupLayout } from '../ui/SettingsPopupLayout';
import { HomeScreenOverlay } from '../ui/HomeScreenOverlay';

const { ccclass, property } = _decorator;

/**
 * Main entry point attached to GameScene Canvas.
 * Manages Levels 1–30 progression, smooth puzzle-to-outro fade transition (LevelCompleteUI),
 * Debug Finish button, and Level 30 "Coming Soon..." finale screen.
 */
@ccclass('GameController')
export class GameController extends Component {
    @property({ tooltip: 'Override starting level (0 = resume saved level, starting at 1).' })
    public startLevelOverride: number = 0;

    private puzzleRoot!: Node;
    private uiManager!: GameUIManager;
    private boardManager!: BoardManager;
    private tutorial!: TutorialManager;
    private victoryUI!: LevelCompleteUI;
    private settingsPopup!: SettingsPopupLayout;
    private homeOverlay!: HomeScreenOverlay;
    private builder = new Level1Builder();
    private currentLevel = 1;
    private totalLevels = 30;

    protected start(): void {
        this.node.layer = Layers.Enum.UI_2D;
        this.bootstrap();
    }

    private async bootstrap(): Promise<void> {
        try {
            // Wrap gameplay UI & board inside puzzleRoot starting invisible (0) so there is
            // ZERO empty blue-screen flash while levels/UI assemble, then fade smoothly in!
            const puzzleRoot = new Node('PuzzleRoot');
            puzzleRoot.layer = Layers.Enum.UI_2D;
            puzzleRoot.addComponent(UITransform).setContentSize(1440, 3200);
            const puzzleOpacity = puzzleRoot.addComponent(UIOpacity);
            puzzleOpacity.opacity = 0;
            this.node.addChild(puzzleRoot);
            this.puzzleRoot = puzzleRoot;

            this.uiManager = puzzleRoot.addComponent(GameUIManager);
            this.boardManager = puzzleRoot.addComponent(BoardManager);
            this.tutorial = puzzleRoot.addComponent(TutorialManager);

            // Dedicated child node on Canvas for Victory / Coming Soon overlay (always drawn above PuzzleRoot)
            const victoryNode = new Node('VictoryOverlay');
            victoryNode.layer = Layers.Enum.UI_2D;
            this.node.addChild(victoryNode);
            this.victoryUI = victoryNode.addComponent(LevelCompleteUI);
            this.victoryUI.puzzleRoot = puzzleRoot;
            this.victoryUI.autoBuildOnStart = false;
            this.victoryUI.hide();

            // Dedicated HomeScreen overlay (hidden while playing; shown when Home button in Settings is tapped)
            const homeNode = new Node('HomeScreen');
            homeNode.layer = Layers.Enum.UI_2D;
            homeNode.active = false;
            this.node.addChild(homeNode);
            this.homeOverlay = homeNode.addComponent(HomeScreenOverlay);
            this.homeOverlay.build();

            // Dedicated SettingsPopup node on Canvas (preloaded hidden until gear icon is tapped)
            const settingsNode = new Node('SettingsPopup');
            settingsNode.layer = Layers.Enum.UI_2D;
            settingsNode.active = false;
            this.node.addChild(settingsNode);
            this.settingsPopup = settingsNode.addComponent(SettingsPopupLayout);
            this.settingsPopup.preload();

            const data = await this.builder.init(puzzleRoot, this.uiManager, this.boardManager, this.tutorial);
            this.totalLevels = data.levels.length;
            this.victoryUI.totalLevels = this.totalLevels;

            victoryNode.setSiblingIndex(this.node.children.length - 1);
            homeNode.setSiblingIndex(this.node.children.length - 1);
            settingsNode.setSiblingIndex(this.node.children.length - 1);

            this.uiManager.onRestartClicked = () => this.loadLevel(this.currentLevel);
            this.uiManager.onDebugFinishClicked = () => this.boardManager.debugFinishLevel();
            this.uiManager.onSettingsClicked = () => {
                this.settingsPopup.setHomeMode(false);
                this.settingsPopup.openPopup();
            };

            this.settingsPopup.onHomeClicked = () => {
                this.homeOverlay.node.setSiblingIndex(this.node.children.length - 1);
                this.settingsPopup.node.setSiblingIndex(this.node.children.length - 1);
                this.homeOverlay.show(this.currentLevel, true);
            };

            this.homeOverlay.onSettingsClicked = () => {
                this.settingsPopup.setHomeMode(true);
                this.settingsPopup.openPopup();
            };

            this.homeOverlay.onPlayClicked = () => {
                this.homeOverlay.hide(true);
            };

            this.boardManager.onLevelWon = (completedLvl) => this.handleLevelWon(completedLvl);

            this.victoryUI.onContinueCallback = (nextLvl) => {
                SaveManager.setCurrentLevel(nextLvl);
                this.loadLevel(nextLvl);
            };
            this.victoryUI.onReplayAllCallback = () => {
                SaveManager.resetProgress();
                this.loadLevel(1);
            };

            const savedLevel = this.startLevelOverride > 0
                ? this.startLevelOverride
                : SaveManager.getCurrentLevel();
            const safeStart = Math.min(Math.max(1, savedLevel), this.totalLevels);
            this.loadLevel(safeStart);

            // Fade smoothly in on next frame once background, HUD, and cards are all in place
            this.scheduleOnce(() => {
                tween(puzzleOpacity)
                    .to(0.28, { opacity: 255 }, { easing: 'quadOut' })
                    .start();
            }, 0.04);
        } catch (err) {
            error('[GameController] Failed to initialize game:', err);
        }
    }

    private loadLevel(levelNumber: number): void {
        const levelData = this.builder.getLevelData(levelNumber);
        if (!levelData) {
            this.uiManager.showToast(`Level ${levelNumber} not found`);
            return;
        }
        this.currentLevel = levelNumber;
        this.victoryUI.hide();
        this.boardManager.startLevel(levelData);
    }

    private handleLevelWon(completedLevel: number): void {
        if (completedLevel < this.totalLevels) {
            SaveManager.setCurrentLevel(completedLevel + 1);
        }
        this.victoryUI.node.setSiblingIndex(this.node.children.length - 1);
        this.victoryUI.show(completedLevel);
    }
}
