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
import type { NodeSpec, WidgetNodeData } from '../types';
import { worldToScreen } from '../utils/projection';
import { Node } from './Node';

export type { WidgetNodeData } from '../types';

/** Texture supersample factors a label canvas may use, smallest first. */
const LABEL_SCALES: readonly number[] = [2, 4, 8, 16];
const MAX_LABEL_CANVAS = 2048;

/**
 * The label supersample for a screen size: the smallest factor at least the
 * on-screen pixels per world unit (times device pixel ratio), so a label
 * never magnifies a smaller texture. Pure, so the policy is testable
 * without a camera.
 */
export function labelScaleFor(screenPxPerUnit: number, devicePixelRatio = 1): number {
    const needed = screenPxPerUnit * (devicePixelRatio || 1);
    if (!Number.isFinite(needed) || needed <= 0) return LABEL_SCALES[0]!;
    return LABEL_SCALES.find((scale) => scale >= needed) ?? LABEL_SCALES[LABEL_SCALES.length - 1]!;
}

export abstract class WidgetNode extends Node {
    protected group: Group;
    protected mesh: Mesh;
    protected boxGeometry: BoxGeometry;
    protected baseMaterial: MeshStandardMaterial;
    protected labelMesh?: Mesh | undefined;
    protected labelMaterial?: MeshBasicMaterial | undefined;

    protected _width = 100;
    protected _height = 40;
    protected _depth = 10;
    protected _disabled = false;
    protected _isHovered = false;
    protected _isPressed = false;
    /** Current label supersample; regenerated when the zoom band outgrows it. */
    #labelScale = LABEL_SCALES[0]!;
    #lastMeasuredZoom: number | undefined;
    #zoomSubscription: { dispose(): void } | undefined;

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
        this.focusable = !this._disabled;

        this.#labelScale = this.desiredLabelScale();
        this.initLabel(data);
        this.syncSpecTransform();
        // Labels regenerate per zoom band: `zoom:change` is continuous, the
        // projection is re-measured only after a >=40% normalized move, and
        // the texture only redraws when its quantized scale changes.
        this.#zoomSubscription = sg?.events.on('zoom:change', ({ zoom }) =>
            this.refreshLabelForZoom(zoom),
        );
    }

    dispose(): void {
        this.#zoomSubscription?.dispose();
        this.#zoomSubscription = undefined;
        super.dispose();
    }

    /** Re-measure the on-screen size and redraw the label texture if its band changed. */
    refreshLabelForZoom(normalizedZoom: number): void {
        const last = this.#lastMeasuredZoom;
        if (
            last !== undefined &&
            normalizedZoom > 0 &&
            last > 0 &&
            normalizedZoom / last > 0.7 &&
            normalizedZoom / last < 1.4
        )
            return;
        // Cumulative baseline: only a re-measure resets it, so a smooth
        // flight of small steps still crosses the band after ≥40% total move.
        this.#lastMeasuredZoom = normalizedZoom;
        const desired = this.desiredLabelScale();
        if (desired === this.#labelScale) return;
        this.#labelScale = desired;
        this.updateLabel();
    }

    private desiredLabelScale(): number {
        const sg = this.sg;
        const camera = sg?.renderer?.camera;
        const dom = sg?.renderer?.renderer?.domElement;
        if (!sg || !camera || !dom?.clientWidth || !this._width) return this.#labelScale;
        const from = worldToScreen(this.position, camera, dom);
        const to = worldToScreen(
            new Vector3(this.position.x + this._width, this.position.y, this.position.z),
            camera,
            dom,
        );
        const pxPerUnit = Math.abs(to.x - from.x) / this._width;
        let scale = labelScaleFor(pxPerUnit, globalThis.devicePixelRatio || 1);
        while (
            scale > LABEL_SCALES[0]! &&
            (this._width * scale > MAX_LABEL_CANVAS || this._height * scale > MAX_LABEL_CANVAS)
        )
            scale /= 2;
        return scale;
    }

    get object(): Object3D {
        return this.group;
    }

    isDraggable(_localPos: Vector3): boolean {
        return false;
    }

    hitTest(raycaster: Raycaster): HitResult | null {
        return (
            this.hitTestObject(raycaster, this.mesh, { recursive: false, normal: false }) ??
            this.hitTestHitAreas(raycaster)
        );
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

    protected applyNodeSpec(updates: Partial<NodeSpec>): void {
        if (updates.data) {
            const data = updates.data as WidgetNodeData;
            if (data.width !== undefined || data.height !== undefined || data.depth !== undefined) {
                this._width = data.width ?? this._width;
                this._height = data.height ?? this._height;
                this._depth = data.depth ?? this._depth;
                this.boxGeometry.dispose();
                this.boxGeometry = new BoxGeometry(this._width, this._height, this._depth);
                this.mesh.geometry = this.boxGeometry;
                if (this.labelMesh) {
                    this.labelMesh.geometry.dispose();
                    this.labelMesh.geometry = new PlaneGeometry(
                        this._width * 0.8,
                        this._height * 0.5,
                    );
                    this.labelMesh.position.z = this._depth / 2 + 0.1;
                    this.updateLabel();
                }
            }
            if (data.disabled !== undefined) {
                this._disabled = data.disabled;
                this.focusable = !data.disabled;
                this.baseMaterial.opacity = this._disabled ? 0.5 : 1;
                this.baseMaterial.transparent = this._disabled;
            }
            this.applyData(data);
        }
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

    /**
     * (Re)create the label mesh from the current label text. Safe to call
     * again after subclass fields are set: the constructor call runs before
     * subclass state exists, so subclasses re-init at the end of their own
     * constructors and this replaces whatever the first pass made.
     */
    protected initLabel(_data: WidgetNodeData | undefined): void {
        if (this.labelMesh) {
            this.group.remove(this.labelMesh);
            this.labelMesh.geometry.dispose();
            this.labelMesh = undefined;
        }
        if (this.labelMaterial) {
            (this.labelMaterial.map as CanvasTexture | null)?.dispose();
            this.labelMaterial.dispose();
            this.labelMaterial = undefined;
        }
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
        this.labelMaterial.needsUpdate = true;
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

    /**
     * The canvas the label text is drawn on, at the current supersample times
     * the widget's size. Drawing coordinates stay in the historical 2× space
     * (the context is scaled, fonts included), so subclasses draw unchanged.
     */
    private drawLabel(text: string): HTMLCanvasElement {
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(this._width * this.#labelScale));
        canvas.height = Math.max(1, Math.round(this._height * this.#labelScale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return canvas;
        ctx.scale(this.#labelScale / 2, this.#labelScale / 2);
        this.createLabelContent(ctx, text);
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
