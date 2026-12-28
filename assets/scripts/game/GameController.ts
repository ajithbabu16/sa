import { _decorator, Component, error, game, Layers, Node, profiler, resources, Sprite, SpriteFrame, tween, UIOpacity, UITransform } from 'cc';
import { BoardManager } from './BoardManager';
import { GameUIManager } from './GameUIManager';
import { Level1Builder } from './Level1Builder';
import { LevelCompleteUI } from './LevelCompleteUI';
import { SaveManager } from './SaveManager';
import { SoundManager } from './SoundManager';
import { TutorialManager } from './TutorialManager';
import { SettingsPopupLayout } from '../ui/SettingsPopupLayout';
import { HomeScreenOverlay } from '../ui/HomeScreenOverlay';
import { ShopScreenOverlay } from '../ui/ShopScreenOverlay';
import { ShopCoinRewardFlow } from '../ui/ShopCoinRewardFlow';
import { KppPopupLayout } from '../ui/KppPopupLayout';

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
    private shopOverlay!: ShopScreenOverlay;
    private shopCoinFlow!: ShopCoinRewardFlow;
    private kppPopup!: KppPopupLayout;
    private builder = new Level1Builder();
    private currentLevel = 1;
    private totalLevels = 30;
    private pendingFreshDealAnim = false;

    protected start(): void {
        try {
            profiler?.hideStats?.();
        } catch {
            // ignore when profiler is uninitialized in preview
        }
        game.frameRate = 60;
        this.node.layer = Layers.Enum.UI_2D;
        this.bootstrap();
    }

    private async bootstrap(): Promise<void> {
        try {
            // Sync saved audio toggles & preload SFX + looping background music (Web + Android)
            SoundManager.enabled = SaveManager.getSoundEnabled();
            SoundManager.musicEnabled = SaveManager.getMusicEnabled();
            SoundManager.preload(this.node);
            // Guarantee WebView/Browser music unlock on very first touch anywhere on screen
            this.node.on(Node.EventType.TOUCH_START, () => SoundManager.unlockAudioOnGesture(), this);

            // Synchronous Frame-0 handoff cover using the cached loading_screen.png so
            // ZERO bare blue camera clear color ever flashes while levels.json initializes!
            const handoffNode = new Node('LoadingHandoffCover');
            handoffNode.layer = Layers.Enum.UI_2D;
            const handoffUT = handoffNode.addComponent(UITransform);
            handoffUT.setContentSize(1480, 3240);
            const handoffOp = handoffNode.addComponent(UIOpacity);
            handoffOp.opacity = 255;
            const handoffSp = handoffNode.addComponent(Sprite);
            handoffSp.sizeMode = Sprite.SizeMode.CUSTOM;
            const cachedLoading = resources.get('branding/loading_screen/spriteFrame', SpriteFrame);
            if (cachedLoading) {
                handoffSp.spriteFrame = cachedLoading;
                const r = cachedLoading.rect;
                if (r.width > 0 && r.height > 0) {
                    const coverScale = Math.max(1480 / r.width, 3240 / r.height);
                    handoffUT.setContentSize(r.width * coverScale, r.height * coverScale);
                }
            }
            this.node.addChild(handoffNode);

            // Wrap gameplay UI & board inside puzzleRoot starting visible (255)
            const puzzleRoot = new Node('PuzzleRoot');
            puzzleRoot.layer = Layers.Enum.UI_2D;
            puzzleRoot.addComponent(UITransform).setContentSize(1440, 3200);
            const puzzleOpacity = puzzleRoot.addComponent(UIOpacity);
            puzzleOpacity.opacity = 255;
            this.node.addChild(puzzleRoot);
            this.puzzleRoot = puzzleRoot;
            handoffNode.setSiblingIndex(this.node.children.length - 1);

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

            // Dedicated KPP (Out of Moves) popup
            const kppNode = new Node('KppPopup');
            kppNode.layer = Layers.Enum.UI_2D;
            kppNode.active = false;
            this.node.addChild(kppNode);
            this.kppPopup = kppNode.addComponent(KppPopupLayout);
            this.kppPopup.build();

            // Dedicated SettingsPopup node on Canvas (preloaded hidden until gear icon is tapped)
            const settingsNode = new Node('SettingsPopup');
            settingsNode.layer = Layers.Enum.UI_2D;
            settingsNode.active = false;
            this.node.addChild(settingsNode);
            this.settingsPopup = settingsNode.addComponent(SettingsPopupLayout);
            this.settingsPopup.preload();

            // Dedicated ShopScreen overlay (opened by tapping Coin HUD on Puzzle or Home screen)
            const shopNode = new Node('ShopScreen');
            shopNode.layer = Layers.Enum.UI_2D;
            shopNode.active = false;
            this.node.addChild(shopNode);
            this.shopOverlay = shopNode.addComponent(ShopScreenOverlay);
            this.shopOverlay.build();

            // Dedicated Shop Purchase Coin Collection Flow (70% dim + gold spotlight + pointer-origin flight)
            const coinFlowNode = new Node('ShopCoinRewardFlow');
            coinFlowNode.layer = Layers.Enum.UI_2D;
            coinFlowNode.active = false;
            this.node.addChild(coinFlowNode);
            this.shopCoinFlow = coinFlowNode.addComponent(ShopCoinRewardFlow);

            // Ensure critical HUD sprites (CoinHUD, UndoBadge, DrawCountBadge) are decoded BEFORE
            // revealing the puzzle board so zero icons or badges ever pop in late!
            const criticalHudPaths = [
                'ui/hud/CCoin/spriteFrame',
                'ui/hud/coin_capsule/spriteFrame',
                'ui/hud/coin_plus/spriteFrame',
                'ui/hud/undo_red_badge/spriteFrame',
                'ui/hud/draw_count_tab/spriteFrame',
                'ui/hud/settings_gear_btn/spriteFrame',
            ];
            await Promise.all(
                criticalHudPaths.map(
                    (p) =>
                        new Promise<void>((resolve) => {
                            if (resources.get(p, SpriteFrame)) {
                                resolve();
                                return;
                            }
                            resources.load(p, SpriteFrame, () => resolve());
                        })
                )
            );

            const data = await this.builder.init(puzzleRoot, this.uiManager, this.boardManager, this.tutorial);
            this.totalLevels = data.levels.length;
            this.victoryUI.totalLevels = this.totalLevels;

            victoryNode.setSiblingIndex(this.node.children.length - 1);
            homeNode.setSiblingIndex(this.node.children.length - 1);
            kppNode.setSiblingIndex(this.node.children.length - 1);
            shopNode.setSiblingIndex(this.node.children.length - 1);
            coinFlowNode.setSiblingIndex(this.node.children.length - 1);
            settingsNode.setSiblingIndex(this.node.children.length - 1);

            this.uiManager.onRestartClicked = () => {
                this.loadLevel(this.currentLevel, true);
                this.boardManager.playEnterDealAnimation();
            };
            this.uiManager.onDebugFinishClicked = () => this.boardManager.debugFinishLevel();
            this.uiManager.onSettingsClicked = () => {
                this.settingsPopup.setHomeMode(false);
                this.settingsPopup.openPopup();
            };
            this.uiManager.onCoinHUDClicked = () => {
                this.shopOverlay.open(true);
            };

            this.settingsPopup.onHomeClicked = () => {
                // Leaving mid-level via Home icon preserves partial progress — do not replay card deal on resume
                this.pendingFreshDealAnim = false;
                this.homeOverlay.node.setSiblingIndex(this.node.children.length - 1);
                this.settingsPopup.node.setSiblingIndex(this.node.children.length - 1);
                this.homeOverlay.show(this.currentLevel, true);
            };
            this.settingsPopup.onRestartTransitionStart = () => {
                this.homeOverlay.node.setSiblingIndex(this.node.children.length - 1);
                this.settingsPopup.node.setSiblingIndex(this.node.children.length - 1);
                this.homeOverlay.show(this.currentLevel, true);
            };
            this.settingsPopup.onRestartClicked = () => {
                this.loadLevel(this.currentLevel, true);
            };

            this.homeOverlay.onSettingsClicked = () => {
                this.settingsPopup.setHomeMode(true);
                this.settingsPopup.openPopup();
            };
            this.homeOverlay.onCoinHUDClicked = () => {
                this.shopOverlay.open(true);
            };

            this.homeOverlay.onPlayClicked = () => {
                // Play card deal animation ONLY on first-ever enter of a fresh level or after Restart
                // (never when resuming partial progress after clicking the Home icon!).
                const shouldDealAnim = this.pendingFreshDealAnim && this.currentLevel > 1;
                this.pendingFreshDealAnim = false;
                if (shouldDealAnim) {
                    this.boardManager.prepareEnterDealStaged();
                }
                this.homeOverlay.hide(true, () => {
                    if (this.isValid && shouldDealAnim) {
                        this.boardManager.playEnterDealAnimation();
                    }
                });
            };

            this.shopOverlay.onCloseClicked = () => {
                this.uiManager.setCoins(SaveManager.getCoins());
                this.homeOverlay.syncCoins();
                this.kppPopup.syncCoins();
            };

            this.kppPopup.onOpenShopRequested = () => {
                this.shopOverlay.open(true);
            };
            this.kppPopup.onGrantMoves = (addedMoves) => {
                this.uiManager.setCoins(SaveManager.getCoins());
                this.homeOverlay.syncCoins();
                this.boardManager.addMoves(addedMoves);
            };
            this.kppPopup.onRestartTransitionStart = () => {
                // Cross-fade Home screen in smoothly underneath the fading-out KPP popup
                // so the puzzle board never flashes or snaps!
                this.homeOverlay.node.setSiblingIndex(this.node.children.length - 1);
                this.kppPopup.node.setSiblingIndex(this.node.children.length - 1);
                this.settingsPopup.node.setSiblingIndex(this.node.children.length - 1);
                this.homeOverlay.show(this.currentLevel, true);
            };
            this.kppPopup.onRestartRequested = () => {
                // Reset current level silently now that Home screen is fully opaque!
                this.loadLevel(this.currentLevel, true);
            };

            this.boardManager.onOutOfMoves = () => {
                this.kppPopup.node.setSiblingIndex(this.node.children.length - 1);
                this.shopOverlay.node.setSiblingIndex(this.node.children.length - 1);
                this.shopCoinFlow.node.setSiblingIndex(this.node.children.length - 1);
                this.kppPopup.show();
            };

            this.shopOverlay.onPurchaseRequested = (_skuId, coinAmount, originWorldPos) => {
                if (coinAmount <= 0) {
                    this.shopOverlay.close(true);
                    return;
                }
                const prevCoins = SaveManager.getCoins();
                const finalCoins = prevCoins + coinAmount;
                SaveManager.setCoins(finalCoins);

                // Keep the Shop screen open behind the 70% dim overlay during coin collection!
                this.uiManager.setCoins(prevCoins);
                this.homeOverlay.syncCoins(prevCoins);
                this.shopCoinFlow.node.setSiblingIndex(this.node.children.length - 1);
                this.shopCoinFlow.playPurchasedCoins(
                    originWorldPos,
                    coinAmount,
                    prevCoins,
                    undefined,
                    (newTotal) => {
                        this.uiManager.setCoins(newTotal);
                        this.homeOverlay.syncCoins(newTotal);
                        this.shopOverlay.syncCoins();
                        this.kppPopup.syncCoins(newTotal);
                    }
                );
            };

            this.boardManager.onLevelWon = (completedLvl) => this.handleLevelWon(completedLvl);

            this.victoryUI.onContinueCallback = (nextLvl) => {
                SaveManager.clearBoardState();
                SaveManager.setCurrentLevel(nextLvl);

                // Grant +5 coins immediately in storage (safe even if app closes mid-animation)
                const prevCoins = SaveManager.getCoins();
                const reward = 5;
                const newCoins = prevCoins + reward;
                SaveManager.setCoins(newCoins);

                // Crossfade Home screen smoothly ON TOP of Outro immediately (zero 2s freeze!)
                this.homeOverlay.node.setSiblingIndex(this.node.children.length - 1);
                this.settingsPopup.node.setSiblingIndex(this.node.children.length - 1);
                this.homeOverlay.show(nextLvl, true);
                this.homeOverlay.syncCoins(prevCoins);

                // Defer heavy next-level card rebuild until Home is opaque (eliminates Outro CTA freeze),
                // then hide Outro silently underneath and start the Home coin reward animation!
                this.scheduleOnce(() => {
                    if (!this.isValid) return;
                    this.victoryUI.hide();
                    this.loadLevel(nextLvl, true);
                    if (this.homeOverlay.node.active) {
                        this.homeOverlay.playCoinRewardAnimation(reward, prevCoins, () => {
                            this.uiManager.setCoins(newCoins);
                            this.shopOverlay.syncCoins();
                        });
                    }
                }, 0.24);
            };
            this.victoryUI.onReplayAllCallback = () => {
                SaveManager.clearBoardState();
                SaveManager.resetProgress();
                this.loadLevel(1, true);
            };

            const savedLevel = this.startLevelOverride > 0
                ? this.startLevelOverride
                : SaveManager.getCurrentLevel();
            const safeStart = Math.min(Math.max(1, savedLevel), this.totalLevels);
            this.loadLevel(safeStart);

            // Keep handoff cover on top, then smoothly dissolve straight into the ready level
            // (no card-deal entry animation on cold launch / kill & relaunch — only from Home -> Puzzle!)
            handoffNode.setSiblingIndex(this.node.children.length - 1);
            this.scheduleOnce(() => {
                if (!handoffNode.isValid) return;
                tween(handoffOp)
                    .to(0.28, { opacity: 0 }, { easing: 'sineOut' })
                    .call(() => {
                        if (handoffNode.isValid) handoffNode.destroy();
                    })
                    .start();
            }, 0.05);
        } catch (err) {
            error('[GameController] Failed to initialize game:', err);
        }
    }

    private loadLevel(levelNumber: number, forceFresh = false): void {
        const levelData = this.builder.getLevelData(levelNumber);
        if (!levelData) {
            this.uiManager.showToast(`Level ${levelNumber} not found`);
            return;
        }
        this.currentLevel = levelNumber;
        this.pendingFreshDealAnim = forceFresh && levelNumber > 1;
        this.victoryUI.hide();
        this.boardManager.startLevel(levelData, forceFresh);
    }

    private handleLevelWon(completedLevel: number): void {
        SaveManager.clearBoardState();
        if (completedLevel < this.totalLevels) {
            SaveManager.setCurrentLevel(completedLevel + 1);
        }
        this.victoryUI.node.setSiblingIndex(this.node.children.length - 1);
        this.victoryUI.show(completedLevel);
    }
}
