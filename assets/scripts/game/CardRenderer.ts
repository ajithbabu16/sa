import { _decorator, Color, Component, Graphics, Label, Layers, Node, UITransform, Vec2 } from 'cc';
import { CardData } from './GameTypes';

const { ccclass } = _decorator;

export interface CardRenderOptions {
    selected?: boolean;
    hinted?: boolean;
    categoryProgressText?: string;
    categoryTitleText?: string;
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

    private shadowGfx: Graphics | null = null;
    private bodyGfx: Graphics | null = null;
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
    private readonly colorSelected = new Color(72, 226, 255, 255);     // Bright cyan selection border
    private readonly colorTextDark = new Color(74, 54, 40, 255);       // Warm espresso #4A3628
    private readonly colorTextMuted = new Color(105, 80, 58, 255);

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

        this.mainLabel!.string = '';
        this.topLabel!.string = '';
        this.bottomLabel!.string = '';

        // Face-down patterned orange card back
        if (!data.faceUp) {
            bg.fillColor = Color.WHITE;
            bg.roundRect(-w * 0.5, -h * 0.5, w, h, r);
            bg.fill();

            const pad = 10;
            bg.fillColor = this.colorBackBg;
            bg.roundRect(-w * 0.5 + pad, -h * 0.5 + pad, w - pad * 2, h - pad * 2, Math.max(8, r - 6));
            bg.fill();

            // Subtle woven diamond motif on back
            badge.fillColor = this.colorBackInner;
            const cols = 3;
            const rows = 4;
            const stepX = (w - pad * 4) / cols;
            const stepY = (h - pad * 4) / rows;
            for (let row = 0; row < rows; row++) {
                for (let col = 0; col < cols; col++) {
                    const cx = -w * 0.5 + pad * 2 + stepX * (col + 0.5);
                    const cy = -h * 0.5 + pad * 2 + stepY * (row + 0.5);
                    const dw = stepX * 0.28;
                    const dh = stepY * 0.28;
                    badge.moveTo(cx, cy + dh);
                    badge.lineTo(cx + dw, cy);
                    badge.lineTo(cx, cy - dh);
                    badge.lineTo(cx - dw, cy);
                    badge.close();
                    badge.fill();
                }
            }
            return;
        }

        // Face-up cream card body
        bg.fillColor = this.colorFaceBg;
        bg.roundRect(-w * 0.5, -h * 0.5, w, h, r);
        bg.fill();

        const isCategory = data.type === 'category';
        const isHighlighted = !!(opts.selected || opts.hinted);

        bg.lineWidth = isHighlighted ? 12 : isCategory ? 10 : 6;
        bg.strokeColor = opts.selected
            ? this.colorSelected
            : opts.hinted
                ? this.colorHint
                : isCategory
                    ? this.colorGoldTab
                    : this.colorFaceBorder;
        bg.roundRect(-w * 0.5, -h * 0.5, w, h, r);
        bg.stroke();

        if (isCategory) {
            // Raised gold header pill matching the reference screenshot
            const tabW = w * 0.9;
            const tabH = 58;
            const tabY = h * 0.5 + 14;
            badge.fillColor = this.colorGoldTab;
            badge.strokeColor = this.colorGoldBorder;
            badge.lineWidth = 3;
            badge.roundRect(-tabW * 0.5, tabY - tabH * 0.5, tabW, tabH, 24);
            badge.fill();
            badge.stroke();

            this.topLabel!.node.setPosition(0, tabY, 0);
            this.topLabel!.string = opts.categoryTitleText ?? data.categoryName;
            this.topLabel!.color = this.colorTextDark;
            this.topLabel!.fontSize = 33;

            // Gold diamond emblem inside category card
            const dSize = 34;
            const dY = opts.categoryProgressText ? -10 : 48;
            if (!opts.categoryProgressText) {
                dg.fillColor = this.colorGoldTab;
                dg.strokeColor = this.colorGoldBorder;
                dg.lineWidth = 3;
                dg.moveTo(0, dY + dSize);
                dg.lineTo(dSize * 0.85, dY);
                dg.lineTo(0, dY - dSize);
                dg.lineTo(-dSize * 0.85, dY);
                dg.close();
                dg.fill();
                dg.stroke();
            }

            this.mainLabel!.node.setPosition(0, opts.categoryProgressText ? 6 : -36, 0);
            this.mainLabel!.string = opts.categoryProgressText ? data.word : data.categoryName;
            this.mainLabel!.color = this.colorTextDark;
            this.mainLabel!.fontSize = 44;
            this.mainLabel!.enableShadow = true;
            this.mainLabel!.shadowColor = new Color(255, 255, 255, 160);
            this.mainLabel!.shadowOffset = new Vec2(0, -1);
            this.mainLabel!.shadowBlur = 1;

            this.bottomLabel!.string = opts.categoryProgressText ?? 'CATEGORY';
            this.bottomLabel!.color = opts.categoryProgressText ? this.colorTextDark : this.colorTextMuted;
            this.bottomLabel!.fontSize = opts.categoryProgressText ? 34 : 22;
        } else {
            // Ordinary word card
            this.mainLabel!.node.setPosition(0, 0, 0);
            this.mainLabel!.string = data.word;
            this.mainLabel!.color = this.colorTextDark;
            this.mainLabel!.fontSize = data.word.length > 9 ? 36 : 44;
            this.bottomLabel!.string = '';
            this.topLabel!.string = '';
        }
    }
}
