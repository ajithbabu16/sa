import { _decorator, Color, Component, Graphics, UITransform } from 'cc';

const { ccclass, property } = _decorator;

/**
 * Draws the interlocking coral-peach botanical leaf / woodgrain pattern
 * scaled cleanly for the 312 x 424 card interior on the 1440 x 3200 design canvas.
 */
@ccclass('CardBackWoodPattern')
export class CardBackWoodPattern extends Component {
    @property(Graphics)
    public graphics: Graphics | null = null;

    // Space between the white card border and the pattern.
    @property
    public innerPadding = 18;

    // Pattern spacing (proportional to 312 x 424 card size).
    @property
    public horizontalSpacing = 58;

    @property
    public verticalSpacing = 66;

    // Size of each elongated leaf / woodgrain motif.
    @property
    public motifWidth = 30;

    @property
    public motifHeight = 34;

    // Soft peach line colour (#FFE0C2) & opacity (75 / 255).
    @property
    public patternOpacity = 75;

    @property
    public lineThickness = 3.2;

    private uiTransform: UITransform | null = null;

    protected onLoad(): void {
        this.uiTransform = this.getComponent(UITransform);
        if (!this.graphics) {
            this.graphics = this.getComponent(Graphics);
        }
        this.drawPattern();
    }

    public drawPattern(): void {
        if (!this.uiTransform) {
            this.uiTransform = this.getComponent(UITransform);
        }
        if (!this.graphics) {
            this.graphics = this.getComponent(Graphics);
        }
        if (!this.graphics || !this.uiTransform) {
            return;
        }

        const g = this.graphics;
        g.clear();

        const width = this.uiTransform.width;
        const height = this.uiTransform.height;

        const left = -width / 2 + this.innerPadding;
        const right = width / 2 - this.innerPadding;
        const bottom = -height / 2 + this.innerPadding;
        const top = height / 2 - this.innerPadding;

        const usableWidth = right - left;
        const usableHeight = top - bottom;
        if (usableWidth <= 0 || usableHeight <= 0) {
            return;
        }

        // Soft peach pattern lines (#FFE0C2, opacity 75/255).
        g.strokeColor = new Color(255, 224, 194, this.patternOpacity);
        g.lineWidth = this.lineThickness;
        g.lineCap = Graphics.LineCap.ROUND;
        g.lineJoin = Graphics.LineJoin.ROUND;

        const halfW = this.motifWidth;
        const halfH = this.motifHeight;
        const startX = left + halfW;
        const startY = bottom + halfH;

        const columns = Math.ceil(usableWidth / this.horizontalSpacing) + 2;
        const rows = Math.ceil(usableHeight / this.verticalSpacing) + 2;

        for (let row = 0; row < rows; row++) {
            const rowOffset = row % 2 === 0 ? 0 : this.horizontalSpacing / 2;

            for (let col = 0; col < columns; col++) {
                const cx = startX + col * this.horizontalSpacing + rowOffset;
                const cy = startY + row * this.verticalSpacing;

                if (
                    cx - halfW < left ||
                    cx + halfW > right ||
                    cy - halfH < bottom ||
                    cy + halfH > top
                ) {
                    continue;
                }

                this.drawLeafMotif(cx, cy, halfW, halfH);
            }
        }

        this.drawConnectingCurves(left, right, bottom, top);
    }

    /** Draws one elongated leaf / woodgrain shape using two smooth Bezier curves + central vein. */
    private drawLeafMotif(cx: number, cy: number, w: number, h: number): void {
        const g = this.graphics!;

        g.moveTo(cx, cy + h);
        g.bezierCurveTo(
            cx - w * 0.25,
            cy + h * 0.45,
            cx - w,
            cy - h * 0.35,
            cx,
            cy - h
        );
        g.bezierCurveTo(
            cx + w,
            cy - h * 0.35,
            cx + w * 0.25,
            cy + h * 0.45,
            cx,
            cy + h
        );
        g.stroke();

        // Fine central vein
        g.moveTo(cx, cy + h * 0.72);
        g.lineTo(cx, cy - h * 0.72);
        g.stroke();
    }

    /** Adds soft diagonal connecting curves to create the repeating woven woodgrain texture. */
    private drawConnectingCurves(left: number, right: number, bottom: number, top: number): void {
        const g = this.graphics!;
        const spacingX = this.horizontalSpacing;
        const spacingY = this.verticalSpacing;

        for (let y = bottom + spacingY; y < top - spacingY; y += spacingY) {
            for (let x = left + spacingX; x < right - spacingX; x += spacingX) {
                g.moveTo(x, y);
                g.bezierCurveTo(
                    x + spacingX * 0.25,
                    y + spacingY * 0.35,
                    x + spacingX * 0.65,
                    y + spacingY * 0.35,
                    x + spacingX,
                    y + spacingY
                );
                g.stroke();

                g.moveTo(x, y);
                g.bezierCurveTo(
                    x + spacingX * 0.25,
                    y - spacingY * 0.35,
                    x + spacingX * 0.65,
                    y - spacingY * 0.35,
                    x + spacingX,
                    y - spacingY
                );
                g.stroke();
            }
        }
    }

    /** Call this if the card dimensions change. */
    public refreshPattern(): void {
        this.drawPattern();
    }
}
