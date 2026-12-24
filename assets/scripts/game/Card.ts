import { _decorator, Component, Vec3 } from 'cc';
import { CardData, CardZone } from './GameTypes';
import { CardRenderer } from './CardRenderer';

const { ccclass } = _decorator;

/**
 * Runtime card component holding card state and delegating visual rendering to CardRenderer.
 */
@ccclass('Card')
export class Card extends Component {
    public data!: CardData;
    public zone: CardZone = 'tableau';
    public zoneIndex: number = 0;
    public isSelected: boolean = false;
    public isHinted: boolean = false;
    /** Canonical resting board position so repeated shake/invalid animations can NEVER drift the card. */
    public homePos: Vec3 = new Vec3();

    private renderer: CardRenderer | null = null;

    public init(data: CardData, width: number, height: number): void {
        this.data = data;
        this.renderer = this.getComponent(CardRenderer) ?? this.addComponent(CardRenderer);
        this.renderer.configure(width, height);
        this.refreshVisual();
    }

    public setFaceUp(faceUp: boolean): void {
        if (this.data.faceUp === faceUp) {
            return;
        }
        this.data.faceUp = faceUp;
        this.refreshVisual();
    }

    public setSelected(selected: boolean): void {
        this.isSelected = selected;
        this.refreshVisual();
    }

    public setHinted(hinted: boolean): void {
        this.isHinted = hinted;
        this.refreshVisual();
    }

    public refreshVisual(categoryProgressText?: string, categoryTitleText?: string, wasteSidePeek = false): void {
        if (!this.renderer || !this.data) {
            return;
        }
        this.renderer.render(this.data, {
            selected: this.isSelected,
            hinted: this.isHinted,
            categoryProgressText,
            categoryTitleText,
            wasteSidePeek,
        });
    }
}
