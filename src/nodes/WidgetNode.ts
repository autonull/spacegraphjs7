import {
    BoxGeometry,
    CanvasTexture,
    Group,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    Object3D,
    PlaneGeometry,
    Raycaster,
    Vector3,
} from 'three';
import type { HitResult } from '../core/Surface';
import type { SpaceGraph } from '../SpaceGraph';
import type { BaseNodeData, NodeSpec } from '../types';
import { Node } from './Node';

export interface WidgetNodeData extends BaseNodeData {
    width?: number;
    height?: number;
    depth?: number;
    disabled?: boolean;
    tabIndex?: number;
    role?: 'button' | 'checkbox' | 'slider' | 'radiogroup';
    ariaLabel?: string;
    ariaValueNow?: number;
    ariaValueMin?: number;
    ariaValueMax?: number;
}

export abstract class WidgetNode extends Node {
    protected group: Group;
    protected mesh: Mesh;
    protected boxGeometry: BoxGeometry;
    protected baseMaterial: MeshStandardMaterial;
    protected labelMesh?: Mesh;
    protected labelMaterial?: MeshBasicMaterial;

    protected _width = 100;
    protected _height = 40;
    protected _depth = 10;
    protected _disabled = false;
    protected _isHovered = false;
    protected _isPressed = false;

    protected constructor(sg: SpaceGraph | undefined, spec: NodeSpec, data: WidgetNodeData) {
        super(sg, spec);

        this._width = data?.width ?? this._width;
        this._height = data?.height ?? this._height;
        this._depth = data?.depth ?? this._depth;
        this._disabled = data?.disabled ?? false;

        this.baseMaterial = new MeshStandardMaterial({ color: this.getBaseColor(data) });
        this.boxGeometry = new BoxGeometry(this._width, this._height, this._depth);
        this.mesh = new Mesh(this.boxGeometry, this.baseMaterial);

        this.group = new Group();
        this.group.add(this.mesh);

        this.isTouchable = true;
        this.focusable = true;

        this.initLabel(data);
        this.syncSpecTransform();
    }

    get object(): Object3D {
        return this.group;
    }

    isDraggable(_localPos: Vector3): boolean {
        return false;
    }

    hitTest(raycaster: Raycaster): HitResult | null {
        return this.hitTestObject(raycaster, this.mesh, { recursive: false, normal: false });
    }

    onPointerEnter(): void {
        if (this._disabled) return;
        this._isHovered = true;
        if (!this._isPressed) {
            this.baseMaterial.color.setHex(this.getHoverColor());
        }
    }

    onPointerLeave(): void {
        this._isHovered = false;
        if (!this._isPressed) {
            this.baseMaterial.color.setHex(
                this.getBaseColor((this.data as WidgetNodeData) ?? undefined),
            );
        }
    }

    onPointerDown(): void {
        if (this._disabled) return;
        this._isPressed = true;
        this.baseMaterial.color.setHex(this.getPressedColor());
        this.mesh.position.z = -2;
    }

    updateSpec(updates: Partial<NodeSpec>): this {
        super.updateSpec(updates);
        if (updates.data) {
            const data = updates.data as WidgetNodeData;
            if (data.width !== undefined || data.height !== undefined || data.depth !== undefined) {
                this._width = data.width ?? this._width;
                this._height = data.height ?? this._height;
                this._depth = data.depth ?? this._depth;
                this.boxGeometry.dispose();
                this.boxGeometry = new BoxGeometry(this._width, this._height, this._depth);
                this.mesh.geometry = this.boxGeometry;
            }
            if (data.disabled !== undefined) {
                this._disabled = data.disabled;
                this.baseMaterial.opacity = this._disabled ? 0.5 : 1;
                this.baseMaterial.transparent = this._disabled;
            }
            this.applyData(data);
        }
        return this;
    }

    protected applyData(_data: WidgetNodeData): void {}

    protected abstract getBaseColor(data: WidgetNodeData | undefined): number;

    protected getHoverColor(): number {
        return this.getBaseColor(undefined);
    }

    protected getPressedColor(): number {
        return this.getHoverColor();
    }

    protected abstract createLabelContent(ctx: CanvasRenderingContext2D, text: string): void;

    protected abstract getLabelText(): string;

    protected initLabel(_data: WidgetNodeData | undefined): void {
        const text = this.getLabelText();
        if (!text) return;

        const texture = new CanvasTexture(this.drawLabel(text));
        const labelWidth = this._width * 0.8;
        const labelHeight = this._height * 0.5;
        this.labelMaterial = new MeshBasicMaterial({
            map: texture,
            transparent: true,
            depthTest: false,
        });
        this.labelMesh = new Mesh(new PlaneGeometry(labelWidth, labelHeight), this.labelMaterial);
        this.labelMesh.position.z = this._depth / 2 + 0.1;
        this.group.add(this.labelMesh);
    }

    protected updateLabel(): void {
        if (!this.labelMaterial?.map) return;

        (this.labelMaterial.map as CanvasTexture).dispose();
        this.labelMaterial.map = new CanvasTexture(this.drawLabel(this.getLabelText()));
    }

    protected drawLabelText(
        ctx: CanvasRenderingContext2D,
        text: string,
        font: string,
        x = this._width,
        y = this._height,
    ): void {
        ctx.fillStyle = '#ffffff';
        ctx.font = font;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, x, y);
    }

    /** The canvas the label text is drawn on, at twice the widget's size. */
    private drawLabel(text: string): HTMLCanvasElement {
        const canvas = document.createElement('canvas');
        canvas.width = this._width * 2;
        canvas.height = this._height * 2;
        this.createLabelContent(canvas.getContext('2d')!, text);
        return canvas;
    }

    protected onPointerUpCore(): void {
        this._isPressed = false;
        this.mesh.position.z = 0;
        this.baseMaterial.color.setHex(
            this._isHovered
                ? this.getHoverColor()
                : this.getBaseColor((this.data as WidgetNodeData) ?? undefined),
        );
    }
}
