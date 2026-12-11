import { CanvasTexture, PlaneGeometry, Vector3 } from 'three';
import type { SpaceGraph } from '../SpaceGraph';
import type { FrameItem, FrameNodeData, HitArea, NodeSpec } from '../types';
import { createElement } from '../utils/DOMUtils';
import { worldToScreen } from '../utils/projection';
import { labelScaleFor } from './WidgetNode';
import { TexturedMeshNode } from './TexturedMeshNode';

/**
 * FrameNode — a retained chrome plate for a window: a transparent plane the
 * size of the window plus a head strip, drawn as one canvas texture (title,
 * chips, buttons, status pip, resize grip). The body is transparent, so the
 * window's own content node shows through; only the chrome paints.
 *
 * Layout is computed here from the data (title, left/right items, pip), and
 * the node's hit areas are generated from that same layout — buttons are
 * areas with `role: 'button'`, the strip is the `move` area, the corner
 * (extending past the mesh) is `resize`. Areas exist whether or not the head
 * is currently drawn (hover/focus reveal it; notes pass `alwaysHead`). The
 * pip always shows. Labels regenerate per zoom band exactly like widget
 * labels, so the plate stays at screen resolution.
 */

/** Layout metrics in world units, shared with hosts that hit-test chrome rects. */
export const FRAME_METRICS = {
    headH: 24,
    gripSize: 20,
    gripOverhang: 8,
    pipSize: 13,
    pipPad: 5,
    padX: 6,
    gap: 8,
    buttonPadX: 6,
} as const;

const MAX_CANVAS = 2048;
const DEFAULT_COLORS = {
    panel: '#1b1f24',
    line: '#30353c',
    accent: '#9aa4b2',
    muted: '#8b949e',
    text: '#c7cdd5',
};

type HoverPayload = { node?: { id?: string }; pointerId?: number; areaId?: string };

export class FrameNode extends TexturedMeshNode {
    static readonly typeName: string = 'FrameNode';
    // Chrome must stay put under the pointer: hover scaling would shrink
    // worldToLocal hit coordinates against the unscaled layout areas.
    override readonly scalesOnHover = false;
    canvas!: HTMLCanvasElement;
    protected canvasTexture!: CanvasTexture;
    #plateW = 200;
    #plateH = 100;
    #headH: number = FRAME_METRICS.headH;
    #hovered = new Map<number, string | undefined>();
    #drawnKey: string | undefined;
    #labelScale = 2;
    #lastMeasuredZoom: number | undefined;
    #subscriptions: { dispose(): void }[] = [];

    constructor(sg: SpaceGraph | undefined, spec: NodeSpec) {
        const data = (spec.data ?? {}) as FrameNodeData;
        const plateW = data.width ?? 200;
        const plateH = data.height ?? 100;
        const headH = data.headH ?? FRAME_METRICS.headH;
        super(sg, spec, plateW, plateH + headH);
        this.#plateW = plateW;
        this.#plateH = plateH;
        this.#headH = headH;
        this.planeMaterial.depthWrite = false;
        this.focusable = false;
        this.#labelScale = this.#desiredScale();
        this.#drawnKey = this.#specKey();
        this.#draw();
        this.syncSpecTransform();
        if (sg) {
            this.#subscriptions.push(
                sg.events.on('zoom:change', ({ zoom }) => this.#refreshForZoom(zoom)),
                sg.events.on('node:pointerenter', (payload) =>
                    this.#hover(payload as HoverPayload, true),
                ),
                sg.events.on('node:pointerleave', (payload) =>
                    this.#hover(payload as HoverPayload, false),
                ),
            );
        }
    }

    override isDraggable(): boolean {
        return false;
    }

    override dispose(): void {
        for (const sub of this.#subscriptions) sub.dispose();
        this.#subscriptions = [];
        super.dispose();
    }

    protected override applyNodeSpec(updates: Partial<NodeSpec>): void {
        if (!updates.data && updates.label === undefined) return;
        const data = this.data as FrameNodeData;
        const plateW = data.width ?? this.#plateW;
        const plateH = data.height ?? this.#plateH;
        const headH = data.headH ?? this.#headH;
        if (plateW !== this.#plateW || plateH !== this.#plateH || headH !== this.#headH) {
            this.#plateW = plateW;
            this.#plateH = plateH;
            this.#headH = headH;
            this.planeGeometry.dispose();
            this.planeGeometry = new PlaneGeometry(plateW, plateH + headH);
            this.plane.geometry = this.planeGeometry;
        }
        // Relayouts re-spec every frame node every time; redrawing the canvas
        // (and re-uploading its texture) only when the chrome actually
        // changed keeps output bursts from paying for five plate paints.
        const key = this.#specKey();
        if (key === this.#drawnKey) return;
        this.#drawnKey = key;
        this.#labelScale = this.#desiredScale();
        this.#draw();
    }

    #specKey(): string {
        const data = this.data as FrameNodeData;
        return JSON.stringify({
            w: this.#plateW,
            h: this.#plateH,
            headH: this.#headH,
            title: data.title ?? this.label,
            left: data.left ?? [],
            right: data.right ?? [],
            pip: data.pip ?? null,
            focused: data.focused ?? false,
            alwaysHead: data.alwaysHead ?? false,
            grip: data.grip ?? true,
            colors: data.colors ?? {},
            font: data.fontFamily ?? '',
        });
    }

    #hover(payload: HoverPayload, entered: boolean): void {
        if (payload.node?.id !== undefined && payload.node.id !== this.id) return;
        const key = payload.pointerId ?? 0;
        const before = this.#surfaceKey();
        if (entered) this.#hovered.set(key, payload.areaId);
        else this.#hovered.delete(key);
        if (this.#surfaceKey() !== before) this.#draw();
    }

    #surfaceKey(): string {
        const resize = [...this.#hovered.values()].includes('resize') ? 'r' : '';
        return `${this.#hovered.size > 0}${resize}`;
    }

    #desiredScale(): number {
        const sg = this.sg;
        const camera = sg?.renderer?.camera;
        const dom = sg?.renderer?.renderer?.domElement;
        if (!sg || !camera || !dom?.clientWidth || !this.#plateW) return this.#labelScale;
        const from = worldToScreen(this.position, camera, dom);
        const to = worldToScreen(
            new Vector3(this.position.x + this.#plateW, this.position.y, this.position.z),
            camera,
            dom,
        );
        const pxPerUnit = Math.abs(to.x - from.x) / this.#plateW;
        let scale = labelScaleFor(pxPerUnit, globalThis.devicePixelRatio || 1);
        const totalH = this.#plateH + this.#headH;
        while (scale > 1 && (this.#plateW * scale > MAX_CANVAS || totalH * scale > MAX_CANVAS))
            scale /= 2;
        return scale;
    }

    #refreshForZoom(normalizedZoom: number): void {
        const last = this.#lastMeasuredZoom;
        if (
            last !== undefined &&
            normalizedZoom > 0 &&
            last > 0 &&
            normalizedZoom / last > 0.7 &&
            normalizedZoom / last < 1.4
        )
            return;
        this.#lastMeasuredZoom = normalizedZoom;
        const desired = this.#desiredScale();
        if (desired === this.#labelScale) return;
        this.#labelScale = desired;
        this.#draw();
    }

    #draw(): void {
        const data = this.data as FrameNodeData;
        const W = this.#plateW;
        const headH = this.#headH;
        const H = this.#plateH + headH;
        const colors = { ...DEFAULT_COLORS, ...(data.colors ?? {}) };
        const scale = this.#labelScale;
        // Fresh canvas + texture per draw (the WidgetNode pattern): resizing
        // a live canvas under its texture corrupts the GPU allocation.
        const canvas = createElement('canvas');
        canvas.width = Math.max(1, Math.round(W * scale));
        canvas.height = Math.max(1, Math.round(H * scale));
        this.canvas = canvas;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
        ctx.clearRect(0, 0, W, H);
        const font = data.fontFamily ?? 'sans-serif';
        const titleFont = `700 11px ${font}`;
        const chipFont = `11px ${font}`;
        const glyphFont = `12px ${font}`;
        const { padX, gap, buttonPadX } = FRAME_METRICS;
        const strokeBox = (bx: number, by: number, bw: number, bh: number): void => {
            ctx.beginPath();
            ctx.moveTo(bx + 0.5, by + 0.5);
            ctx.lineTo(bx + bw - 0.5, by + 0.5);
            ctx.lineTo(bx + bw - 0.5, by + bh - 0.5);
            ctx.lineTo(bx + 0.5, by + bh - 0.5);
            ctx.closePath();
            ctx.stroke();
        };
        const local = (x: number, y: number, w: number, h: number) => ({
            x: x - W / 2,
            y: H / 2 - (y + h),
            width: w,
            height: h,
        });

        const itemWidth = (item: FrameItem): number => {
            ctx.font = item.type === 'button' ? glyphFont : chipFont;
            return (
                ctx.measureText(item.type === 'button' ? item.label : item.text).width +
                (item.type === 'button' ? buttonPadX * 2 : 0)
            );
        };
        const left = data.left ?? [];
        const right = data.right ?? [];
        const rightW =
            right.reduce((sum, item) => sum + itemWidth(item), 0) +
            gap * Math.max(0, right.length - 1);
        const leftOthersW =
            left.reduce((sum, item) => sum + itemWidth(item), 0) + gap * left.length;
        const title = data.title ?? this.label ?? '';
        ctx.font = titleFont;
        const avail = Math.max(0, W - padX * 2 - rightW - leftOthersW - (title ? gap : 0));
        let shown = title;
        while (shown.length > 1 && ctx.measureText(shown).width > avail) shown = shown.slice(0, -1);
        if (shown !== title) shown += '…';
        const titleW = title ? ctx.measureText(shown).width : 0;

        // Layout first: hit areas exist whether or not the head is drawn.
        type Placed = { item: FrameItem; x: number; w: number };
        const placed: Placed[] = [];
        let x = padX + titleW + (title ? gap : 0);
        for (const item of left) {
            placed.push({ item, x, w: itemWidth(item) });
            x += itemWidth(item) + gap;
        }
        let rx = W - padX - rightW;
        for (const item of right) {
            placed.push({ item, x: rx, w: itemWidth(item) });
            rx += itemWidth(item) + gap;
        }
        const areas: HitArea[] = [
            {
                id: 'move',
                x: -W / 2,
                y: H / 2 - headH,
                width: W,
                height: headH,
                act: 'move',
                affordance: 'move',
            },
        ];
        for (const { item, x: ix, w } of placed) {
            if (item.type !== 'button') continue;
            const h = headH - 8;
            areas.push({
                id: item.act,
                ...local(ix, (headH - h) / 2, w, h),
                act: item.act,
                affordance: 'activate',
                role: 'button',
                ariaLabel: item.ariaLabel ?? item.label,
                tabIndex: 0,
            });
        }
        areas.push({
            id: 'resize',
            x: W / 2 - FRAME_METRICS.gripSize,
            y: -H / 2 - FRAME_METRICS.gripOverhang,
            width: FRAME_METRICS.gripSize + FRAME_METRICS.gripOverhang,
            height: FRAME_METRICS.gripSize + FRAME_METRICS.gripOverhang,
            act: 'resize',
            affordance: 'resize',
        });

        const headVisible =
            data.alwaysHead === true || data.focused === true || this.#hovered.size > 0;
        if (headVisible) {
            ctx.fillStyle = colors.panel;
            ctx.fillRect(0, 0, W, headH);
            ctx.strokeStyle = data.focused ? colors.accent : colors.line;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(0.5, headH - 0.5);
            ctx.lineTo(0.5, 0.5);
            ctx.lineTo(W - 0.5, 0.5);
            ctx.lineTo(W - 0.5, headH - 0.5);
            ctx.stroke();
            ctx.fillStyle = colors.text;
            ctx.font = titleFont;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(shown, padX, headH / 2 + 0.5);
            for (const { item, x: ix, w } of placed) {
                if (item.type === 'button') {
                    const h = headH - 8;
                    const y = (headH - h) / 2;
                    ctx.strokeStyle = item.pressed ? colors.accent : colors.line;
                    ctx.fillStyle = colors.panel;
                    ctx.lineWidth = 1;
                    ctx.fillRect(ix, y, w, h);
                    strokeBox(ix, y, w, h);
                    ctx.fillStyle = item.pressed ? colors.accent : colors.text;
                    ctx.font = glyphFont;
                    ctx.textAlign = 'center';
                    ctx.fillText(item.label, ix + w / 2, headH / 2 + 0.5);
                } else {
                    ctx.fillStyle = item.tone === 'accent' ? colors.accent : colors.muted;
                    ctx.font = chipFont;
                    ctx.textAlign = 'left';
                    ctx.fillText(item.text, ix, headH / 2 + 0.5);
                }
            }
            if (data.grip !== false) {
                const gs = 10;
                ctx.fillStyle = [...this.#hovered.values()].includes('resize')
                    ? colors.accent
                    : colors.line;
                ctx.fillRect(W - gs, H - gs, gs, gs);
            }
        }

        const pip = data.pip;
        if (pip) {
            ctx.font = `9px ${font}`;
            const pipW =
                pip.tone === 'back'
                    ? ctx.measureText(pip.text ?? '').width + 8
                    : FRAME_METRICS.pipSize;
            const pipH = FRAME_METRICS.pipSize;
            const px = W - FRAME_METRICS.pipPad - pipW;
            const py = headH + FRAME_METRICS.pipPad;
            ctx.lineWidth = 1;
            if (pip.tone === 'unread') {
                ctx.fillStyle = colors.accent;
                ctx.beginPath();
                ctx.arc(px + pipW / 2, py + pipH / 2, pipW / 2 - 0.5, 0, Math.PI * 2);
                ctx.fill();
            } else if (pip.tone === 'busy') {
                ctx.strokeStyle = colors.muted;
                ctx.beginPath();
                ctx.arc(px + pipW / 2, py + pipH / 2, pipW / 2 - 0.5, 0, Math.PI * 2);
                ctx.stroke();
            } else {
                ctx.strokeStyle = colors.accent;
                strokeBox(px, py, pipW, pipH);
                ctx.fillStyle = colors.accent;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(pip.text ?? '', px + pipW / 2, py + pipH / 2 + 0.5);
            }
            areas.push({
                id: 'pip',
                ...local(px, py, pipW, pipH),
                act: 'pip',
                role: 'button',
                ariaLabel: 'Window status — click to focus',
                tabIndex: 0,
            });
        }

        (this.data as { hitAreas?: HitArea[] }).hitAreas = areas;
        this.canvasTexture?.dispose();
        this.canvasTexture = new CanvasTexture(canvas);
        this.planeMaterial.map = this.canvasTexture;
        this.planeMaterial.needsUpdate = true;
    }
}
