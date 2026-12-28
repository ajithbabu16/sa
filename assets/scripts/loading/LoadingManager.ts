import {
    _decorator,
    CCString,
    Color,
    Component,
    director,
    error,
    game,
    Graphics,
    Label,
    native,
    Node,
    profiler,
    ProgressBar,
    resources,
    Sprite,
    SpriteFrame,
    sys,
    tween,
    UIOpacity,
    UITransform,
    Vec2,
    Vec3,
    view,
    warn,
} from 'cc';

import { SaveManager } from '../game/SaveManager';
import { SoundManager } from '../game/SoundManager';

const { ccclass, property } = _decorator;

/**
 * Manages the Solitaire Associations - Journey loading screen:
 * - Preserves full-screen portrait background aspect ratio (cover scaling) with subtle settle animation.
 * - Anchors LoadingText and sleek pill ProgressBar cleanly near the bottom (inside safe area), NEVER in the middle.
 * - Renders crisp rounded yellow/gold border, rich dark emerald track, and vibrant lime-green fill with gloss.
 * - Tracks 100% real resource-loading progress from Cocos Creator callbacks (no fake timers or random increments).
 * - Smoothly animates fill, ellipsis text, and completion pulse before transitioning to LandingScene.
 */
@ccclass('LoadingManager')
export class LoadingManager extends Component {
    @property({ type: Sprite, tooltip: 'Full-screen background artwork sprite.' })
    public backgroundSprite: Sprite | null = null;

    @property({ type: Node, tooltip: 'Container node holding LoadingText and ProgressBar.' })
    public loadingUI: Node | null = null;

    @property({ type: Label, tooltip: 'Loading... text label.' })
    public loadingLabel: Label | null = null;

    @property({ type: Node, tooltip: 'Root node of the progress bar.' })
    public progressBarNode: Node | null = null;

    @property({ type: ProgressBar, tooltip: 'Optional Cocos ProgressBar component kept in sync.' })
    public progressBar: ProgressBar | null = null;

    @property({ type: Graphics, tooltip: 'Graphics component for the rounded gold border & dark green track.' })
    public barBackgroundGraphics: Graphics | null = null;

    @property({ type: Graphics, tooltip: 'Graphics component for the rounded bright green fill.' })
    public barFillGraphics: Graphics | null = null;

    @property({ type: Label, tooltip: 'Centered percentage label inside the progress bar.' })
    public percentageLabel: Label | null = null;

    @property({ tooltip: 'Target scene name to preload and open after loading completes.' })
    public nextSceneName: string = 'GameScene';

    @property({
        type: [CCString],
        tooltip: 'Optional directories inside assets/resources/ to preload alongside the scene.',
    })
    public preloadResourceDirs: string[] = ['branding', 'levels', 'outro', 'ui', 'audio'];

    // Sleek reference-matched pill bar proportions (1440 x 3200 portrait canvas)
    @property({ tooltip: 'Progress bar total width in design pixels.' })
    public barWidth: number = 1040;

    @property({ tooltip: 'Progress bar total height in design pixels.' })
    public barHeight: number = 72;

    @property({ tooltip: 'Outer gold border stroke width.' })
    public borderWidth: number = 6;

    @property({ tooltip: 'Outer rounded corner radius.' })
    public cornerRadius: number = 36;

    @property({ tooltip: 'Padding between outer border and inner green fill.' })
    public fillPadding: number = 4;

    @property({ tooltip: 'Visual catch-up speed (progress units per second).' })
    public smoothSpeed: number = 2.6;

    @property({ tooltip: 'Brief pause at 100% so the user sees the completed bar before transitioning.' })
    public completeDelaySeconds: number = 0.35;

    @property({ tooltip: 'Show the splash background + centered app icon on launch (works in Preview and Android).' })
    public showInGameSplash: boolean = true;

    @property({ tooltip: 'How long (seconds) the splash screen stays visible before fading into the loading screen.' })
    public splashHoldSeconds: number = 2.0;

    @property({ tooltip: 'Smooth loading screen duration (seconds) for the progress bar to fill from 0% to 100%.' })
    public loadingDurationSeconds: number = 8.0;

    // Exact reference color palette
    private readonly colorGoldBorder = new Color(245, 213, 71, 255);      // #F5D547
    private readonly colorDarkGreenBg = new Color(13, 106, 41, 250);      // #0D6A29
    private readonly colorBrightGreenFill = new Color(33, 223, 58, 255);  // #21DF3A
    private readonly colorFillHighlight = new Color(138, 255, 146, 125);  // Subtle glossy highlight
    private readonly colorShadow = new Color(8, 28, 12, 235);

    // Loading state
    private targetProgress: number = 0;
    private displayedProgress: number = 0;
    private sceneProgress: number = 0;
    private dirProgressMap: Map<string, number> = new Map();

    private sceneLoaded: boolean = false;
    private pendingDirs: number = 0;
    private hasError: boolean = false;
    private isCompleting: boolean = false;
    private isTransitioning: boolean = false;
    private splashFinished: boolean = false;
    private loadingBarStarted: boolean = false;
    private loadingElapsed: number = 0;
    private splashOverlayNode: Node | null = null;
    private lastRenderedPercent: number = -1;
    private lastRenderedFillRatio: number = -1;

    // Subtle visual-only ellipsis animation (does not affect progress %)
    private dotTimer: number = 0;
    private dotCount: number = 1;

    private readonly sceneWeight: number = 0.65;
    private readonly resourceWeight: number = 0.35;

    private onResizeBound: (() => void) | null = null;
    private targetUiPosY: number = -1230;

    protected onLoad(): void {
        try {
            profiler?.hideStats?.();
        } catch {
            // ignore when profiler is uninitialized in preview
        }
        game.frameRate = 60;
        this.resolveNodeReferences();
        this.ensureBackgroundSpriteFrame();
        this.styleLabels();
        this.positionLoadingUIAtBottom();
        this.drawBarBackground();

        this.targetProgress = 0;
        this.displayedProgress = 0;
        this.sceneProgress = 0;
        this.sceneLoaded = false;
        this.hasError = false;
        this.isCompleting = false;
        this.isTransitioning = false;
        this.loadingBarStarted = false;
        this.loadingElapsed = 0;
        this.lastRenderedPercent = -1;
        this.lastRenderedFillRatio = -1;
        this.dotTimer = 0;
        this.dotCount = 1;

        this.applyProgressVisuals(0);
        // Hide loading bar & text until Splash finishes so nothing flashes before/during Splash
        if (this.showInGameSplash && !sys.isNative && this.loadingUI) {
            const uiOp = this.loadingUI.getComponent(UIOpacity) || this.loadingUI.addComponent(UIOpacity);
            uiOp.opacity = 0;
        }
        this.onResizeBound = () => {
            this.updateBackgroundScale();
            this.positionLoadingUIAtBottom();
        };
        view.on('canvas-resize', this.onResizeBound);
    }

    protected start(): void {
        // Start looping background music by default from LoadingScreen onwards
        // (persists seamlessly across LoadingScene -> GameScene!)
        SoundManager.enabled = SaveManager.getSoundEnabled();
        SoundManager.musicEnabled = SaveManager.getMusicEnabled();
        SoundManager.preload(this.node);
        this.node.on(Node.EventType.TOUCH_START, () => SoundManager.unlockAudioOnGesture(), this);

        this.updateBackgroundScale();
        this.positionLoadingUIAtBottom();
        // Dismiss Android native launch_splash overlay cleanly after LoadingScene renders its first frame
        if (sys.isNative && sys.os === sys.OS.ANDROID) {
            this.scheduleOnce(() => {
                try {
                    native.reflection.callStaticMethod('com/cocos/game/AppActivity', 'hideNativeSplash', '()V');
                } catch {
                    // ignore on non-Android or preview
                }
            }, 0.04);
        }
        // On Android/iOS native, the OS already renders launch_splash.xml (splash_bg + splash_logo).
        // Skip the duplicate in-game splash on native so OS Splash -> LoadingScreen has ZERO gap!
        if (this.showInGameSplash && !sys.isNative) {
            this.splashFinished = false;
            this.loadingBarStarted = false;
            this.showWhiteSplashOverlay();
        } else {
            this.splashFinished = true;
            this.loadingBarStarted = true;
            this.playEntranceAnimation();
        }
        this.beginRealPreloading();
    }

    protected onDestroy(): void {
        if (this.onResizeBound) {
            view.off('canvas-resize', this.onResizeBound);
            this.onResizeBound = null;
        }
        if (this.backgroundSprite) {
            tween(this.backgroundSprite.node).stop();
        }
        if (this.loadingUI) {
            tween(this.loadingUI).stop();
        }
        if (this.progressBarNode) {
            tween(this.progressBarNode).stop();
        }
        if (this.splashOverlayNode && this.splashOverlayNode.isValid) {
            tween(this.splashOverlayNode).stop();
        }
    }

    /**
     * Renders a full-screen splash overlay using splash_bg.png with the centered rounded app icon.
     * Holds for splashHoldSeconds (2.0s), then smoothly cross-fades out to reveal the loading screen.
     */
    private showWhiteSplashOverlay(): void {
        const canvas = this.node.name === 'Canvas'
            ? this.node
            : director.getScene()?.getChildByName('Canvas') ?? this.node;

        const visibleSize = view.getVisibleSize();
        const w = visibleSize.width > 100 ? visibleSize.width : 1440;
        const h = visibleSize.height > 100 ? visibleSize.height : 3200;

        const overlay = new Node('SplashOverlay');
        overlay.layer = canvas.layer;
        const overlayUT = overlay.addComponent(UITransform);
        overlayUT.setContentSize(w + 20, h + 20);
        const overlayOpacity = overlay.addComponent(UIOpacity);
        overlayOpacity.opacity = 255;

        // Deep neutral dark backing while splash_bg loads (never bright blue!)
        const bgFallback = overlay.addComponent(Graphics);
        bgFallback.fillColor = new Color(16, 24, 42, 255);
        bgFallback.rect(-(w + 20) * 0.5, -(h + 20) * 0.5, w + 20, h + 20);
        bgFallback.fill();

        // Pre-warm loading_screen.png in background right away so Splash -> Loading NEVER flashes blue!
        if (this.backgroundSprite && !this.backgroundSprite.spriteFrame) {
            resources.load('branding/loading_screen/spriteFrame', SpriteFrame, (_e, sf) => {
                if (sf && this.backgroundSprite && this.backgroundSprite.isValid) {
                    this.backgroundSprite.spriteFrame = sf;
                    this.updateBackgroundScale();
                }
            });
        }

        // Full-screen splash background artwork (apply synchronously if cached so Frame 0 is instant!)
        const bgNode = new Node('SplashBackground');
        bgNode.layer = canvas.layer;
        const bgUT = bgNode.addComponent(UITransform);
        bgUT.setContentSize(w, h);
        const bgSprite = bgNode.addComponent(Sprite);
        bgSprite.sizeMode = Sprite.SizeMode.CUSTOM;
        overlay.addChild(bgNode);

        const applySplashBg = (sf: SpriteFrame) => {
            if (!bgSprite.isValid) return;
            bgSprite.spriteFrame = sf;
            const rect = sf.rect;
            if (rect.width > 0 && rect.height > 0) {
                const coverScale = Math.max(w / rect.width, h / rect.height);
                bgUT.setContentSize(rect.width * coverScale, rect.height * coverScale);
            }
        };
        const cachedSplash = resources.get('branding/splash_bg/spriteFrame', SpriteFrame);
        if (cachedSplash) {
            applySplashBg(cachedSplash);
        } else {
            resources.load('branding/splash_bg/spriteFrame', SpriteFrame, (err, sf) => {
                if (!err && sf) applySplashBg(sf);
            });
        }

        // Centered rounded app icon
        const iconNode = new Node('SplashIcon');
        iconNode.layer = canvas.layer;
        const iconSize = Math.min(w, h) * 0.36;
        const iconUT = iconNode.addComponent(UITransform);
        iconUT.setContentSize(iconSize, iconSize);
        const iconSprite = iconNode.addComponent(Sprite);
        iconSprite.sizeMode = Sprite.SizeMode.CUSTOM;
        overlay.addChild(iconNode);

        canvas.addChild(overlay);
        overlay.setSiblingIndex(canvas.children.length - 1);
        this.splashOverlayNode = overlay;

        iconNode.setScale(0.78, 0.78, 1);

        const animateIcon = (sf: SpriteFrame) => {
            if (!iconSprite.isValid) {
                return;
            }
            iconSprite.spriteFrame = sf;
            iconUT.setContentSize(iconSize, iconSize);
            tween(iconNode)
                .to(0.42, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' })
                .to(0.75, { scale: new Vec3(1.04, 1.04, 1) }, { easing: 'sineInOut' })
                .to(0.75, { scale: new Vec3(1, 1, 1) }, { easing: 'sineInOut' })
                .start();
        };

        resources.load('branding/splash_icon/spriteFrame', SpriteFrame, (err, sf) => {
            if (!err && sf) {
                animateIcon(sf);
            } else {
                resources.load('branding/app_icon/spriteFrame', SpriteFrame, (err2, sf2) => {
                    if (!err2 && sf2) {
                        animateIcon(sf2);
                    }
                });
            }
        });

        // Hold splash screen for splashHoldSeconds (2.0s), then cross-fade smoothly out.
        // Wait briefly if loading_screen background sprite hasn't finished decoding so there is zero blue flash!
        this.scheduleOnce(() => {
            const beginFade = () => {
                this.loadingBarStarted = true;
                this.loadingElapsed = 0;
                this.playEntranceAnimation();
                tween(overlayOpacity)
                    .to(0.38, { opacity: 0 }, { easing: 'quadOut' })
                    .call(() => {
                        this.splashFinished = true;
                        if (overlay.isValid) {
                            overlay.destroy();
                        }
                        this.splashOverlayNode = null;
                    })
                    .start();
            };

            if (this.backgroundSprite && !this.backgroundSprite.spriteFrame) {
                resources.load('branding/loading_screen/spriteFrame', SpriteFrame, (_e, sf) => {
                    if (sf && this.backgroundSprite && this.backgroundSprite.isValid) {
                        this.backgroundSprite.spriteFrame = sf;
                        this.updateBackgroundScale();
                    }
                    beginFade();
                });
            } else {
                beginFade();
            }
        }, Math.max(0.5, this.splashHoldSeconds));
    }

    protected update(dt: number): void {
        if (this.isTransitioning || this.hasError) {
            return;
        }

        const safeDt = Math.max(dt, 0);

        // Animate "Loading." -> "Loading.." -> "Loading..." while loading
        if (!this.isCompleting && this.loadingLabel) {
            this.dotTimer += safeDt;
            if (this.dotTimer >= 0.42) {
                this.dotTimer = 0;
                this.dotCount = (this.dotCount % 3) + 1;
                this.loadingLabel.string = `Loading${'.'.repeat(this.dotCount)}`;
            }
        }

        // Progress bar starts smoothly after the 2s splash screen fades out.
        if (!this.loadingBarStarted) {
            return;
        }

        // Advance paced 8s timeline capped strictly by actual resource-loading progress.
        const duration = Math.max(0.5, this.loadingDurationSeconds);
        this.loadingElapsed = Math.min(duration, this.loadingElapsed + safeDt);
        const timeProgress = this.clamp01(this.loadingElapsed / duration);
        const effectiveTarget = Math.min(this.targetProgress, timeProgress);

        // Smoothly advance displayed progress monotonically toward effectiveTarget, never exceeding actual load.
        if (this.displayedProgress < effectiveTarget) {
            const step = safeDt * this.smoothSpeed;
            this.displayedProgress = Math.min(effectiveTarget, this.displayedProgress + step);
            this.applyProgressVisuals(this.displayedProgress);
        }

        const allDone = this.sceneLoaded && this.pendingDirs <= 0;
        const durationDone = this.loadingElapsed >= duration;
        if (!this.isCompleting && allDone && durationDone && this.splashFinished && this.displayedProgress >= 0.999) {
            this.isCompleting = true;
            this.displayedProgress = 1;
            this.applyProgressVisuals(1);
            if (this.loadingLabel) {
                this.loadingLabel.string = 'Loading...';
            }
            this.playCompleteAnimationAndTransition();
        }
    }

    /**
     * Smooth mobile-game entrance animation for background & bottom LoadingUI.
     */
    private playEntranceAnimation(): void {
        if (this.backgroundSprite) {
            const bgNode = this.backgroundSprite.node;
            bgNode.setScale(1.04, 1.04, 1);
            tween(bgNode)
                .to(0.65, { scale: new Vec3(1, 1, 1) }, { easing: 'cubicOut' })
                .start();
        }

        if (this.loadingUI) {
            let uiOpacity = this.loadingUI.getComponent(UIOpacity);
            if (!uiOpacity) {
                uiOpacity = this.loadingUI.addComponent(UIOpacity);
            }
            uiOpacity.opacity = 0;
            this.loadingUI.setPosition(0, this.targetUiPosY - 40, 0);

            tween(uiOpacity)
                .to(0.38, { opacity: 255 }, { easing: 'quadOut' })
                .start();
            tween(this.loadingUI)
                .to(0.45, { position: new Vec3(0, this.targetUiPosY, 0) }, { easing: 'cubicOut' })
                .start();
        }
    }

    /**
     * Celebratory bar pulse at 100%, then smooth fade-out into LandingScene.
     */
    private playCompleteAnimationAndTransition(): void {
        const uiOpacity = this.loadingUI?.getComponent(UIOpacity);
        if (this.progressBarNode) {
            tween(this.progressBarNode)
                .to(0.12, { scale: new Vec3(1.045, 1.08, 1) }, { easing: 'quadOut' })
                .to(0.14, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' })
                .call(() => {
                    if (uiOpacity) {
                        tween(uiOpacity)
                            .to(Math.max(0.12, this.completeDelaySeconds * 0.6), { opacity: 0 }, { easing: 'quadIn' })
                            .call(() => this.transitionToNextScene())
                            .start();
                    } else {
                        this.scheduleOnce(() => this.transitionToNextScene(), Math.max(0.1, this.completeDelaySeconds));
                    }
                })
                .start();
        } else {
            this.scheduleOnce(() => this.transitionToNextScene(), this.completeDelaySeconds);
        }
    }

    /**
     * Resolves expected child nodes from the Canvas hierarchy if not manually wired in the Inspector.
     */
    private resolveNodeReferences(): void {
        const canvas = this.node.name === 'Canvas'
            ? this.node
            : director.getScene()?.getChildByName('Canvas') ?? this.node;

        if (!this.backgroundSprite) {
            this.backgroundSprite = canvas.getChildByName('Background')?.getComponent(Sprite) ?? null;
        }
        if (!this.loadingUI) {
            this.loadingUI = canvas.getChildByName('LoadingUI') ?? null;
        }
        if (!this.loadingLabel && this.loadingUI) {
            this.loadingLabel = this.loadingUI.getChildByName('LoadingText')?.getComponent(Label) ?? null;
        }
        if (!this.progressBarNode && this.loadingUI) {
            this.progressBarNode = this.loadingUI.getChildByName('ProgressBar') ?? null;
        }
        if (this.progressBarNode) {
            if (!this.progressBar) {
                this.progressBar = this.progressBarNode.getComponent(ProgressBar) ?? null;
            }
            if (!this.barBackgroundGraphics) {
                this.barBackgroundGraphics =
                    this.progressBarNode.getChildByName('BarBackground')?.getComponent(Graphics) ?? null;
            }
            if (!this.barFillGraphics) {
                this.barFillGraphics =
                    this.progressBarNode.getChildByName('BarFill')?.getComponent(Graphics) ?? null;
            }
            if (!this.percentageLabel) {
                this.percentageLabel =
                    this.progressBarNode.getChildByName('PercentageLabel')?.getComponent(Label) ?? null;
            }
        }
    }

    /**
     * Loads the background sprite frame from resources/branding if not already bound in the scene.
     */
    private ensureBackgroundSpriteFrame(): void {
        if (!this.backgroundSprite || this.backgroundSprite.spriteFrame) {
            return;
        }
        resources.load('branding/loading_screen/spriteFrame', SpriteFrame, (err, spriteFrame) => {
            if (err || !spriteFrame) {
                warn('[LoadingManager] Failed to load fallback background SpriteFrame:', err);
                return;
            }
            if (this.backgroundSprite && this.backgroundSprite.isValid) {
                this.backgroundSprite.spriteFrame = spriteFrame;
                this.updateBackgroundScale();
            }
        });
    }

    /**
     * Applies crisp white bold styling and subtle shadow using modern Cocos 3.8 Label properties.
     */
    private styleLabels(): void {
        if (this.loadingLabel) {
            this.loadingLabel.string = 'Loading.';
            this.loadingLabel.color = Color.WHITE;
            this.loadingLabel.isBold = true;
            this.loadingLabel.fontSize = 68;
            this.loadingLabel.lineHeight = 82;
            this.loadingLabel.horizontalAlign = Label.HorizontalAlign.CENTER;
            this.loadingLabel.verticalAlign = Label.VerticalAlign.CENTER;
            this.applyLabelShadow(this.loadingLabel, 0, -4, 5);
        }
        if (this.percentageLabel) {
            this.percentageLabel.color = Color.WHITE;
            this.percentageLabel.isBold = true;
            this.percentageLabel.fontSize = 42;
            this.percentageLabel.lineHeight = 52;
            this.percentageLabel.horizontalAlign = Label.HorizontalAlign.CENTER;
            this.percentageLabel.verticalAlign = Label.VerticalAlign.CENTER;
            this.applyLabelShadow(this.percentageLabel, 0, -2, 3);
        }
    }

    private applyLabelShadow(label: Label, offsetX: number, offsetY: number, blur: number): void {
        label.enableShadow = true;
        label.shadowColor = this.colorShadow;
        label.shadowOffset = new Vec2(offsetX, offsetY);
        label.shadowBlur = blur;
    }

    /**
     * Aspect-preserving cover scaling so the background fills every portrait screen without distortion.
     */
    private updateBackgroundScale(): void {
        if (!this.backgroundSprite || !this.backgroundSprite.spriteFrame) {
            return;
        }
        const bgNode = this.backgroundSprite.node;
        const uiTransform = bgNode.getComponent(UITransform);
        if (!uiTransform) {
            return;
        }

        const visibleSize = view.getVisibleSize();
        const rect = this.backgroundSprite.spriteFrame.rect;
        if (rect.width <= 0 || rect.height <= 0) {
            return;
        }

        const coverScale = Math.max(visibleSize.width / rect.width, visibleSize.height / rect.height);
        uiTransform.setContentSize(rect.width * coverScale, rect.height * coverScale);
        bgNode.setPosition(0, 0, 0);
    }

    /**
     * Anchors LoadingUI near the very bottom (matching reference image), clamped inside safe area.
     * Never drifts into the middle of the screen.
     */
    private positionLoadingUIAtBottom(): void {
        if (!this.loadingUI) {
            return;
        }
        const visibleSize = view.getVisibleSize();
        const canvasHeight = visibleSize.height > 100 ? visibleSize.height : 3200;

        // Safe area bottom inset clamped defensively so it can never push the UI into mid-screen.
        let safeBottomInset = 0;
        try {
            const safeRect = sys.getSafeAreaRect();
            if (safeRect && Number.isFinite(safeRect.y)) {
                safeBottomInset = Math.min(Math.max(0, safeRect.y), canvasHeight * 0.06);
            }
        } catch {
            safeBottomInset = 0;
        }

        // ProgressBar sits ~9.8% up from bottom; LoadingText sits right above it (~15% up from bottom).
        const bottomMarginForBarCenter = Math.max(safeBottomInset + 140, canvasHeight * 0.098);
        const barCenterWorldY = -canvasHeight * 0.5 + bottomMarginForBarCenter;

        // LoadingUI container has ProgressBar at local y = -48, LoadingText at local y = +64.
        this.targetUiPosY = barCenterWorldY + 48;
        this.loadingUI.setPosition(0, this.targetUiPosY, 0);

        if (this.loadingLabel) {
            this.loadingLabel.node.setPosition(0, 64, 0);
        }
        if (this.progressBarNode) {
            this.progressBarNode.setPosition(0, -48, 0);
        }
    }

    /**
     * Draws the sleek rounded emerald-green background track and crisp yellow/gold outer border.
     */
    private drawBarBackground(): void {
        if (!this.barBackgroundGraphics) {
            return;
        }
        const g = this.barBackgroundGraphics;
        const w = this.barWidth;
        const h = this.barHeight;
        const r = Math.min(this.cornerRadius, h * 0.5);

        const bgTransform = g.node.getComponent(UITransform);
        if (bgTransform) {
            bgTransform.setContentSize(w, h);
        }

        g.clear();
        // Rich dark green rounded track
        g.fillColor = this.colorDarkGreenBg;
        g.roundRect(-w * 0.5, -h * 0.5, w, h, r);
        g.fill();

        // Crisp yellow/gold outer rounded border
        g.lineWidth = this.borderWidth;
        g.strokeColor = this.colorGoldBorder;
        const halfStroke = this.borderWidth * 0.5;
        g.roundRect(
            -w * 0.5 + halfStroke,
            -h * 0.5 + halfStroke,
            w - this.borderWidth,
            h - this.borderWidth,
            Math.max(0, r - halfStroke)
        );
        g.stroke();
    }

    /**
     * Updates the bright green fill bar geometry, optional ProgressBar component, and percentage text.
     */
    private applyProgressVisuals(normalizedProgress: number): void {
        const clamped = this.clamp01(normalizedProgress);

        if (this.progressBar) {
            this.progressBar.progress = clamped;
        }

        const percent = Math.min(100, Math.max(0, Math.round(clamped * 100)));
        if (this.percentageLabel && percent !== this.lastRenderedPercent) {
            this.percentageLabel.string = `${percent}%`;
            this.lastRenderedPercent = percent;
        }

        if (this.barFillGraphics && Math.abs(clamped - this.lastRenderedFillRatio) > 0.0005) {
            this.drawBarFill(clamped);
            this.lastRenderedFillRatio = clamped;
        }
    }

    private drawBarFill(clamped: number): void {
        if (!this.barFillGraphics) {
            return;
        }
        const g = this.barFillGraphics;
        g.clear();

        if (clamped <= 0.001) {
            return;
        }

        const innerLeft = -this.barWidth * 0.5 + this.borderWidth + this.fillPadding;
        const maxInnerWidth = Math.max(0, this.barWidth - (this.borderWidth + this.fillPadding) * 2);
        const innerHeight = Math.max(0, this.barHeight - (this.borderWidth + this.fillPadding) * 2);
        const fillWidth = maxInnerWidth * clamped;
        const radius = Math.min(innerHeight * 0.5, fillWidth * 0.5);

        const fillTransform = g.node.getComponent(UITransform);
        if (fillTransform) {
            fillTransform.setContentSize(maxInnerWidth, innerHeight);
        }

        if (fillWidth <= 1 || innerHeight <= 1) {
            return;
        }

        // Main vibrant green rounded fill
        g.fillColor = this.colorBrightGreenFill;
        g.roundRect(innerLeft, -innerHeight * 0.5, fillWidth, innerHeight, radius);
        g.fill();

        // Subtle glossy top highlight
        const glossHeight = innerHeight * 0.34;
        const glossRadius = Math.min(glossHeight * 0.5, fillWidth * 0.5);
        g.fillColor = this.colorFillHighlight;
        g.roundRect(
            innerLeft + 2,
            innerHeight * 0.1,
            Math.max(0, fillWidth - 4),
            glossHeight,
            glossRadius
        );
        g.fill();
    }

    /**
     * Starts real asynchronous preloading of required resources and LandingScene.
     */
    private beginRealPreloading(): void {
        const dirs = this.preloadResourceDirs.filter((d) => d && d.trim().length > 0);
        this.pendingDirs = dirs.length;
        this.dirProgressMap.clear();
        for (const dir of dirs) {
            this.dirProgressMap.set(dir, 0);
        }

        if (dirs.length > 0) {
            // Warm HUD & Outro SpriteFrames explicitly so GameUIManager & LevelCompleteUI render on Frame 0 with zero delay
            resources.loadDir('ui/hud', SpriteFrame, () => {});
            resources.loadDir('outro', SpriteFrame, () => {});
            for (const dir of dirs) {
                resources.loadDir(
                    dir,
                    (finished: number, total: number) => {
                        if (total > 0) {
                            const ratio = this.clamp01(finished / total);
                            const prev = this.dirProgressMap.get(dir) ?? 0;
                            if (ratio > prev) {
                                this.dirProgressMap.set(dir, ratio);
                                this.recalculateTargetProgress();
                            }
                        }
                    },
                    (err) => {
                        if (err) {
                            this.handleLoadingError(`Failed to load resources from "${dir}".`, err);
                            return;
                        }
                        this.dirProgressMap.set(dir, 1);
                        this.pendingDirs = Math.max(0, this.pendingDirs - 1);
                        this.recalculateTargetProgress();
                    }
                );
            }
        }

        director.preloadScene(
            this.nextSceneName,
            (completedCount: number, totalCount: number) => {
                if (totalCount > 0) {
                    const ratio = this.clamp01(completedCount / totalCount);
                    if (ratio > this.sceneProgress) {
                        this.sceneProgress = ratio;
                        this.recalculateTargetProgress();
                    }
                }
            },
            (err) => {
                if (err) {
                    this.handleLoadingError(`Failed to preload scene "${this.nextSceneName}".`, err);
                    return;
                }
                this.sceneProgress = 1;
                this.sceneLoaded = true;
                this.recalculateTargetProgress();
            }
        );
    }

    /**
     * Computes monotonic combined progress in [0, 1] from real loading callbacks.
     */
    private recalculateTargetProgress(): void {
        const dirCount = this.dirProgressMap.size;
        let combined = 0;

        if (dirCount === 0) {
            combined = this.sceneProgress;
        } else {
            let dirSum = 0;
            this.dirProgressMap.forEach((value) => {
                dirSum += value;
            });
            const avgDirProgress = dirSum / dirCount;
            combined = avgDirProgress * this.resourceWeight + this.sceneProgress * this.sceneWeight;
        }

        const clamped = this.clamp01(combined);
        if (clamped > this.targetProgress) {
            this.targetProgress = clamped;
        }
    }

    private handleLoadingError(userMessage: string, err: unknown): void {
        this.hasError = true;
        error('[LoadingManager]', userMessage, err);
        if (this.loadingLabel) {
            this.loadingLabel.string = 'Unable to load. Please retry.';
        }
    }

    private transitionToNextScene(): void {
        if (this.isTransitioning) {
            return;
        }
        this.isTransitioning = true;

        const loaded = director.loadScene(this.nextSceneName, (err) => {
            if (err) {
                this.isTransitioning = false;
                this.handleLoadingError(`Failed to open scene "${this.nextSceneName}".`, err);
            }
        });

        if (!loaded) {
            this.isTransitioning = false;
            this.handleLoadingError(`Scene "${this.nextSceneName}" could not be loaded.`, new Error('loadScene returned false'));
        }
    }

    private clamp01(value: number): number {
        if (!Number.isFinite(value)) {
            return 0;
        }
        return Math.min(1, Math.max(0, value));
    }
}
