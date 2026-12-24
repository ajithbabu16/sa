import { _decorator, Color, Component, Graphics, Label, Layers, Node, UITransform, Vec2 } from 'cc';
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
    private readonly colorSelected = new Color(56, 212, 255, 255);     // Bright cyan-blue highlight border #38D4FF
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
        this.mainLabel!.node.angle = 0;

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
        const isCategory = data.type === 'category';
        const isHighlighted = !!(opts.selected || opts.hinted);
        const showActiveWordHeader = isCategory && !!opts.categoryProgressText && opts.categoryProgressText.indexOf('0/') !== 0;

        if (isCategory && showActiveWordHeader && !opts.selected && !opts.hinted) {
            // Exact match to Screenshot 2 ("Tree" floating tab + white-bordered "Branch" 2/4 card)
            bg.fillColor = new Color(214, 204, 190, 255); // Subtle lower edge bevel
            bg.roundRect(-w * 0.5, -h * 0.5 - 3, w, h + 3, r);
            bg.fill();

            bg.fillColor = Color.WHITE; // Crisp pure white outer frame
            bg.roundRect(-w * 0.5, -h * 0.5 + 2, w, h - 2, r);
            bg.fill();

            const frame = 11;
            bg.fillColor = new Color(255, 250, 240, 255); // Smooth warm ivory body
            bg.roundRect(-w * 0.5 + frame, -h * 0.5 + frame + 2, w - frame * 2, h - frame * 2 - 2, Math.max(12, r - 8));
            bg.fill();

            bg.fillColor = new Color(255, 238, 214, 145); // Soft warm peach-cream lower tint
            bg.roundRect(-w * 0.5 + frame, -h * 0.5 + frame + 2, w - frame * 2, h * 0.38, Math.max(10, r - 8));
            bg.fill();
        } else if (isCategory && !opts.selected && !opts.hinted) {
            // Exact match to Screenshot 2: thick 3D sunlit gold rounded frame
            // (deep amber bottom lip #F0A314 + bright yellow-gold main rim #FFD82B + warm cream face #FFF9EC)
            bg.fillColor = new Color(238, 160, 18, 255); // #EEA012 bottom amber depth
            bg.roundRect(-w * 0.5, -h * 0.5 - 3, w, h + 3, r);
            bg.fill();

            bg.fillColor = new Color(255, 214, 42, 255); // #FFD62A bright sunlit gold frame
            bg.roundRect(-w * 0.5, -h * 0.5 + 3, w, h - 3, r);
            bg.fill();

            // Subtle warm cream inner face inset (14px thick gold border!)
            const frame = 14;
            bg.fillColor = new Color(255, 249, 236, 255); // #FFF9EC
            bg.roundRect(-w * 0.5 + frame, -h * 0.5 + frame + 2, w - frame * 2, h - frame * 2 - 2, Math.max(12, r - 10));
            bg.fill();

            // Very soft warm cream-apricot tint near bottom edge (matches Screenshot 2!)
            bg.fillColor = new Color(255, 241, 214, 150);
            bg.roundRect(-w * 0.5 + frame, -h * 0.5 + frame + 2, w - frame * 2, h * 0.34, Math.max(10, r - 10));
            bg.fill();
        } else {
            // Exact match to Screenshot 2: crisp pure white outer rounded border + warm cream face
            bg.fillColor = new Color(214, 204, 190, 255); // Subtle lower bevel
            bg.roundRect(-w * 0.5, -h * 0.5 - 3, w, h + 3, r);
            bg.fill();

            bg.fillColor = Color.WHITE; // Crisp pure white outer frame
            bg.roundRect(-w * 0.5, -h * 0.5 + 2, w, h - 2, r);
            bg.fill();

            const frame = 12;
            bg.fillColor = new Color(255, 250, 240, 255); // Smooth warm ivory body
            bg.roundRect(-w * 0.5 + frame, -h * 0.5 + frame + 2, w - frame * 2, h - frame * 2 - 2, Math.max(12, r - 8));
            bg.fill();

            // Soft peach-cream blush near bottom edge
            bg.fillColor = new Color(255, 238, 214, 140);
            bg.roundRect(-w * 0.5 + frame, -h * 0.5 + frame + 2, w - frame * 2, h * 0.36, Math.max(10, r - 8));
            bg.fill();

            if (isHighlighted) {
                bg.lineWidth = 12;
                bg.strokeColor = opts.selected ? this.colorSelected : this.colorHint;
                bg.roundRect(-w * 0.5, -h * 0.5, w, h, r);
                bg.stroke();
            }
        }

        if (isCategory) {
            if (opts.wasteSidePeek) {
                // Show category title vertically centered inside the slim right strip of the waste fan
                this.mainLabel!.node.setPosition(w * 0.375, 0, 0);
                this.mainLabel!.node.angle = -90;
                this.mainLabel!.string = data.categoryName;
                this.mainLabel!.color = new Color(104, 72, 48, 255);
                this.mainLabel!.fontSize = data.categoryName.length > 9 ? 28 : 32;
                this.topLabel!.string = '';
                this.bottomLabel!.string = '';
                return;
            }
            if (showActiveWordHeader) {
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
                this.mainLabel!.fontSize = (opts.categoryTitleText ?? data.categoryName).length > 9 ? 40 : 48;

                this.bottomLabel!.node.setPosition(0, -h * 0.5 + 52, 0);
                this.bottomLabel!.string = opts.categoryProgressText ?? `0/${data.totalInCategory}`;
                this.bottomLabel!.color = new Color(157, 94, 35, 255); // #9D5E23
                this.bottomLabel!.fontSize = 36;
            }
        } else {
            if (opts.wasteSidePeek) {
                // Vertical rotated text neatly centered inside the slim exposed right strip of the waste fan
                const peekText = isCategory ? data.categoryName : data.word;
                this.mainLabel!.node.setPosition(w * 0.375, 0, 0);
                this.mainLabel!.node.angle = -90;
                this.mainLabel!.string = peekText;
                this.mainLabel!.color = new Color(104, 72, 48, 255);
                this.mainLabel!.fontSize = peekText.length > 9 ? 28 : 32;
                this.topLabel!.string = '';
                this.bottomLabel!.string = '';
                return;
            }
            // Ordinary word card
            this.mainLabel!.node.setPosition(0, 0, 0);
            this.mainLabel!.node.angle = 0;
            this.mainLabel!.string = data.word;
            this.mainLabel!.color = this.colorTextDark;
            this.mainLabel!.fontSize = data.word.length > 9 ? 36 : 44;
            this.bottomLabel!.string = '';
            this.topLabel!.string = '';
        }
    }
}
