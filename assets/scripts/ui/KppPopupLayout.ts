import {
    _decorator,
    BlockInputEvents,
    Color,
    Component,
    Label,
    Layers,
    Node,
    resources,
    Sprite,
    SpriteFrame,
    Texture2D,
    Tween,
    tween,
    UIOpacity,
    UITransform,
    Vec3,
} from 'cc';
import { SaveManager } from '../game/SaveManager';
import { SoundManager } from '../game/SoundManager';
import { GameUIManager } from '../game/GameUIManager';

const { ccclass } = _decorator;

const DESIGN_WIDTH = 1440;
const DESIGN_HEIGHT = 3200;
const COIN_COST = 1500;
const COIN_MOVES = 10;
const AD_MOVES = 5;

/**
 * Exact 100%-matched "Out of Moves" (KPP) popup:
 * - 70% black dim overlay + bright highlighted CoinHUD in header.
 * - Pure Sprite + Label + UIOpacity (zero cc.Graphics) for smooth Android JSB & Web fades.
 * - Coin CTA: opens Shop if coins < 1,500; otherwise deducts 1,500 with parallel count-down,
 *   fades out smoothly, and grants +10 moves.
 * - Watch Ad CTA: fades out smoothly and grants +5 moves.
 * - Restart CTA: fades out smoothly and resets the level cleanly.
 */
@ccclass('KppPopupLayout')
export class KppPopupLayout extends Component {
    public onOpenShopRequested: (() => void) | null = null;
    public onGrantMoves: ((addedMoves: number) => void) | null = null;
    public onRestartTransitionStart: (() => void) | null = null;
    public onRestartRequested: (() => void) | null = null;

    private built = false;
    private isOpen = false;
    private isAnimating = false;

    private dimNode: Node | null = null;
    private dimOpacity: UIOpacity | null = null;
    private panelRoot: Node | null = null;
    private panelOpacity: UIOpacity | null = null;
    private spotlightCoinRoot: Node | null = null;
    private spotlightCoinLabel: Label | null = null;
    private spotlightGlow: Node | null = null;
    private coinBtnNode: Node | null = null;
    private adBtnNode: Node | null = null;
    private restartBtnNode: Node | null = null;
    private blackSF: SpriteFrame | null = null;

    public build(): void {
        if (this.built) return;
        this.built = true;

        this.node.layer = Layers.Enum.UI_2D;
        const ut = this.node.getComponent(UITransform) || this.node.addComponent(UITransform);
        ut.setContentSize(DESIGN_WIDTH, DESIGN_HEIGHT);
        if (!this.node.getComponent(BlockInputEvents)) {
            this.node.addComponent(BlockInputEvents);
        }

        if (!this.blackSF) {
            const tex = new Texture2D();
            tex.reset({ width: 1, height: 1, format: Texture2D.PixelFormat.RGBA8888 });
            tex.uploadData(new Uint8Array([0, 0, 0, 255]));
            const sf = new SpriteFrame();
            sf.texture = tex;
            this.blackSF = sf;
        }

        // 1. 70% dark overlay behind popup
        const dim = new Node('KppDimOverlay');
        dim.layer = Layers.Enum.UI_2D;
        dim.addComponent(UITransform).setContentSize(DESIGN_WIDTH + 80, DESIGN_HEIGHT + 80);
        const dimSp = dim.addComponent(Sprite);
        dimSp.sizeMode = Sprite.SizeMode.CUSTOM;
        dimSp.spriteFrame = this.blackSF;
        dimSp.color = Color.BLACK;
        const dimOp = dim.addComponent(UIOpacity);
        dimOp.opacity = 0;
        this.node.addChild(dim);
        this.dimNode = dim;
        this.dimOpacity = dimOp;

        // 2. Clean bright CoinHUD in top-right header above dim overlay (NO harsh yellow round halo)
        const coinParts = GameUIManager.createCoinHUD(this.node, 520, 1320, SaveManager.getCoins(), () => {
            this.onOpenShopRequested?.();
        });
        this.spotlightCoinRoot = coinParts.root;
        this.spotlightCoinLabel = coinParts.valueLabel;
        this.spotlightCoinRoot.setPosition(520, 1320, 8);

        // 3. Main KPP Card Container (centered cleanly in portrait frame)
        const panel = new Node('KppCardPanel');
        panel.layer = Layers.Enum.UI_2D;
        panel.setPosition(0, -45, 10);
        panel.addComponent(UITransform).setContentSize(1180, 1540);
        const panelOp = panel.addComponent(UIOpacity);
        panelOp.opacity = 0;
        this.node.addChild(panel);
        this.panelRoot = panel;
        this.panelOpacity = panelOp;

        // Integrated Royal Sapphire Blue header + Cream Card inside unbroken Golden Bevel Frame
        this.createSpriteNode(panel, 'KppPanelBg', 0, 0, 1180, 1460, 'ui/kpp/kpp_panel_bg/spriteFrame');

        // Sculpted Royal Blue & Gold Crown Crest perched cleanly above the blue header
        this.createSpriteNode(panel, 'KppCrownBadge', 0, 720, 310, 310, 'ui/kpp/kpp_crown_badge/spriteFrame');

        // Clean "Out of Moves" title centered inside the Royal Blue glossy header (no overlapping ribbon!)
        const title = this.createLabel(panel, 'KppTitle', 'Out of Moves', 0, 515, 920, 120, 82, '#FFFFFF', true);
        title.enableShadow = true;
        title.shadowColor = new Color(8, 28, 108, 200);
        title.shadowOffset.set(0, -5);

        // Subtitle + tapered golden diamond divider inside cream card body
        this.createLabel(panel, 'KppSubtitle', 'Need a few more moves?', 0, 336, 880, 76, 52, '#5E3814', true);
        this.createSpriteNode(panel, 'KppDivider', 0, 268, 920, 60, 'ui/kpp/kpp_divider/spriteFrame');

        // Button 1: Glossy Emerald-Green "1500 Coins" + "+10 MOVES"
        const coinBtn = this.createSpriteNode(panel, 'KppCoinBtn', 0, 124, 960, 214, 'ui/kpp/kpp_btn_coin/spriteFrame');
        this.createSpriteNode(coinBtn, 'CoinBtnIcon', -315, 4, 134, 134, 'ui/hud/CCoin/spriteFrame');
        const coinPriceLbl = this.createLabel(coinBtn, 'CoinPriceLbl', '1500 Coins', 64, 24, 560, 76, 58, '#FFFFFF', true);
        coinPriceLbl.enableShadow = true;
        coinPriceLbl.shadowColor = new Color(6, 64, 18, 180);
        coinPriceLbl.shadowOffset.set(0, -4);
        const coinPill = this.createSpriteNode(coinBtn, 'CoinMovesPill', 64, -44, 348, 70, 'ui/kpp/kpp_moves_pill/spriteFrame');
        this.createLabel(coinPill, 'CoinMovesTxt', '+10 MOVES', 0, 1, 310, 56, 36, '#3A2404', true);
        this.attachTapFeedback(coinBtn, () => this.handleCoinPressed());
        this.coinBtnNode = coinBtn;

        // Button 2: Glossy Amber-Orange "Watch Ad" + "+5 MOVES"
        const adBtn = this.createSpriteNode(panel, 'KppAdBtn', 0, -138, 960, 214, 'ui/kpp/kpp_btn_ad/spriteFrame');
        this.createSpriteNode(adBtn, 'AdPlayIcon', -315, 4, 114, 114, 'ui/kpp/kpp_play_icon/spriteFrame');
        const adLbl = this.createLabel(adBtn, 'AdTitleLbl', 'Watch Ad', 64, 24, 560, 76, 58, '#FFFFFF', true);
        adLbl.enableShadow = true;
        adLbl.shadowColor = new Color(116, 42, 0, 180);
        adLbl.shadowOffset.set(0, -4);
        const adPill = this.createSpriteNode(adBtn, 'AdMovesPill', 64, -44, 348, 70, 'ui/kpp/kpp_moves_pill/spriteFrame');
        this.createLabel(adPill, 'AdMovesTxt', '+5 MOVES', 0, 1, 310, 56, 36, '#3A2404', true);
        this.attachTapFeedback(adBtn, () => this.handleAdPressed());
        this.adBtnNode = adBtn;

        // Button 3: Royal Sky-Blue Satin "Restart"
        const restartBtn = this.createSpriteNode(panel, 'KppRestartBtn', 0, -400, 960, 214, 'ui/kpp/kpp_btn_restart/spriteFrame');
        const restartLbl = this.createLabel(restartBtn, 'RestartLbl', 'Restart', 0, 8, 540, 90, 66, '#FFFFFF', true);
        restartLbl.enableShadow = true;
        restartLbl.shadowColor = new Color(12, 44, 118, 190);
        restartLbl.shadowOffset.set(0, -4);
        this.attachTapFeedback(restartBtn, () => this.handleRestartPressed());
        this.restartBtnNode = restartBtn;

        // Bottom connected golden laurel & diamond ornament
        this.createSpriteNode(panel, 'KppFooterOrnament', 0, -592, 680, 80, 'ui/kpp/kpp_footer_ornament/spriteFrame');
    }

    public show(): void {
        this.build();
        if (this.isOpen) return;
        this.isOpen = true;
        this.isAnimating = false;
        this.syncCoins();

        this.node.active = true;
        if (this.node.parent) {
            this.node.setSiblingIndex(this.node.parent.children.length - 1);
        }

        if (this.dimOpacity) {
            Tween.stopAllByTarget(this.dimOpacity);
            this.dimOpacity.opacity = 0;
            tween(this.dimOpacity).to(0.20, { opacity: 179 }, { easing: 'sineOut' }).start();
        }

        if (this.spotlightCoinRoot && this.spotlightCoinRoot.isValid) {
            const cOp = this.spotlightCoinRoot.getComponent(UIOpacity);
            if (cOp) cOp.opacity = 255;
            tween(this.spotlightCoinRoot)
                .to(0.18, { scale: new Vec3(1.08, 1.08, 1) }, { easing: 'backOut' })
                .to(0.12, { scale: new Vec3(1, 1, 1) }, { easing: 'sineOut' })
                .start();
        }

        if (this.panelRoot && this.panelOpacity) {
            Tween.stopAllByTarget(this.panelRoot);
            Tween.stopAllByTarget(this.panelOpacity);
            this.panelOpacity.opacity = 0;
            this.panelRoot.setScale(0.84, 0.84, 1);

            tween(this.panelOpacity).to(0.20, { opacity: 255 }, { easing: 'sineOut' }).start();
            tween(this.panelRoot)
                .to(0.26, { scale: new Vec3(1.04, 1.04, 1) }, { easing: 'backOut' })
                .to(0.10, { scale: new Vec3(1, 1, 1) }, { easing: 'sineOut' })
                .start();
        }

        // Smooth stagger on the 3 CTAs
        [this.coinBtnNode, this.adBtnNode, this.restartBtnNode].forEach((btn, idx) => {
            if (!btn || !btn.isValid) return;
            Tween.stopAllByTarget(btn);
            btn.setScale(0.86, 0.86, 1);
            tween(btn)
                .delay(0.10 + idx * 0.07)
                .to(0.18, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' })
                .start();
        });
    }

    public syncCoins(explicitValue?: number): void {
        if (this.spotlightCoinLabel && this.spotlightCoinLabel.isValid) {
            const val = explicitValue !== undefined ? explicitValue : SaveManager.getCoins();
            this.spotlightCoinLabel.string = String(Math.max(0, Math.floor(val)));
        }
    }

    public get opened(): boolean {
        return this.isOpen;
    }

    private handleCoinPressed(): void {
        if (!this.isOpen || this.isAnimating) return;

        const currentCoins = SaveManager.getCoins();
        if (currentCoins < COIN_COST) {
            // Insufficient coins -> open Shop screen cleanly while keeping KPP ready underneath!
            this.onOpenShopRequested?.();
            return;
        }

        // Sufficient coins -> deduct 1,500, animate CoinHUD count down in parallel with smooth fade-out,
        // and grant +10 moves!
        this.isAnimating = true;
        const targetCoins = currentCoins - COIN_COST;
        SaveManager.setCoins(targetCoins);
        SoundManager.playCoinHit(1);

        const counterState = { val: currentCoins };
        tween(counterState)
            .to(0.28, { val: targetCoins }, {
                easing: 'quadOut',
                onUpdate: () => {
                    this.syncCoins(Math.round(counterState.val));
                },
            })
            .start();

        if (this.spotlightCoinRoot && this.spotlightCoinRoot.isValid) {
            tween(this.spotlightCoinRoot)
                .to(0.08, { scale: new Vec3(1.16, 1.16, 1) }, { easing: 'quadOut' })
                .to(0.14, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' })
                .start();
        }

        this.hide(() => {
            this.onGrantMoves?.(COIN_MOVES);
        });
    }

    private handleAdPressed(): void {
        if (!this.isOpen || this.isAnimating) return;
        this.isAnimating = true;
        this.hide(() => {
            this.onGrantMoves?.(AD_MOVES);
        });
    }

    private handleRestartPressed(): void {
        if (!this.isOpen || this.isAnimating) return;
        this.isAnimating = true;
        this.onRestartTransitionStart?.();
        this.hide(() => {
            this.onRestartRequested?.();
        });
    }

    public hide(onDone?: () => void): void {
        if (!this.isOpen) {
            onDone?.();
            return;
        }

        if (this.dimOpacity) {
            Tween.stopAllByTarget(this.dimOpacity);
            tween(this.dimOpacity).to(0.22, { opacity: 0 }, { easing: 'sineInOut' }).start();
        }
        if (this.spotlightCoinRoot && this.spotlightCoinRoot.isValid) {
            const cOp = this.spotlightCoinRoot.getComponent(UIOpacity);
            if (cOp) {
                tween(cOp).delay(0.04).to(0.18, { opacity: 0 }, { easing: 'sineIn' }).start();
            }
        }

        if (this.panelRoot && this.panelOpacity) {
            Tween.stopAllByTarget(this.panelRoot);
            Tween.stopAllByTarget(this.panelOpacity);
            tween(this.panelRoot)
                .to(0.20, { scale: new Vec3(0.86, 0.86, 1) }, { easing: 'sineIn' })
                .start();
            tween(this.panelOpacity)
                .to(0.22, { opacity: 0 }, { easing: 'sineInOut' })
                .call(() => {
                    if (!this.isValid) return;
                    this.isOpen = false;
                    this.isAnimating = false;
                    this.node.active = false;
                    this.panelRoot?.setScale(1, 1, 1);
                    onDone?.();
                })
                .start();
        } else {
            this.isOpen = false;
            this.isAnimating = false;
            this.node.active = false;
            onDone?.();
        }
    }

    private attachTapFeedback(node: Node, onClick: () => void): void {
        node.on(Node.EventType.TOUCH_START, () => {
            Tween.stopAllByTarget(node);
            tween(node).to(0.06, { scale: new Vec3(0.93, 0.93, 1) }, { easing: 'quadOut' }).start();
        });
        node.on(Node.EventType.TOUCH_CANCEL, () => {
            Tween.stopAllByTarget(node);
            tween(node).to(0.10, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
        });
        node.on(Node.EventType.TOUCH_END, () => {
            SoundManager.playCardLift();
            Tween.stopAllByTarget(node);
            tween(node)
                .to(0.06, { scale: new Vec3(0.93, 0.93, 1) }, { easing: 'quadOut' })
                .to(0.10, { scale: new Vec3(1.04, 1.04, 1) }, { easing: 'backOut' })
                .to(0.08, { scale: new Vec3(1, 1, 1) }, { easing: 'sineOut' })
                .start();
            onClick();
        });
    }

    private createSpriteNode(
        parent: Node,
        name: string,
        x: number,
        y: number,
        w: number,
        h: number,
        spritePath: string
    ): Node {
        const n = new Node(name);
        n.layer = Layers.Enum.UI_2D;
        n.setPosition(x, y, 0);
        n.addComponent(UITransform).setContentSize(w, h);
        const sp = n.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        parent.addChild(n);

        const cached = resources.get(spritePath, SpriteFrame);
        if (cached) {
            sp.spriteFrame = cached;
        } else {
            resources.load(spritePath, SpriteFrame, (err, sf) => {
                if (!err && sf && sp.isValid && this.isValid) {
                    sp.spriteFrame = sf;
                }
            });
        }
        return n;
    }

    private createLabel(
        parent: Node,
        name: string,
        text: string,
        x: number,
        y: number,
        w: number,
        h: number,
        fontSize: number,
        hexColor: string,
        bold: boolean
    ): Label {
        const n = new Node(name);
        n.layer = Layers.Enum.UI_2D;
        n.setPosition(x, y, 1);
        n.addComponent(UITransform).setContentSize(w, h);
        const l = n.addComponent(Label);
        l.string = text;
        l.fontSize = fontSize;
        l.lineHeight = Math.round(fontSize * 1.15);
        l.color = new Color().fromHEX(hexColor);
        l.isBold = bold;
        l.horizontalAlign = Label.HorizontalAlign.CENTER;
        l.verticalAlign = Label.VerticalAlign.CENTER;
        l.overflow = Label.Overflow.SHRINK;
        parent.addChild(n);
        return l;
    }
}
