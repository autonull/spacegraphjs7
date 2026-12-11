import { BoxGeometry, Mesh, MeshStandardMaterial, Raycaster } from 'three';
import type { HitResult } from '../core/Surface';
import type { SpaceGraph } from '../SpaceGraph';
import type { NodeSpec } from '../types';
import { clamp01 } from '../utils/math';
import { WidgetNode, type WidgetNodeData } from './WidgetNode';

export interface SliderNodeData extends WidgetNodeData {
    min?: number;
    max?: number;
    value?: number;
    color?: number;
    trackColor?: number;
    thumbColor?: number;
    showValue?: boolean;
    onChange?: (value: number) => void;
}

export class SliderNode extends WidgetNode {
    static readonly typeName: string = 'SliderNode';
    private _min = 0;
    private _max = 1;
    private _thumbSize = 20;
    private _showValue = true;
    readonly track!: Mesh;
    readonly thumb!: Mesh;
    readonly trackMaterial!: MeshStandardMaterial;
    readonly thumbMaterial!: MeshStandardMaterial;
    private _onChange: ((value: number) => void) | undefined = undefined;

    constructor(sg: SpaceGraph | undefined, spec: NodeSpec) {
        const data = spec.data as SliderNodeData;
        super(sg, spec, data);

        this._min = data?.min ?? this._min;
        this._max = data?.max ?? this._max;
        this._value = data?.value ?? this._value;
        this._showValue = data?.showValue ?? this._showValue;
        this._onChange = data?.onChange;
        this._thumbSize = this._height * 1.5;

        const trackColor = data?.trackColor ?? 0x333333;
        const thumbColor = data?.color ?? 0x4488ff;

        this.trackMaterial = new MeshStandardMaterial({ color: trackColor });
        this.thumbMaterial = new MeshStandardMaterial({ color: thumbColor });

        const trackGeom = new BoxGeometry(this._width, this._height, 4);
        this.track = new Mesh(trackGeom, this.trackMaterial);
        this.track.position.z = 0;

        const thumbGeom = new BoxGeometry(this._thumbSize, this._height, 6);
        this.thumb = new Mesh(thumbGeom, this.thumbMaterial);
        this.thumb.position.z = 1;
        this.updateThumbPosition();

        this.group.add(this.track);
        this.group.add(this.thumb);
        this.initLabel(data);

        this.baseMaterial.visible = false;
    }

    private _value = 0.5;

    get value(): number {
        return this._min + this._value * (this._max - this._min);
    }

    set value(v: number) {
        this._value = (v - this._min) / (this._max - this._min);
        this.updateThumbPosition();
        this.updateLabel();
    }

    hitTest(raycaster: Raycaster): HitResult | null {
        return (
            this.hitTestObject(raycaster, this.group, { normal: false }) ??
            this.hitTestHitAreas(raycaster)
        );
    }

    onPointerDown(): void {
        if (this._disabled) return;
        this._isPressed = true;
    }

    onPointerUp(): void {
        this._isPressed = false;
    }

    /** Keyboard adjustment by one step (1/20 of the range), for a focused slider. */
    onKeyboardAdjust(delta: 1 | -1): void {
        if (this._disabled) return;
        const step = (this._max - this._min) / 20;
        this.value = Math.min(this._max, Math.max(this._min, this.value + delta * step));
        if (this._onChange) this._onChange(this.value);
        this.sg?.events.emit('slider:change', { node: this, value: this.value });
    }

    onPointerMove(localX: number): void {
        if (this._isPressed) {
            this._value = this.valueFromX(localX);
            this.updateThumbPosition();
            this.updateLabel();

            if (this._onChange) {
                this._onChange(this.value);
            }
            this.sg?.events.emit('slider:change', { node: this, value: this.value });
        }
    }

    protected applyData(data: WidgetNodeData): void {
        const slider = data as SliderNodeData;
        if (slider.value !== undefined) this.value = slider.value;
        if (slider.min !== undefined) this._min = slider.min;
        if (slider.max !== undefined) this._max = slider.max;
        if (slider.width !== undefined || slider.height !== undefined) {
            this._thumbSize = this._height * 1.5;
            this.track.geometry.dispose();
            this.track.geometry = new BoxGeometry(this._width, this._height, 4);
            this.thumb.geometry.dispose();
            this.thumb.geometry = new BoxGeometry(this._thumbSize, this._height, 6);
            this.updateThumbPosition();
        }
        if (slider.showValue !== undefined) {
            this._showValue = slider.showValue;
            if (this.labelMesh) this.labelMesh.visible = this._showValue;
        }
        if (slider.trackColor !== undefined) this.trackMaterial.color.setHex(slider.trackColor);
        if (slider.color !== undefined) this.thumbMaterial.color.setHex(slider.color);
        if (slider.onChange !== undefined) this._onChange = slider.onChange;
    }

    dispose(): void {
        this.trackMaterial.dispose();
        this.thumbMaterial.dispose();
        this.track.geometry.dispose();
        this.thumb.geometry.dispose();
        super.dispose();
    }

    protected getBaseColor(_data: WidgetNodeData | undefined): number {
        return 0x333333;
    }

    protected createLabelContent(ctx: CanvasRenderingContext2D): void {
        this.drawLabelText(
            ctx,
            this.formatValue(this.value),
            'bold 20px Arial',
            this._width / 2,
            this._height / 2,
        );
    }

    protected getLabelText(): string {
        return this._showValue ? this.formatValue(this.value) : '';
    }

    protected formatValue(v: number): string {
        if (Number.isInteger(this._min) && Number.isInteger(this._max)) {
            return Math.round(v).toString();
        }
        return v.toFixed(2);
    }

    protected updateThumbPosition(): void {
        const range = this._width - this._thumbSize;
        const x = -range / 2 + this._value * range;
        this.thumb.position.x = x;
    }

    protected valueFromX(x: number): number {
        const range = this._width - this._thumbSize;
        const normalized = (x + this._width / 2 - this._thumbSize / 2) / range;
        return clamp01(normalized);
    }
}
