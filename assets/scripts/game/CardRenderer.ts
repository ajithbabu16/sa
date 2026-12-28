import { _decorator, Color, Component, Graphics, Label, Layers, Node, resources, Sprite, SpriteFrame, UITransform, Vec2 } from 'cc';
import { CardData } from './GameTypes';

const { ccclass } = _decorator;

export interface CardRenderOptions {
    selected?: boolean;
    hinted?: boolean;
    categoryProgressText?: string;
    categoryTitleText?: string;
    /** When true, card is peeking to the right in the waste fan: render title vertically along right strip. */
    wasteSidePeek?: boolean;
}

/**
 * Programmatic high-craft card renderer matching the supplied Solitaire Associations visual style:
 * - Rounded cream card faces with crisp border & soft shadow.
 * - Warm orange patterned face-down card backs.
 * - Gold-tabbed category cards with crisp gold diamond symbol (◆).
 * - Selected & hint highlight glows.
 */
@ccclass('CardRenderer')
export class CardRenderer extends Component {
    private width: number = 280;
    private height: number = 380;

    private static cachedBackFrame: SpriteFrame | null = null;
    private static backFrameLoading = false;
    private static backFrameWaiters: Array<(sf: SpriteFrame) => void> = [];

    private static cachedFaceFrame: SpriteFrame | null = null;
    private static faceFrameLoading = false;
    private static faceFrameWaiters: Array<(sf: SpriteFrame) => void> = [];

    private shadowGfx: Graphics | null = null;
    private bodyGfx: Graphics | null = null;
    private backSpriteNode: Node | null = null;
    private backSprite: Sprite | null = null;
    private faceSpriteNode: Node | null = null;
    private faceSprite: Sprite | null = null;
    private badgeGfx: Graphics | null = null;
    private mainLabel: Label | null = null;
    private topLabel: Label | null = null;
    private bottomLabel: Label | null = null;
    private diamondGfx: Graphics | null = null;

    // Color palette matched to the user's gameplay reference screenshot
    private readonly colorFaceBg = new Color(255, 248, 233, 255);      // Warm cream #FFF8E9
    private readonly colorFaceBorder = new Color(224, 204, 174, 255);  // Soft beige #E0CCAE
    private readonly colorBackBg = new Color(244, 146, 102, 255);      // Warm coral-orange #F49266
    private readonly colorBackInner = new Color(235, 124, 78, 255);    // Darker diamond pattern
    private readonly colorGoldTab = new Color(255, 212, 0, 255);       // Bright gold #FFD400
    private readonly colorGoldBorder = new Color(218, 165, 0, 255);    // Deep gold #DAA500
    private readonly colorShadow = new Color(18, 62, 120, 75);         // Soft blue shadow on playfield
    private readonly colorHint = new Color(255, 224, 64, 255);         // Pulsing gold glow
    private readonly colorSelected = new Color(56, 212, 255, 255);     // Bright cyan-blue highlight border #38D4FF
    private readonly colorTextDark = new Color(98, 60, 37, 255);        // Exact sampled #623C25 cocoa-espresso
    private readonly colorTextMuted = new Color(157, 97, 41, 255);

    public configure(width: number, height: number): void {
        this.width = width;
        this.height = height;
        this.node.layer = Layers.Enum.UI_2D;
        const ut = this.getComponent(UITransform) ?? this.addComponent(UITransform);
        ut.setContentSize(width, height);
        this.ensureLayers();
    }

    private ensureLayers(): void {
        if (this.bodyGfx) {
            return;
        }
        this.shadowGfx = this.createGraphicsChild('Shadow', this.width, this.height);
        this.bodyGfx = this.createGraphicsChild('Body', this.width, this.height);

        // High-res 2x Retina card_back.png sprite matching Screenshot 2 palm-fan pattern
        const backNode = new Node('CardBackSprite');
        backNode.layer = Layers.Enum.UI_2D;
        const backUT = backNode.addComponent(UITransform);
        backUT.setContentSize(this.width, this.height);
        const sp = backNode.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        backNode.active = false;
        this.node.addChild(backNode);
        this.backSpriteNode = backNode;
        this.backSprite = sp;
        this.ensureBackFrameLoaded();

        // High-res 2x Retina card_face.png (exact silky #FFF9EF -> #FFECCB vertical gradient!)
        const faceNode = new Node('CardFaceSprite');
        faceNode.layer = Layers.Enum.UI_2D;
        faceNode.addComponent(UITransform).setContentSize(this.width, this.height);
        const fsp = faceNode.addComponent(Sprite);
        fsp.sizeMode = Sprite.SizeMode.CUSTOM;
        faceNode.active = false;
        this.node.addChild(faceNode);
        this.faceSpriteNode = faceNode;
        this.faceSprite = fsp;
        this.ensureFaceFrameLoaded();

        this.badgeGfx = this.createGraphicsChild('Badge', this.width, this.height);
        this.diamondGfx = this.createGraphicsChild('Diamond', this.width, this.height);

        this.mainLabel = this.createLabelChild('MainWord', 0, 0, this.width - 28, this.height * 0.48, 46, true);
        this.topLabel = this.createLabelChild('TopCategory', 0, this.height * 0.5 - 4, this.width - 20, 52, 32, true);
        this.bottomLabel = this.createLabelChild('BottomProgress', 0, -this.height * 0.5 + 42, this.width - 40, 48, 32, true);
    }

    private createGraphicsChild(name: string, w: number, h: number): Graphics {
        const child = new Node(name);
        child.layer = Layers.Enum.UI_2D;
        child.addComponent(UITransform).setContentSize(w, h);
        this.node.addChild(child);
        return child.addComponent(Graphics);
    }

    private createLabelChild(
        name: string,
        x: number,
        y: number,
        w: number,
        h: number,
        fontSize: number,
        bold: boolean
    ): Label {
        const child = new Node(name);
        child.layer = Layers.Enum.UI_2D;
        child.setPosition(x, y, 0);
        child.addComponent(UITransform).setContentSize(w, h);
        this.node.addChild(child);

        const lbl = child.addComponent(Label);
        lbl.fontSize = fontSize;
        lbl.lineHeight = Math.round(fontSize * 1.15);
        lbl.isBold = bold;
        lbl.color = this.colorTextDark;
        lbl.horizontalAlign = Label.HorizontalAlign.CENTER;
        lbl.verticalAlign = Label.VerticalAlign.CENTER;
        lbl.overflow = Label.Overflow.SHRINK;
        lbl.enableWrapText = true;
        return lbl;
    }

    private ensureBackFrameLoaded(): void {
        if (CardRenderer.cachedBackFrame) {
            if (this.backSprite && this.backSprite.isValid) {
                this.backSprite.spriteFrame = CardRenderer.cachedBackFrame;
            }
            return;
        }
        // Queue this card so EVERY card updates instantly the moment card_back.png finishes loading!
        CardRenderer.backFrameWaiters.push((sf: SpriteFrame) => {
            if (this.backSprite && this.backSprite.isValid) {
                this.backSprite.spriteFrame = sf;
                if (this.backSpriteNode && this.bodyGfx) {
                    const card = this.node.getComponent('Card') as { data?: CardData } | null;
                    if (!card?.data?.faceUp) {
                        this.bodyGfx.clear();
                        this.backSpriteNode.active = true;
                    }
                }
            }
        });
        if (CardRenderer.backFrameLoading) {
            return;
        }
        CardRenderer.backFrameLoading = true;
        resources.load('branding/card_back/spriteFrame', SpriteFrame, (err, sf) => {
            CardRenderer.backFrameLoading = false;
            if (!err && sf) {
                CardRenderer.cachedBackFrame = sf;
                const waiters = CardRenderer.backFrameWaiters.splice(0, CardRenderer.backFrameWaiters.length);
                for (const cb of waiters) {
                    cb(sf);
                }
            } else {
                CardRenderer.backFrameWaiters.length = 0;
            }
        });
    }

    private ensureFaceFrameLoaded(): void {
        if (CardRenderer.cachedFaceFrame) {
            if (this.faceSprite && this.faceSprite.isValid) {
                this.faceSprite.spriteFrame = CardRenderer.cachedFaceFrame;
            }
            return;
        }
        CardRenderer.faceFrameWaiters.push((sf: SpriteFrame) => {
            if (this.faceSprite && this.faceSprite.isValid) {
                this.faceSprite.spriteFrame = sf;
                const card = this.node.getComponent('Card') as { data?: CardData } | null;
                if (card?.data?.faceUp && card.data.type !== 'category' && this.faceSpriteNode) {
                    this.faceSpriteNode.active = true;
                }
            }
        });
        if (CardRenderer.faceFrameLoading) {
            return;
        }
        CardRenderer.faceFrameLoading = true;
        resources.load('branding/card_face/spriteFrame', SpriteFrame, (err, sf) => {
            CardRenderer.faceFrameLoading = false;
            if (!err && sf) {
                CardRenderer.cachedFaceFrame = sf;
                const waiters = CardRenderer.faceFrameWaiters.splice(0, CardRenderer.faceFrameWaiters.length);
                for (const cb of waiters) {
                    cb(sf);
                }
            } else {
                CardRenderer.faceFrameWaiters.length = 0;
            }
        });
    }

    public render(data: CardData, opts: CardRenderOptions = {}): void {
        this.ensureLayers();

        const w = this.width;
        const h = this.height;
        const r = Math.min(28, w * 0.1);

        // Soft drop shadow
        const sg = this.shadowGfx!;
        sg.clear();
        sg.fillColor = this.colorShadow;
        sg.roundRect(-w * 0.5 + 4, -h * 0.5 - 10, w, h, r);
        sg.fill();

        const bg = this.bodyGfx!;
        const badge = this.badgeGfx!;
        const dg = this.diamondGfx!;
        bg.clear();
        badge.clear();
        dg.clear();
        // Keep unused Graphics nodes inactive so Cocos skips empty Graphics mesh submission on mobile GPUs
        bg.node.active = false;
        badge.node.active = false;
        dg.node.active = false;

        this.mainLabel!.string = '';
        this.topLabel!.string = '';
        this.bottomLabel!.string = '';
        this.mainLabel!.node.angle = 0;

        // Face-down patterned coral-peach card back (2x Retina palm-fan card_back.png!)
        if (!data.faceUp) {
            if (this.faceSpriteNode) {
                this.faceSpriteNode.active = false;
            }
            if (this.backSpriteNode && this.backSprite) {
                if (CardRenderer.cachedBackFrame) {
                    this.backSprite.spriteFrame = CardRenderer.cachedBackFrame;
                } else {
                    bg.node.active = true;
                    // Fallback coral base while card_back.png finishes async load
                    bg.fillColor = Color.WHITE;
                    bg.roundRect(-w * 0.5, -h * 0.5, w, h, r);
                    bg.fill();
                    bg.fillColor = new Color(247, 152, 114, 255);
                    bg.roundRect(-w * 0.5 + 11, -h * 0.5 + 11, w - 22, h - 22, Math.max(8, r - 8));
                    bg.fill();
                    this.ensureBackFrameLoaded();
                }
                this.backSpriteNode.active = true;
            }
            return;
        }

        if (this.backSpriteNode) {
            this.backSpriteNode.active = false;
        }
        if (this.faceSpriteNode) {
            this.faceSpriteNode.active = false;
        }

        // Face-up cream card body
        const isCategory = data.type === 'category';
        const isHighlighted = !!(opts.selected || opts.hinted);
        const showActiveWordHeader = isCategory && !!opts.categoryProgressText && opts.categoryProgressText.indexOf('0/') !== 0;

        if (isCategory && showActiveWordHeader && !opts.selected && !opts.hinted) {
            bg.node.active = true;
            // Exact match to Screenshot 2 ("Tree" floating tab + white-bordered "Branch" 2/4 card)
            // Seamless warm cream face — NO abrupt horizontal seam line!
            bg.fillColor = new Color(214, 204, 190, 255);
            bg.roundRect(-w * 0.5, -h * 0.5 - 3, w, h + 3, r);
            bg.fill();

            bg.fillColor = Color.WHITE;
            bg.roundRect(-w * 0.5, -h * 0.5 + 2, w, h - 2, r);
            bg.fill();

            const frame = 12;
            bg.fillColor = new Color(255, 248, 234, 255); // Clean seamless #FFF8EA
            bg.roundRect(-w * 0.5 + frame, -h * 0.5 + frame + 2, w - frame * 2, h - frame * 2 - 2, Math.max(12, r - 8));
            bg.fill();
        } else if (isCategory && !opts.selected && !opts.hinted) {
            bg.node.active = true;
            // Exact match to Screenshot 2: thick 3D sunlit gold rounded frame
            // (deep amber bottom lip #EEA012 + bright yellow-gold main rim #FFD62A + seamless warm cream face)
            bg.fillColor = new Color(238, 160, 18, 255);
            bg.roundRect(-w * 0.5, -h * 0.5 - 3, w, h + 3, r);
            bg.fill();

            bg.fillColor = new Color(255, 214, 42, 255);
            bg.roundRect(-w * 0.5, -h * 0.5 + 3, w, h - 3, r);
            bg.fill();

            const frame = 14;
            bg.fillColor = new Color(255, 248, 234, 255); // Clean seamless #FFF8EA (no seam box!)
            bg.roundRect(-w * 0.5 + frame, -h * 0.5 + frame + 2, w - frame * 2, h - frame * 2 - 2, Math.max(12, r - 10));
            bg.fill();
        } else {
            // Exact match to Actor screenshot: silky 2x Retina card_face.png gradient (#FFF9EF -> #FFECCB)
            if (this.faceSpriteNode && this.faceSprite && CardRenderer.cachedFaceFrame) {
                this.faceSprite.spriteFrame = CardRenderer.cachedFaceFrame;
                this.faceSpriteNode.active = true;
            } else {
                bg.node.active = true;
                bg.fillColor = Color.WHITE;
                bg.roundRect(-w * 0.5, -h * 0.5 + 2, w, h - 2, r);
                bg.fill();
                const frame = 12;
                bg.fillColor = new Color(255, 245, 228, 255);
                bg.roundRect(-w * 0.5 + frame, -h * 0.5 + frame + 2, w - frame * 2, h - frame * 2 - 2, Math.max(12, r - 8));
                bg.fill();
                this.ensureFaceFrameLoaded();
            }

            if (isHighlighted) {
                badge.node.active = true;
                badge.lineWidth = 12;
                badge.strokeColor = opts.selected ? this.colorSelected : this.colorHint;
                badge.roundRect(-w * 0.5, -h * 0.5, w, h, r);
                badge.stroke();
            }
        }

        if (isCategory) {
            if (opts.wasteSidePeek) {
                // Crisp vertical title centered inside the slim right strip of the waste fan
                this.mainLabel!.node.setPosition(w * 0.37, 0, 0);
                this.mainLabel!.node.angle = -90;
                this.mainLabel!.string = data.categoryName;
                this.mainLabel!.color = new Color(96, 66, 44, 255);
                this.mainLabel!.fontSize = data.categoryName.length > 7 ? 32 : 38;
                this.topLabel!.string = '';
                this.bottomLabel!.string = '';
                return;
            }
            if (showActiveWordHeader) {
                badge.node.active = true;
                // Exact match to Screenshot 2: floating gold pill cleanly ABOVE the white card top edge
                const tabW = w * 0.94;
                const tabH = 60;
                const tabY = h * 0.5 + 34;

                // Subtle drop shadow + amber lower bevel + sunlit gold pill
                badge.fillColor = new Color(18, 62, 118, 65);
                badge.roundRect(-tabW * 0.5, tabY - tabH * 0.5 - 5, tabW, tabH, tabH * 0.45);
                badge.fill();

                badge.fillColor = new Color(216, 152, 8, 255);
                badge.roundRect(-tabW * 0.5, tabY - tabH * 0.5 - 2, tabW, tabH, tabH * 0.45);
                badge.fill();

                badge.fillColor = new Color(255, 216, 38, 255);
                badge.roundRect(-tabW * 0.5, tabY - tabH * 0.5 + 2, tabW, tabH - 4, tabH * 0.45);
                badge.fill();

                this.topLabel!.node.setPosition(0, tabY + 2, 0);
                this.topLabel!.string = opts.categoryTitleText ?? data.categoryName;
                this.topLabel!.color = new Color(86, 56, 34, 255);
                this.topLabel!.fontSize = 34;

                this.mainLabel!.node.setPosition(0, 6, 0);
                this.mainLabel!.string = data.word;
                this.mainLabel!.color = new Color(90, 60, 40, 255);
                this.mainLabel!.fontSize = data.word.length > 9 ? 40 : 50;

                this.bottomLabel!.node.setPosition(0, -h * 0.5 + 52, 0);
                this.bottomLabel!.string = opts.categoryProgressText ?? `0/${data.totalInCategory}`;
                this.bottomLabel!.color = new Color(157, 97, 41, 255);
                this.bottomLabel!.fontSize = 36;
            } else {
                dg.node.active = true;
                // Exact match to Screenshot 2 ("Birds" 0/5):
                // - Clean rounded card with NO protruding yellow tab
                // - Concave 4-point shaded gold diamond emblem above title
                // - Bold espresso category name
                // - Warm golden-brown "0/N" counter at bottom (NO "CATEGORY" text!)
                const dY = 82;
                const dOuter = 44;
                const dCtrl = 14;

                const drawConcaveDiamond = (oy: number, size: number, ctrl: number) => {
                    dg.moveTo(0, oy + size);
                    dg.quadraticCurveTo(ctrl, oy + ctrl, size * 0.88, oy);
                    dg.quadraticCurveTo(ctrl, oy - ctrl, 0, oy - size);
                    dg.quadraticCurveTo(-ctrl, oy - ctrl, -size * 0.88, oy);
                    dg.quadraticCurveTo(-ctrl, oy + ctrl, 0, oy + size);
                    dg.close();
                };

                // Warm amber-brown outer rim / lower bevel
                dg.fillColor = new Color(216, 134, 8, 255);
                drawConcaveDiamond(dY - 3, dOuter, dCtrl);
                dg.fill();

                // Bright sunlit gold body
                dg.fillColor = new Color(255, 204, 24, 255);
                drawConcaveDiamond(dY + 1, dOuter - 4, dCtrl - 2);
                dg.fill();

                // Soft lemon top highlight facet
                dg.fillColor = new Color(255, 236, 118, 200);
                dg.moveTo(0, dY + dOuter - 6);
                dg.quadraticCurveTo(dCtrl - 3, dY + dCtrl - 2, (dOuter - 6) * 0.72, dY + 2);
                dg.quadraticCurveTo(0, dY + 8, -(dOuter - 6) * 0.72, dY + 2);
                dg.quadraticCurveTo(-(dCtrl - 3), dY + dCtrl - 2, 0, dY + dOuter - 6);
                dg.close();
                dg.fill();

                this.topLabel!.string = '';

                this.mainLabel!.node.setPosition(0, -10, 0);
                this.mainLabel!.string = opts.categoryTitleText ?? data.categoryName;
                this.mainLabel!.color = new Color(85, 54, 36, 255); // #553624
                this.mainLabel!.fontSize = (opts.categoryTitleText ?? data.categoryName).length > 8 ? 46 : 54;

                this.bottomLabel!.node.setPosition(0, -h * 0.5 + 52, 0);
                this.bottomLabel!.string = opts.categoryProgressText ?? `0/${data.totalInCategory}`;
                this.bottomLabel!.color = new Color(157, 94, 35, 255); // #9D5E23
                this.bottomLabel!.fontSize = 36;
            }
        } else {
            if (opts.wasteSidePeek) {
                // Crisp vertical rotated text neatly centered inside the slim exposed right strip of the waste fan
                const peekText = isCategory ? data.categoryName : data.word;
                this.mainLabel!.node.setPosition(w * 0.37, 0, 0);
                this.mainLabel!.node.angle = -90;
                this.mainLabel!.string = peekText;
                this.mainLabel!.color = new Color(96, 66, 44, 255);
                this.mainLabel!.fontSize = peekText.length > 7 ? 32 : 38;
                this.topLabel!.string = '';
                this.bottomLabel!.string = '';
                return;
            }
            // Ordinary word card
            this.mainLabel!.node.setPosition(0, 0, 0);
            this.mainLabel!.node.angle = 0;
            this.mainLabel!.string = data.word;
            this.mainLabel!.color = this.colorTextDark;
            this.mainLabel!.fontSize = data.word.length > 8 ? 44 : 54;
            this.bottomLabel!.string = '';
            this.topLabel!.string = '';
        }
    }
}
