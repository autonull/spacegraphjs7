import type { SpaceGraph } from '../SpaceGraph';
import type { NodeSpec } from '../types';
import { WidgetNode, type WidgetNodeData } from './WidgetNode';

export interface ToggleNodeData extends WidgetNodeData {
    value?: boolean;
    onColor?: number;
    offColor?: number;
    onToggle?: (value: boolean) => void;
}

export class ToggleNode extends WidgetNode {
    static readonly typeName: string = 'ToggleNode';
    private _onColor = 0x44ff88;
    private _offColor = 0x666666;
    private _onToggle: ((value: boolean) => void) | undefined = undefined;

    constructor(sg: SpaceGraph | undefined, spec: NodeSpec) {
        const data = spec.data as ToggleNodeData;
        super(sg, spec, data);

        this._value = data?.value ?? false;
        this._onColor = data?.onColor ?? this._onColor;
        this._offColor = data?.offColor ?? this._offColor;
        this._onToggle = data?.onToggle;

        this.syncColor();
        this.initLabel(data);
    }

    private _value = false;

    get value(): boolean {
        return this._value;
    }

    set value(v: boolean) {
        this._value = v;
        this.syncColor();
        this.updateLabel();
    }

    onPointerDown(): void {
        if (this._disabled) return;
        this._value = !this._value;
        this.syncColor();
        this.updateLabel();

        if (this._onToggle) {
            this._onToggle(this._value);
        }
        this.sg?.events.emit('node:click', { node: this });
    }

    onPointerUp(): void {}

    protected applyData(data: WidgetNodeData): void {
        const toggle = data as ToggleNodeData;
        if (toggle.value !== undefined) this.value = toggle.value;
        if (toggle.onColor !== undefined) {
            this._onColor = toggle.onColor;
            if (this._value) this.syncColor();
        }
        if (toggle.offColor !== undefined) {
            this._offColor = toggle.offColor;
            if (!this._value) this.syncColor();
        }
        if (toggle.onToggle !== undefined) this._onToggle = toggle.onToggle;
    }

    private syncColor(): void {
        this.baseMaterial.color.setHex(this._value ? this._onColor : this._offColor);
    }

    protected getBaseColor(data: WidgetNodeData | undefined): number {
        // During `super()` the fields below are not initialised yet.
        const toggle = data as ToggleNodeData | undefined;
        const value = toggle?.value ?? this._value;
        return value
            ? (toggle?.onColor ?? this._onColor ?? 0x44ff88)
            : (toggle?.offColor ?? this._offColor ?? 0x666666);
    }

    protected getHoverColor(): number {
        return this._value ? this._offColor : this._onColor;
    }

    protected createLabelContent(ctx: CanvasRenderingContext2D): void {
        this.drawLabelText(
            ctx,
            this._value ? 'ON' : 'OFF',
            'bold 16px Arial',
            this._width / 2,
            this._height / 2,
        );
    }

    protected getLabelText(): string {
        return this._value ? 'ON' : 'OFF';
    }
}
