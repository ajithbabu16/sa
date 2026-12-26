import {
    _decorator,
    BlockInputEvents,
    Color,
    Component,
    Graphics,
    Label,
    Layers,
    Node,
    resources,
    Sprite,
    SpriteFrame,
    Tween,
    tween,
    UIOpacity,
    UITransform,
    Vec3,
    view,
} from 'cc';
import { SaveManager } from '../game/SaveManager';
import { SoundManager } from '../game/SoundManager';

const { ccclass, property } = _decorator;

const BASE_WIDTH = 1440;
const BASE_HEIGHT = 3200;
const OVERLAY_ALPHA = 153; // 60% opacity (0.60 * 255)

/**
 * Tactile bounce press animation for Settings popup buttons.
 */
export function settingsButtonPress(button: Node, onComplete?: () => void): void {
    if (!button || !button.isValid) {
        onComplete?.();
        return;
    }
    Tween.stopAllByTarget(button);
    tween(button)
        .to(0.06, { scale: new Vec3(0.90, 0.90, 1) }, { easing: 'quadOut' })
        .to(0.11, { scale: new Vec3(1.06, 1.06, 1) }, { easing: 'backOut' })
        .to(0.08, { scale: new Vec3(1, 1, 1) }, { easing: 'sineOut' })
        .call(() => onComplete?.())
        .start();
}

function attachButtonTapFeedback(button: Node, onTap: () => void): void {
    button.on(Node.EventType.TOUCH_START, () => {
        Tween.stopAllByTarget(button);
        tween(button).to(0.06, { scale: new Vec3(0.90, 0.90, 1) }, { easing: 'quadOut' }).start();
    });
    button.on(Node.EventType.TOUCH_CANCEL, () => {
        Tween.stopAllByTarget(button);
        tween(button).to(0.10, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
    });
    button.on(Node.EventType.TOUCH_END, () => {
        onTap();
    });
}

/**
 * Settings Popup using high-resolution transparent PNG sprites from
 * `assets/resources/ui/settings/` (zero Sprite/Graphics node conflicts).
 *
 * Hierarchy:
 * SettingsPopup
 * ├── DimBackground
 * └── SettingsPanel (Sprite: panel_bg.png)
 *     ├── BlueHeader
 *     │   ├── SettingsTitle
 *     │   └── CloseButton (Sprite: close_red.png)
 *     └── CreamPanel
 *         ├── MusicButton (Sprite: music_green / music_off)
 *         ├── SoundButton (Sprite: sound_green / sound_off)
 *         ├── HapticsButton (Sprite: haptics_green / haptics_off)
 *         ├── MusicLabel
 *         ├── SoundLabel
 *         ├── HapticsLabel
 *         ├── HomeButton (Sprite: home_blue.png)
 *         └── RestartButton (Sprite: restart_green.png)
 *             └── RestartText
 */
@ccclass('SettingsPopupLayout')
export class SettingsPopupLayout extends Component {
    @property(Node) dimBackground: Node | null = null;
    @property(Node) settingsPanel: Node | null = null;

    @property(Node) blueHeader: Node | null = null;
    @property(Node) settingsTitle: Node | null = null;
    @property(Node) closeButton: Node | null = null;

    @property(Node) creamPanel: Node | null = null;

    @property(Node) musicButton: Node | null = null;
    @property(Node) soundButton: Node | null = null;
    @property(Node) hapticsButton: Node | null = null;

    @property(Node) musicLabel: Node | null = null;
    @property(Node) soundLabel: Node | null = null;
    @property(Node) hapticsLabel: Node | null = null;

    @property(Node) homeButton: Node | null = null;
    @property(Node) restartButton: Node | null = null;

    public onMusicToggled: ((enabled: boolean) => void) | null = null;
    public onSoundToggled: ((enabled: boolean) => void) | null = null;
    public onHapticsToggled: ((enabled: boolean) => void) | null = null;
    public onHomeClicked: (() => void) | null = null;
    public onRestartTransitionStart: (() => void) | null = null;
    public onRestartClicked: (() => void) | null = null;

    private isHomeMode = false;

    private layoutScale = 1;
    private built = false;
    private isAnimating = false;

    private musicEnabled = true;
    private soundEnabled = true;
    private hapticsEnabled = true;

    private spriteFrames: Record<string, SpriteFrame> = {};
    private spritesStarted = false;

    private readonly handleResize = () => {
        if (this.isValid && this.built) {
            this.layoutPopup();
        }
    };

    onLoad() {
        this.preload();
        view.on('canvas-resize', this.handleResize, this);
    }

    /**
     * Pre-builds nodes and preloads all Settings PNG sprites while hidden so the
     * very first tap on the Settings gear icon animates smoothly with zero pop-in.
     */
    public preload(): void {
        this.musicEnabled = SaveManager.getMusicEnabled();
        this.soundEnabled = SaveManager.getSoundEnabled();
        this.hapticsEnabled = SaveManager.getHapticsEnabled();
        SoundManager.enabled = this.soundEnabled;
        SoundManager.setMusicEnabled(this.musicEnabled);

        this.ensureBuilt();
        this.layoutPopup();
        this.loadSettingsSprites();
    }

    onDestroy() {
        view.off('canvas-resize', this.handleResize, this);
        if (this.settingsPanel && this.settingsPanel.isValid) {
            Tween.stopAllByTarget(this.settingsPanel);
            const panelOp = this.settingsPanel.getComponent(UIOpacity);
            if (panelOp && panelOp.isValid) Tween.stopAllByTarget(panelOp);
        }
        if (this.dimBackground && this.dimBackground.isValid) {
            const op = this.dimBackground.getComponent(UIOpacity);
            if (op && op.isValid) Tween.stopAllByTarget(op);
        }
    }

    public ensureBuilt(): void {
        if (this.built) return;
        this.built = true;

        this.node.layer = Layers.Enum.UI_2D;
        if (!this.node.getComponent(UITransform)) {
            this.node.addComponent(UITransform).setContentSize(BASE_WIDTH, BASE_HEIGHT);
        }

        // 1. Full-screen dimmed backdrop (blocks input; does NOT dismiss on tap)
        if (!this.dimBackground) {
            const dim = new Node('DimBackground');
            dim.layer = Layers.Enum.UI_2D;
            dim.addComponent(UITransform).setContentSize(BASE_WIDTH + 600, BASE_HEIGHT + 600);
            dim.addComponent(BlockInputEvents);
            const dimOp = dim.addComponent(UIOpacity);
            dimOp.opacity = 255;
            dim.addComponent(Graphics);
            this.node.addChild(dim);
            this.dimBackground = dim;
        }

        // 2. Main centered SettingsPanel container (Sprite-only: panel_bg.png)
        if (!this.settingsPanel) {
            const panel = new Node('SettingsPanel');
            panel.layer = Layers.Enum.UI_2D;
            panel.addComponent(UITransform).setContentSize(1120, 1120);
            panel.addComponent(BlockInputEvents);
            panel.addComponent(UIOpacity).opacity = 255;
            const sp = panel.addComponent(Sprite);
            sp.sizeMode = Sprite.SizeMode.CUSTOM;
            this.node.addChild(panel);
            this.settingsPanel = panel;
        }

        // 3. BlueHeader (container relative to SettingsPanel)
        if (!this.blueHeader) {
            const header = new Node('BlueHeader');
            header.layer = Layers.Enum.UI_2D;
            header.addComponent(UITransform).setContentSize(1040, 260);
            this.settingsPanel.addChild(header);
            this.blueHeader = header;
        }

        // 4. SettingsTitle
        if (!this.settingsTitle) {
            const titleNode = new Node('SettingsTitle');
            titleNode.layer = Layers.Enum.UI_2D;
            titleNode.addComponent(UITransform).setContentSize(520, 128);
            const lbl = titleNode.addComponent(Label);
            lbl.string = 'Settings';
            lbl.fontSize = 92;
            lbl.lineHeight = 104;
            lbl.isBold = true;
            lbl.horizontalAlign = Label.HorizontalAlign.CENTER;
            lbl.verticalAlign = Label.VerticalAlign.CENTER;
            lbl.color = new Color(255, 245, 224, 255);
            lbl.enableOutline = true;
            lbl.outlineColor = new Color(24, 46, 126, 255);
            lbl.outlineWidth = 9;
            lbl.enableShadow = true;
            lbl.shadowColor = new Color(10, 26, 86, 180);
            lbl.shadowOffset.set(0, -6);
            lbl.shadowBlur = 3;
            this.blueHeader.addChild(titleNode);
            this.settingsTitle = titleNode;
        }

        // 5. CloseButton (Sprite-only: close_red.png)
        if (!this.closeButton) {
            const closeBtn = this.createSpriteNode('CloseButton', 178, 178);
            attachButtonTapFeedback(closeBtn, () => {
                if (this.isAnimating) return;
                SoundManager.playCardLift();
                settingsButtonPress(closeBtn);
                this.closePopup();
            });
            this.blueHeader.addChild(closeBtn);
            this.closeButton = closeBtn;
        }

        // 6. CreamPanel (container relative to SettingsPanel)
        if (!this.creamPanel) {
            const cream = new Node('CreamPanel');
            cream.layer = Layers.Enum.UI_2D;
            cream.addComponent(UITransform).setContentSize(950, 770);
            this.settingsPanel.addChild(cream);
            this.creamPanel = cream;
        }

        // 7. Three circular green toggle buttons + labels (Sprite-only)
        if (!this.musicButton) {
            const btn = this.createSpriteNode('MusicButton', 264, 264);
            attachButtonTapFeedback(btn, () => {
                this.musicEnabled = !this.musicEnabled;
                SaveManager.setMusicEnabled(this.musicEnabled);
                SoundManager.setMusicEnabled(this.musicEnabled);
                this.refreshToggleVisuals();
                SoundManager.playCardLift();
                settingsButtonPress(btn);
                this.onMusicToggled?.(this.musicEnabled);
            });
            this.creamPanel.addChild(btn);
            this.musicButton = btn;
        }

        if (!this.soundButton) {
            const btn = this.createSpriteNode('SoundButton', 264, 264);
            attachButtonTapFeedback(btn, () => {
                this.soundEnabled = !this.soundEnabled;
                SaveManager.setSoundEnabled(this.soundEnabled);
                SoundManager.enabled = this.soundEnabled;
                this.refreshToggleVisuals();
                if (this.soundEnabled) {
                    SoundManager.playCardLift();
                }
                settingsButtonPress(btn);
                this.onSoundToggled?.(this.soundEnabled);
            });
            this.creamPanel.addChild(btn);
            this.soundButton = btn;
        }

        if (!this.hapticsButton) {
            const btn = this.createSpriteNode('HapticsButton', 264, 264);
            attachButtonTapFeedback(btn, () => {
                this.hapticsEnabled = !this.hapticsEnabled;
                SaveManager.setHapticsEnabled(this.hapticsEnabled);
                this.refreshToggleVisuals();
                SoundManager.playCardLift();
                settingsButtonPress(btn);
                this.onHapticsToggled?.(this.hapticsEnabled);
            });
            this.creamPanel.addChild(btn);
            this.hapticsButton = btn;
        }

        if (!this.musicLabel) {
            this.musicLabel = this.createBrownLabel('MusicLabel', 'Music', 200, 66);
            this.creamPanel.addChild(this.musicLabel);
        }
        if (!this.soundLabel) {
            this.soundLabel = this.createBrownLabel('SoundLabel', 'Sound', 200, 66);
            this.creamPanel.addChild(this.soundLabel);
        }
        if (!this.hapticsLabel) {
            this.hapticsLabel = this.createBrownLabel('HapticsLabel', 'Haptics', 220, 66);
            this.creamPanel.addChild(this.hapticsLabel);
        }

        // 8. Home button (Sprite-only: home_blue.png) — redirects to Home screen
        if (!this.homeButton) {
            const home = this.createSpriteNode('HomeButton', 288, 242);
            attachButtonTapFeedback(home, () => {
                if (this.isAnimating) return;
                SoundManager.playCardLift();
                settingsButtonPress(home, () => {
                    this.closePopup(() => {
                        this.onHomeClicked?.();
                    });
                });
            });
            this.creamPanel.addChild(home);
            this.homeButton = home;
        }

        // 9. Restart button (Sprite-only: restart_green.png + Label) — no restart per spec
        if (!this.restartButton) {
            const restart = this.createSpriteNode('RestartButton', 660, 242);
            const rLabelNode = new Node('RestartText');
            rLabelNode.layer = Layers.Enum.UI_2D;
            rLabelNode.setPosition(0, 6, 1);
            rLabelNode.addComponent(UITransform).setContentSize(540, 120);
            const rLbl = rLabelNode.addComponent(Label);
            rLbl.string = 'Restart';
            rLbl.fontSize = 78;
            rLbl.lineHeight = 88;
            rLbl.isBold = true;
            rLbl.horizontalAlign = Label.HorizontalAlign.CENTER;
            rLbl.verticalAlign = Label.VerticalAlign.CENTER;
            rLbl.color = Color.WHITE;
            rLbl.enableOutline = true;
            rLbl.outlineColor = new Color(26, 114, 0, 255);
            rLbl.outlineWidth = 8;
            rLbl.enableShadow = true;
            rLbl.shadowColor = new Color(16, 82, 0, 180);
            rLbl.shadowOffset.set(0, -5);
            rLbl.shadowBlur = 2;
            restart.addChild(rLabelNode);

            attachButtonTapFeedback(restart, () => {
                if (this.isAnimating) return;
                SoundManager.playCardLift();
                settingsButtonPress(restart, () => {
                    this.onRestartTransitionStart?.();
                    this.closePopup(() => {
                        this.onRestartClicked?.();
                    });
                });
            });
            this.creamPanel.addChild(restart);
            this.restartButton = restart;
        }
    }

    private loadSettingsSprites(): void {
        if (this.spritesStarted) return;
        this.spritesStarted = true;
        const names = [
            'panel_bg',
            'close_red',
            'music_green',
            'music_off',
            'sound_green',
            'sound_off',
            'haptics_green',
            'haptics_off',
            'home_blue',
            'restart_green',
        ];
        for (const name of names) {
            resources.load(`ui/settings/${name}/spriteFrame`, SpriteFrame, (err, sf) => {
                if (!this.isValid || err || !sf) {
                    return;
                }
                this.spriteFrames[name] = sf;
                this.applyLoadedSprites();
            });
        }
    }

    private applySprite(node: Node | null, name: string): void {
        if (!node || !node.isValid) return;
        const sf = this.spriteFrames[name];
        if (!sf) return;
        const sp = node.getComponent(Sprite);
        if (sp && sp.isValid) {
            sp.spriteFrame = sf;
        }
    }

    private applyLoadedSprites(): void {
        this.applySprite(this.settingsPanel, 'panel_bg');
        this.applySprite(this.closeButton, 'close_red');
        this.applySprite(this.homeButton, 'home_blue');
        this.applySprite(this.restartButton, 'restart_green');
        this.refreshToggleVisuals();
    }

    private refreshToggleVisuals(): void {
        this.applySprite(this.musicButton, this.musicEnabled ? 'music_green' : 'music_off');
        this.applySprite(this.soundButton, this.soundEnabled ? 'sound_green' : 'sound_off');
        this.applySprite(this.hapticsButton, this.hapticsEnabled ? 'haptics_green' : 'haptics_off');
    }

    public layoutPopup() {
        if (!this.isValid) return;
        const visible = view.getVisibleSize();

        this.layoutScale = Math.min(
            visible.width / BASE_WIDTH,
            visible.height / BASE_HEIGHT
        );

        if (this.settingsPanel && this.settingsPanel.isValid) {
            this.settingsPanel.getComponent(UITransform)?.setContentSize(1120, 1120);
            this.settingsPanel.setPosition(0, 145 * this.layoutScale, 0);
            if (!this.isAnimating) {
                this.settingsPanel.setScale(this.layoutScale, this.layoutScale, 1);
            }
        }
        if (this.blueHeader && this.blueHeader.isValid) {
            this.blueHeader.getComponent(UITransform)?.setContentSize(1040, 260);
            this.blueHeader.setPosition(0, 390, 2);
        }
        if (this.settingsTitle && this.settingsTitle.isValid) {
            this.settingsTitle.getComponent(UITransform)?.setContentSize(520, 128);
            this.settingsTitle.setPosition(0, 16, 1);
        }
        if (this.closeButton && this.closeButton.isValid) {
            this.closeButton.getComponent(UITransform)?.setContentSize(178, 178);
            this.closeButton.setPosition(444, 62, 4);
        }
        if (this.creamPanel && this.creamPanel.isValid) {
            this.creamPanel.getComponent(UITransform)?.setContentSize(950, 770);
            this.creamPanel.setPosition(0, -78, 1);
        }
        if (this.musicButton && this.musicButton.isValid) {
            this.musicButton.getComponent(UITransform)?.setContentSize(264, 264);
            this.musicButton.setPosition(-276, 160, 2);
        }
        if (this.soundButton && this.soundButton.isValid) {
            this.soundButton.getComponent(UITransform)?.setContentSize(264, 264);
            this.soundButton.setPosition(0, 160, 2);
        }
        if (this.hapticsButton && this.hapticsButton.isValid) {
            this.hapticsButton.getComponent(UITransform)?.setContentSize(264, 264);
            this.hapticsButton.setPosition(276, 160, 2);
        }
        if (this.musicLabel && this.musicLabel.isValid) {
            this.musicLabel.getComponent(UITransform)?.setContentSize(200, 66);
            this.musicLabel.setPosition(-276, 4, 2);
        }
        if (this.soundLabel && this.soundLabel.isValid) {
            this.soundLabel.getComponent(UITransform)?.setContentSize(200, 66);
            this.soundLabel.setPosition(0, 4, 2);
        }
        if (this.hapticsLabel && this.hapticsLabel.isValid) {
            this.hapticsLabel.getComponent(UITransform)?.setContentSize(220, 66);
            this.hapticsLabel.setPosition(276, 4, 2);
        }
        if (this.homeButton && this.homeButton.isValid) {
            this.homeButton.getComponent(UITransform)?.setContentSize(288, 242);
            this.homeButton.setPosition(-302, -220, 2);
        }
        if (this.restartButton && this.restartButton.isValid) {
            this.restartButton.getComponent(UITransform)?.setContentSize(660, 242);
            this.restartButton.setPosition(148, -220, 2);
        }

        this.updateOverlay();
    }

    private updateOverlay() {
        if (!this.dimBackground || !this.dimBackground.isValid) return;
        const visible = view.getVisibleSize();
        const w = Math.max(visible.width, BASE_WIDTH) + 400;
        const h = Math.max(visible.height, BASE_HEIGHT) + 400;

        this.dimBackground.getComponent(UITransform)?.setContentSize(w, h);

        const g = this.dimBackground.getComponent(Graphics);
        if (g && g.isValid) {
            g.clear();
            g.fillColor = new Color(0, 0, 0, OVERLAY_ALPHA);
            g.rect(-w * 0.5, -h * 0.5, w, h);
            g.fill();
        }

        if (!this.dimBackground.getComponent(UIOpacity)) {
            this.dimBackground.addComponent(UIOpacity).opacity = 0;
        }
    }

    public setHomeMode(isHome: boolean): void {
        this.isHomeMode = isHome;
        if (this.homeButton && this.homeButton.isValid) {
            this.homeButton.active = !isHome;
        }
        if (this.restartButton && this.restartButton.isValid) {
            this.restartButton.active = !isHome;
        }
    }

    public openPopup() {
        if (this.isAnimating || this.node.active) return;

        this.ensureBuilt();
        this.loadSettingsSprites();
        this.layoutPopup();
        this.applyLoadedSprites();
        this.setHomeMode(this.isHomeMode);

        if (this.node.parent) {
            this.node.setSiblingIndex(this.node.parent.children.length - 1);
        }

        // Prepare initial hidden state BEFORE activating node (eliminates 1-frame flash/glitch!)
        let dimOp: UIOpacity | null = null;
        if (this.dimBackground && this.dimBackground.isValid) {
            dimOp = this.dimBackground.getComponent(UIOpacity);
            if (!dimOp) dimOp = this.dimBackground.addComponent(UIOpacity);
            Tween.stopAllByTarget(dimOp);
            dimOp.opacity = 0;
        }

        let panelOp: UIOpacity | null = null;
        const targetScale = this.layoutScale;
        if (this.settingsPanel && this.settingsPanel.isValid) {
            panelOp = this.settingsPanel.getComponent(UIOpacity);
            if (!panelOp) panelOp = this.settingsPanel.addComponent(UIOpacity);
            Tween.stopAllByTarget(panelOp);
            panelOp.opacity = 0;

            Tween.stopAllByTarget(this.settingsPanel);
            this.settingsPanel.setScale(targetScale * 0.88, targetScale * 0.88, 1);
        }

        if (this.closeButton && this.closeButton.isValid) {
            Tween.stopAllByTarget(this.closeButton);
            this.closeButton.setScale(1, 1, 1);
        }

        this.isAnimating = true;
        this.node.active = true;

        const openDuration = 0.24;
        if (dimOp && dimOp.isValid) {
            tween(dimOp)
                .to(0.20, { opacity: 255 }, { easing: 'sineOut' })
                .start();
        }

        if (!this.settingsPanel || !this.settingsPanel.isValid) {
            this.isAnimating = false;
            return;
        }

        if (panelOp && panelOp.isValid) {
            tween(panelOp)
                .to(0.18, { opacity: 255 }, { easing: 'sineOut' })
                .start();
        }

        tween(this.settingsPanel)
            .to(openDuration, { scale: new Vec3(targetScale, targetScale, 1) }, { easing: 'backOut' })
            .call(() => {
                if (this.isValid) {
                    this.isAnimating = false;
                }
            })
            .start();
    }

    public closePopup(onClosed?: () => void) {
        if (!this.node.active || this.isAnimating) return;
        this.isAnimating = true;

        const fadeDuration = 0.24;

        if (this.closeButton && this.closeButton.isValid) {
            Tween.stopAllByTarget(this.closeButton);
        }

        if (this.dimBackground && this.dimBackground.isValid) {
            const dimOp = this.dimBackground.getComponent(UIOpacity);
            if (dimOp && dimOp.isValid) {
                Tween.stopAllByTarget(dimOp);
                tween(dimOp)
                    .to(fadeDuration, { opacity: 0 }, { easing: 'sineInOut' })
                    .start();
            }
        }

        if (!this.settingsPanel || !this.settingsPanel.isValid) {
            this.isAnimating = false;
            this.node.active = false;
            onClosed?.();
            return;
        }

        let panelOp = this.settingsPanel.getComponent(UIOpacity);
        if (!panelOp) panelOp = this.settingsPanel.addComponent(UIOpacity);
        Tween.stopAllByTarget(panelOp);
        tween(panelOp)
            .to(fadeDuration, { opacity: 0 }, { easing: 'sineInOut' })
            .start();

        const targetScale = this.layoutScale;
        Tween.stopAllByTarget(this.settingsPanel);
        tween(this.settingsPanel)
            .to(fadeDuration, { scale: new Vec3(targetScale * 0.92, targetScale * 0.92, 1) }, { easing: 'sineInOut' })
            .call(() => {
                if (!this.isValid) return;
                if (this.closeButton && this.closeButton.isValid) {
                    this.closeButton.setScale(1, 1, 1);
                }
                this.isAnimating = false;
                this.node.active = false;
                onClosed?.();
            })
            .start();
    }

    private createSpriteNode(name: string, w: number, h: number): Node {
        const node = new Node(name);
        node.layer = Layers.Enum.UI_2D;
        node.addComponent(UITransform).setContentSize(w, h);
        node.addComponent(UIOpacity).opacity = 255;
        const sp = node.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        return node;
    }

    private createBrownLabel(name: string, text: string, w: number, h: number): Node {
        const node = new Node(name);
        node.layer = Layers.Enum.UI_2D;
        node.addComponent(UITransform).setContentSize(w, h);
        const lbl = node.addComponent(Label);
        lbl.string = text;
        lbl.fontSize = 46;
        lbl.lineHeight = 56;
        lbl.isBold = true;
        lbl.horizontalAlign = Label.HorizontalAlign.CENTER;
        lbl.verticalAlign = Label.VerticalAlign.CENTER;
        lbl.color = new Color(138, 82, 28, 255);
        return node;
    }
}
