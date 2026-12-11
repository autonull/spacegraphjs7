import type { SpaceGraph } from '../SpaceGraph';
import type { NodeSpec } from '../types';
import { WidgetNode, type WidgetNodeData } from './WidgetNode';

export interface ButtonNodeData extends WidgetNodeData {
    label?: string;
    color?: number;
    hoverColor?: number;
    pressedColor?: number;
    onClick?: () => void;
}

export class ButtonNode extends WidgetNode {
    static readonly typeName: string = 'ButtonNode';
    private _label = '';
    private _color = 0x4488ff;
    private _hoverColor = 0x66aaff;
    private _pressedColor = 0x2266dd;
    private _onClick: (() => void) | undefined = undefined;

    constructor(sg: SpaceGraph | undefined, spec: NodeSpec) {
        const data = spec.data as ButtonNodeData;
        super(sg, spec, data);

        this._label = data?.label ?? '';
        this._color = data?.color ?? this._color;
        this._hoverColor = data?.hoverColor ?? this._hoverColor;
        this._pressedColor = data?.pressedColor ?? this._pressedColor;
        this._onClick = data?.onClick;
        this.baseMaterial.color.setHex(this._color);
        this.initLabel(data);
    }

    onPointerUp(): void {
        if (this._isPressed) {
            this.onPointerUpCore();

            if (this._onClick) {
                this._onClick();
            }
            this.sg?.events.emit('node:click', { node: this });
        }
    }

    protected applyData(data: WidgetNodeData): void {
        const button = data as ButtonNodeData;
        if (button.color !== undefined) {
            this._color = button.color;
            this.baseMaterial.color.setHex(this._color);
        }
        if (button.hoverColor !== undefined) this._hoverColor = button.hoverColor;
        if (button.pressedColor !== undefined) this._pressedColor = button.pressedColor;
        if (button.label !== undefined) {
            this._label = button.label;
            this.updateLabel();
        }
        if (button.onClick !== undefined) this._onClick = button.onClick;
    }

    protected getBaseColor(data: WidgetNodeData | undefined): number {
        // During `super()` the fields below are not initialised yet; the spec
        // data (and the class default) carry the intended colour.
        return (data as ButtonNodeData | undefined)?.color ?? this._color ?? 0x4488ff;
    }

    protected getHoverColor(): number {
        return this._hoverColor;
    }

    protected getPressedColor(): number {
        return this._pressedColor;
    }

    protected createLabelContent(ctx: CanvasRenderingContext2D, text: string): void {
        this.drawLabelText(ctx, text, 'bold 32px Arial');
    }

    protected getLabelText(): string {
        return this._label;
    }
}
