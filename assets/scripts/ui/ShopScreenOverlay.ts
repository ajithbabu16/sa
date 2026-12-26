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
    Tween,
    tween,
    UIOpacity,
    UITransform,
    Vec3,
} from 'cc';
import { SoundManager } from '../game/SoundManager';
import { SaveManager } from '../game/SaveManager';

const { ccclass } = _decorator;

const DESIGN_WIDTH = 1440;
const DESIGN_HEIGHT = 3200;

interface BundleConfig {
    id: string;
    title: string;
    coins: string;
    hints: string;
    undos: string;
    price: string;
    discount?: string;
    y: number;
}

interface CoinPackConfig {
    id: string;
    coins: string;
    price: string;
    iconPath: string;
    iconW: number;
    iconH: number;
    col: number;
    row: number;
}

/**
 * Full-screen Shop & Bundle UI overlay matching ui_asset_reference_sheet.png exactly.
 * Uses pure Sprite + Label (zero cc.Graphics) so UIOpacity fades smoothly on Android JSB and Web.
 * Reuses the game's existing CCoin.png, Hint, Undo, and Close assets.
 */
@ccclass('ShopScreenOverlay')
export class ShopScreenOverlay extends Component {
    public onCloseClicked: (() => void) | null = null;
    public onPurchaseRequested: ((skuId: string, coinAmount: number, originWorldPos: Vec3) => void) | null = null;

    private built = false;
    private overlayOpacity: UIOpacity | null = null;
    private coinValueLabel: Label | null = null;
    private isTransitioning = false;

    public build(): void {
        if (this.built) return;
        this.built = true;

        this.node.layer = Layers.Enum.UI_2D;
        const ut = this.node.getComponent(UITransform) || this.node.addComponent(UITransform);
        ut.setContentSize(DESIGN_WIDTH, DESIGN_HEIGHT);
        if (!this.node.getComponent(BlockInputEvents)) {
            this.node.addComponent(BlockInputEvents);
        }
        this.overlayOpacity = this.node.getComponent(UIOpacity) || this.node.addComponent(UIOpacity);
        this.overlayOpacity.opacity = 0;

        // 1. Full-screen radial royal-blue shop background
        const bgNode = this.createSpriteNode(
            this.node,
            'ShopBg',
            0,
            0,
            DESIGN_WIDTH + 40,
            DESIGN_HEIGHT + 40,
            'ui/shop/bg_shop/spriteFrame',
            true
        );
        bgNode.setSiblingIndex(0);

        // 2. Taller blue & white scalloped awning across top edge (header sits ON the awning!)
        this.createSpriteNode(
            this.node,
            'ShopAwning',
            0,
            1460,
            1440,
            280,
            'ui/shop/shop_awning/spriteFrame'
        );

        // 3. Top bar ON awning: centered Coin balance pill (using CCoin.png) & Close (X)
        this.buildHeaderCoinPill(0, 1440);

        const closeBtn = this.createSpriteNode(
            this.node,
            'ShopCloseBtn',
            595,
            1440,
            148,
            148,
            'ui/settings/close_red/spriteFrame'
        );
        this.attachTapFeedback(closeBtn, () => {
            this.close();
        });

        // 4. "Shop" glossy title banner with green flanking leaves
        const titleBanner = this.createSpriteNode(
            this.node,
            'ShopTitleBanner',
            0,
            1195,
            920,
            240,
            'ui/shop/shop_title_pill/spriteFrame'
        );
        const shopTitle = this.createLabel(
            titleBanner,
            'ShopTitleText',
            'Shop',
            0,
            4,
            520,
            130,
            94,
            '#FFFFFF',
            true
        );
        shopTitle.enableOutline = true;
        shopTitle.outlineColor = new Color(92, 42, 6, 255);
        shopTitle.outlineWidth = 6;
        shopTitle.enableShadow = true;
        shopTitle.shadowColor = new Color(64, 28, 4, 200);
        shopTitle.shadowOffset.set(0, -5);

        // 5. "No Ads Forever" wide offer card
        this.buildNoAdsCard(0, 880);

        // 6. "Bundle Offers" blue section pill with golden laurel leaves
        this.buildSectionPill('BundleOffersHeader', 'Bundle Offers', 0, 595);

        // 7. Bundle cards (using refined golden star coin stack + yellow Hint bulb & blue Undo arrow!)
        const bundles: BundleConfig[] = [
            {
                id: 'starter_bundle',
                title: 'Starter\nBundle',
                coins: '5,000',
                hints: '3',
                undos: '3',
                price: '₹1,150',
                y: 280,
            },
            {
                id: 'master_bundle',
                title: 'Master\nBundle',
                coins: '10,000',
                hints: '5',
                undos: '5',
                price: '₹2,250',
                discount: '35% OFF',
                y: -155,
            },
        ];
        for (const b of bundles) {
            this.buildBundleCard(b);
        }

        // 8. "Coins" blue section pill with golden laurel leaves
        this.buildSectionPill('CoinsHeader', 'Coins', 0, -440);

        // 9. 3x2 Coin Pack Grid (exact 1/2/3/small/medium/large refined golden star coin sprites!)
        const coinPacks: CoinPackConfig[] = [
            { id: 'coins_2250', coins: '2,250', price: '₹220', iconPath: 'ui/shop/coin_1/spriteFrame', iconW: 168, iconH: 168, col: -1, row: 0 },
            { id: 'coins_6000', coins: '6,000', price: '₹550', iconPath: 'ui/shop/coin_2/spriteFrame', iconW: 196, iconH: 176, col: 0, row: 0 },
            { id: 'coins_13000', coins: '13,000', price: '₹1,100', iconPath: 'ui/shop/coin_3/spriteFrame', iconW: 210, iconH: 184, col: 1, row: 0 },
            { id: 'coins_40000', coins: '40,000', price: '₹3,300', iconPath: 'ui/shop/coin_stack_small/spriteFrame', iconW: 224, iconH: 192, col: -1, row: 1 },
            { id: 'coins_60000', coins: '60,000', price: '₹5,000', iconPath: 'ui/shop/coin_stack_medium/spriteFrame', iconW: 242, iconH: 200, col: 0, row: 1 },
            { id: 'coins_100000', coins: '100,000', price: '₹7,800', iconPath: 'ui/shop/coin_stack_large/spriteFrame', iconW: 262, iconH: 206, col: 1, row: 1 },
        ];
        for (const pack of coinPacks) {
            this.buildCoinPackCard(pack);
        }
    }

    public open(animate = true): void {
        this.build();
        this.syncCoins();
        if (!this.overlayOpacity) return;

        Tween.stopAllByTarget(this.overlayOpacity);
        this.isTransitioning = false;
        this.node.active = true;
        if (this.node.parent) {
            this.node.setSiblingIndex(this.node.parent.children.length - 1);
        }

        if (animate) {
            this.overlayOpacity.opacity = 0;
            this.isTransitioning = true;
            tween(this.overlayOpacity)
                .to(0.20, { opacity: 255 }, { easing: 'sineOut' })
                .call(() => {
                    this.isTransitioning = false;
                })
                .start();
        } else {
            this.overlayOpacity.opacity = 255;
        }
    }

    public close(animate = true, onDone?: () => void): void {
        if (!this.node.active) {
            onDone?.();
            return;
        }
        if (this.isTransitioning && animate) return;

        if (!this.overlayOpacity || !animate) {
            this.node.active = false;
            this.onCloseClicked?.();
            onDone?.();
            return;
        }

        Tween.stopAllByTarget(this.overlayOpacity);
        this.isTransitioning = true;
        tween(this.overlayOpacity)
            .to(0.18, { opacity: 0 }, { easing: 'sineInOut' })
            .call(() => {
                if (!this.isValid) return;
                this.isTransitioning = false;
                this.node.active = false;
                this.onCloseClicked?.();
                onDone?.();
            })
            .start();
    }

    public syncCoins(): void {
        if (this.coinValueLabel && this.coinValueLabel.isValid) {
            this.coinValueLabel.string = String(SaveManager.getCoins());
        }
    }

    private buildHeaderCoinPill(x: number, y: number): void {
        const root = new Node('ShopHeaderCoins');
        root.layer = Layers.Enum.UI_2D;
        root.setPosition(x, y, 2);
        root.addComponent(UITransform).setContentSize(340, 134);
        this.node.addChild(root);

        this.createSpriteNode(
            root,
            'HeaderCoinCapsule',
            26,
            0,
            270,
            94,
            'ui/hud/coin_capsule/spriteFrame'
        );

        const lbl = this.createLabel(
            root,
            'HeaderCoinValue',
            String(SaveManager.getCoins()),
            46,
            2,
            180,
            64,
            48,
            '#FFFFFF',
            true
        );
        lbl.enableOutline = true;
        lbl.outlineColor = new Color(18, 42, 74, 220);
        lbl.outlineWidth = 3;
        this.coinValueLabel = lbl;

        this.createSpriteNode(
            root,
            'HeaderCCoin',
            -102,
            0,
            134,
            134,
            'ui/hud/CCoin/spriteFrame'
        );
    }

    private buildSectionPill(name: string, text: string, x: number, y: number): void {
        const pill = this.createSpriteNode(
            this.node,
            name,
            x,
            y,
            840,
            132,
            'ui/shop/shop_section_pill/spriteFrame'
        );
        const lbl = this.createLabel(pill, `${name}_Text`, text, 0, 2, 540, 82, 56, '#FFFFFF', true);
        lbl.enableOutline = true;
        lbl.outlineColor = new Color(8, 44, 118, 255);
        lbl.outlineWidth = 4;
    }

    private buildNoAdsCard(x: number, y: number): void {
        const card = this.createSpriteNode(
            this.node,
            'NoAdsCard',
            x,
            y,
            1296,
            352,
            'ui/shop/shop_card_wide/spriteFrame'
        );

        this.createSpriteNode(card, 'NoAdsIcon', -430, 2, 246, 246, 'ui/shop/no_ads/spriteFrame');

        const title = this.createLabel(
            card,
            'NoAdsTitle',
            'No Ads Forever',
            -38,
            52,
            520,
            76,
            58,
            '#3A1C08',
            true
        );
        title.horizontalAlign = Label.HorizontalAlign.LEFT;

        const desc = this.createLabel(
            card,
            'NoAdsDesc',
            'Play without any ads\nand interruptions!',
            -38,
            -46,
            520,
            116,
            40,
            '#6B401B',
            false
        );
        desc.horizontalAlign = Label.HorizontalAlign.LEFT;
        desc.lineHeight = 50;

        this.createPriceButton(card, 'NoAdsPriceBtn', '₹1,099', 430, 0, 326, 136, () => {
            this.onPurchaseRequested?.('no_ads_forever', 0, card.worldPosition.clone());
        });
    }

    private buildBundleCard(cfg: BundleConfig): void {
        // Complete unbroken golden-bordered bundle card with smooth curved purple left panel!
        const card = this.createSpriteNode(
            this.node,
            `Bundle_${cfg.id}`,
            0,
            cfg.y,
            1296,
            352,
            'ui/shop/shop_bundle_card/spriteFrame',
            false,
            false
        );

        // Big glossy gift box icon centered in left purple zone + bold bundle name
        this.createSpriteNode(card, `${cfg.id}_Gift`, -515, -2, 184, 184, 'ui/shop/gift_box/spriteFrame', false, true);
        const tagTitle = this.createLabel(
            card,
            `${cfg.id}_Title`,
            cfg.title,
            -324,
            -4,
            210,
            148,
            50,
            '#FFFFFF',
            true
        );
        tagTitle.lineHeight = 56;
        tagTitle.enableOutline = true;
        tagTitle.outlineColor = new Color(68, 12, 118, 255);
        tagTitle.outlineWidth = 5;

        // Reward column 1: aspect-preserved coin_stack_small sprite + coin count
        const bundleCoinNode = this.createSpriteNode(
            card,
            `${cfg.id}_Coins`,
            -68,
            22,
            160,
            150,
            'ui/shop/coin_stack_small/spriteFrame',
            false,
            true
        );

        const coinLbl = this.createLabel(card, `${cfg.id}_CoinsLbl`, cfg.coins, -68, -86, 190, 56, 46, '#653015', true);
        coinLbl.lineHeight = 50;

        // Reward column 2: Standalone glossy yellow Hint lightbulb (aspect-preserved)
        this.createSpriteNode(
            card,
            `${cfg.id}_Hint`,
            106,
            22,
            116,
            116,
            'ui/shop/shop_hint_icon/spriteFrame',
            false,
            true
        );
        this.createLabel(card, `${cfg.id}_HintsLbl`, cfg.hints, 106, -86, 90, 56, 46, '#653015', true);

        // Reward column 3: Standalone glossy blue Undo curved arrow (aspect-preserved)
        this.createSpriteNode(
            card,
            `${cfg.id}_Undo`,
            226,
            18,
            106,
            106,
            'ui/shop/shop_undo_icon/spriteFrame',
            false,
            true
        );
        this.createLabel(card, `${cfg.id}_UndosLbl`, cfg.undos, 226, -86, 90, 56, 46, '#653015', true);

        // Optional tilted red discount ribbon neatly overlapping top-right gold rim (matches Screenshot 2!)
        const priceY = cfg.discount ? -36 : -6;
        if (cfg.discount) {
            const disc = this.createSpriteNode(
                card,
                `${cfg.id}_Discount`,
                444,
                136,
                272,
                100,
                'ui/shop/shop_discount_tag/spriteFrame',
                false,
                true
            );
            const discLbl = this.createLabel(
                disc,
                `${cfg.id}_DiscountText`,
                cfg.discount,
                0,
                3,
                220,
                56,
                36,
                '#FFFFFF',
                true
            );
            discLbl.node.angle = 7;
            discLbl.enableOutline = true;
            discLbl.outlineColor = new Color(118, 8, 18, 255);
            discLbl.outlineWidth = 4;
        }

        const parsedCoins = parseInt(cfg.coins.replace(/,/g, ''), 10) || 0;
        this.createPriceButton(card, `${cfg.id}_PriceBtn`, cfg.price, 444, priceY, 308, 128, () => {
            this.onPurchaseRequested?.(cfg.id, parsedCoins, bundleCoinNode.worldPosition.clone());
        });
    }

    private buildCoinPackCard(pack: CoinPackConfig): void {
        const colSpacing = 440;
        const rowY = pack.row === 0 ? -770 : -1235;
        const x = pack.col * colSpacing;

        const card = this.createSpriteNode(
            this.node,
            `Pack_${pack.id}`,
            x,
            rowY,
            416,
            440,
            'ui/shop/shop_card_small/spriteFrame'
        );

        // Exact distinct golden star coin illustration (aspect-preserved so coins never squish!)
        const packCoinNode = this.createSpriteNode(
            card,
            `${pack.id}_CoinIcon`,
            0,
            82,
            pack.iconW,
            pack.iconH,
            pack.iconPath,
            false,
            true
        );

        const amt = this.createLabel(
            card,
            `${pack.id}_Amount`,
            pack.coins,
            0,
            -42,
            340,
            68,
            54,
            '#653015',
            true
        );
        amt.lineHeight = 58;

        const parsedCoins = parseInt(pack.coins.replace(/,/g, ''), 10) || 0;
        this.createPriceButton(card, `${pack.id}_PriceBtn`, pack.price, 0, -138, 330, 122, () => {
            this.onPurchaseRequested?.(pack.id, parsedCoins, packCoinNode.worldPosition.clone());
        });
    }

    /**
     * Composes a crisp stacked coin pile exclusively from the user's CCoin.png asset.
     */
    private createCoinCluster(parent: Node, tier: number, baseSize: number): void {
        let positions: Array<[number, number, number]> = [[0, 0, 1.0]];
        if (tier === 2) {
            positions = [
                [-34, -8, 0.90],
                [34, -8, 0.90],
                [0, 14, 0.98],
            ];
        } else if (tier === 3) {
            positions = [
                [-52, -16, 0.86],
                [52, -16, 0.86],
                [-20, 14, 0.92],
                [24, 18, 0.96],
            ];
        } else if (tier === 4) {
            positions = [
                [-64, -22, 0.80],
                [64, -22, 0.80],
                [-26, -10, 0.86],
                [26, -10, 0.86],
                [0, 26, 0.94],
            ];
        } else if (tier === 5) {
            positions = [
                [-72, -28, 0.78],
                [72, -28, 0.78],
                [-34, -14, 0.84],
                [34, -14, 0.84],
                [-24, 24, 0.88],
                [26, 26, 0.92],
            ];
        } else if (tier >= 6) {
            positions = [
                [-82, -32, 0.76],
                [82, -32, 0.76],
                [-40, -18, 0.82],
                [40, -18, 0.82],
                [0, -8, 0.86],
                [-34, 24, 0.88],
                [34, 24, 0.88],
                [0, 44, 0.92],
            ];
        }

        for (let i = 0; i < positions.length; i++) {
            const [ox, oy, sc] = positions[i];
            const sz = Math.round(baseSize * sc);
            this.createSpriteNode(parent, `Coin_${i}`, ox, oy, sz, sz, 'ui/hud/CCoin/spriteFrame');
        }
    }

    /**
     * Reuses the exact existing Hint / Undo face + white icon PNGs already in assets/resources/controls/.
     */
    private createExistingControlBadge(
        parent: Node,
        name: string,
        x: number,
        y: number,
        size: number,
        facePath: string,
        iconPath: string
    ): void {
        const badge = new Node(name);
        badge.layer = Layers.Enum.UI_2D;
        badge.setPosition(x, y, 2);
        badge.addComponent(UITransform).setContentSize(size, size);
        parent.addChild(badge);

        this.createSpriteNode(badge, `${name}_Face`, 0, 0, size, size, facePath);
        this.createSpriteNode(
            badge,
            `${name}_Icon`,
            0,
            2,
            Math.round(size * 0.66),
            Math.round(size * 0.66),
            iconPath
        );
    }

    private createPriceButton(
        parent: Node,
        name: string,
        text: string,
        x: number,
        y: number,
        w: number,
        h: number,
        onClick: () => void
    ): Node {
        const btn = this.createSpriteNode(
            parent,
            name,
            x,
            y,
            w,
            h,
            'ui/shop/shop_price_btn/spriteFrame'
        );
        const lbl = this.createLabel(btn, `${name}_Text`, text, 0, 4, w - 42, h - 22, 46, '#FFFFFF', true);
        lbl.enableOutline = true;
        lbl.outlineColor = new Color(10, 96, 16, 255);
        lbl.outlineWidth = 4;
        this.attachTapFeedback(btn, onClick);
        return btn;
    }

    private attachTapFeedback(node: Node, onClick: () => void): void {
        node.on(Node.EventType.TOUCH_START, () => {
            Tween.stopAllByTarget(node);
            tween(node).to(0.06, { scale: new Vec3(0.92, 0.92, 1) }, { easing: 'quadOut' }).start();
        });
        node.on(Node.EventType.TOUCH_CANCEL, () => {
            Tween.stopAllByTarget(node);
            tween(node).to(0.10, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
        });
        node.on(Node.EventType.TOUCH_END, () => {
            SoundManager.playCardLift();
            Tween.stopAllByTarget(node);
            tween(node)
                .to(0.06, { scale: new Vec3(0.92, 0.92, 1) }, { easing: 'quadOut' })
                .to(0.10, { scale: new Vec3(1.05, 1.05, 1) }, { easing: 'backOut' })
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
        spritePath: string,
        coverFit = false,
        preserveAspect = false
    ): Node {
        const n = new Node(name);
        n.layer = Layers.Enum.UI_2D;
        n.setPosition(x, y, 0);
        const ut = n.addComponent(UITransform);
        ut.setContentSize(w, h);
        const sp = n.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        parent.addChild(n);

        const apply = (sf: SpriteFrame) => {
            if (!sp.isValid) return;
            sp.spriteFrame = sf;
            if (sf.rect.width > 0 && sf.rect.height > 0) {
                if (coverFit) {
                    const scale = Math.max(w / sf.rect.width, h / sf.rect.height);
                    ut.setContentSize(sf.rect.width * scale, sf.rect.height * scale);
                } else if (preserveAspect) {
                    const scale = Math.min(w / sf.rect.width, h / sf.rect.height);
                    ut.setContentSize(sf.rect.width * scale, sf.rect.height * scale);
                }
            }
        };

        const cached = resources.get(spritePath, SpriteFrame);
        if (cached) {
            apply(cached);
        } else {
            resources.load(spritePath, SpriteFrame, (err, sf) => {
                if (err || !sf || !this.isValid) return;
                apply(sf);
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
        l.lineHeight = Math.round(fontSize * 1.12);
        l.color = new Color().fromHEX(hexColor);
        l.isBold = bold;
        l.horizontalAlign = Label.HorizontalAlign.CENTER;
        l.verticalAlign = Label.VerticalAlign.CENTER;
        l.overflow = Label.Overflow.SHRINK;
        parent.addChild(n);
        return l;
    }
}
