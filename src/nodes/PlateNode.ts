import { CanvasTexture, PlaneGeometry, Vector3 } from 'three';
import type { SpaceGraph } from '../SpaceGraph';
import type { HitArea, NodeSpec, PlateItem, PlateNodeData } from '../types';
import { createElement } from '../utils/DOMUtils';
import { worldToScreen } from '../utils/projection';
import { labelScaleFor } from './WidgetNode';
import { TexturedMeshNode } from './TexturedMeshNode';

/**
 * PlateNode — a retained chrome plate for a docked control surface: an
 * opaque rounded panel drawn as one canvas texture (head strip with title
 * and buttons, body rows of labels/outputs/buttons, an optional foot row).
 * The node's hit areas are generated from that same layout — the head is
 * the `head` area, the title may be its own button area, and every button
 * item is a `role: 'button'` area — over a full-plate `body` backdrop area,
 * so a press anywhere on the plate is owned by the plate. Labels regenerate
 * per zoom band exactly like widget/frame labels.
 */

const MAX_CANVAS = 2048;
const DEFAULT_COLORS = {
    panel: '#1b1f24',
    line: '#30353c',
    accent: '#9aa4b2',
    muted: '#8b949e',
    text: '#c7cdd5',
};
const DEFAULT_HEAD_H = 24;
const DEFAULT_PAD = 6;
const DEFAULT_GAP = 4;
const DEFAULT_ITEM_GAP = 4;
const DEFAULT_FONT_SIZE = 11;
const DEFAULT_RADIUS = 6;
const BUTTON_H = 20;
const FOOT_PAD = 5;
const LABEL_W = 34;

type HoverPayload = { node?: { id?: string }; pointerId?: number; areaId?: string };

type Rect = { x: number; y: number; width: number; height: number };
type PlacedButton = { item: Extract<PlateItem, { type: 'button' }>; rect: Rect };
type PlacedText = { item: Extract<PlateItem, { type: 'label' | 'output' }>; rect: Rect };

export class PlateNode extends TexturedMeshNode {
    static readonly typeName: string = 'PlateNode';
    // Chrome must stay put under the pointer: hover scaling would shrink
    // worldToLocal hit coordinates against the unscaled layout areas.
    override readonly scalesOnHover = false;
    canvas!: HTMLCanvasElement;
    protected canvasTexture!: CanvasTexture;
    #plateW = 200;
    #plateH = 100;
    #hovered = new Map<number, string | undefined>();
    #down = new Map<number, string | undefined>();
    #drawnKey: string | undefined;
    #labelScale = 2;
    #lastMeasuredZoom: number | undefined;
    #subscriptions: { dispose(): void }[] = [];

    constructor(sg: SpaceGraph | undefined, spec: NodeSpec) {
        const data = (spec.data ?? {}) as PlateNodeData;
        const plateW = data.width ?? 200;
        const plateH = data.height ?? 100;
        super(sg, spec, plateW, plateH);
        this.#plateW = plateW;
        this.#plateH = plateH;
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
                sg.events.on('node:pointerdown', (payload) =>
                    this.#press(payload as HoverPayload, true),
                ),
                sg.events.on('node:pointerup', (payload) =>
                    this.#press(payload as HoverPayload, false),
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
        const data = this.data as PlateNodeData;
        const plateW = data.width ?? this.#plateW;
        const plateH = data.height ?? this.#plateH;
        if (plateW !== this.#plateW || plateH !== this.#plateH) {
            this.#plateW = plateW;
            this.#plateH = plateH;
            this.planeGeometry.dispose();
            this.planeGeometry = new PlaneGeometry(plateW, plateH);
            this.plane.geometry = this.planeGeometry;
        }
        // Reprojections re-spec every time; redraw only when the plate
        // content actually changed, so settles don't repaint the canvas.
        const key = this.#specKey();
        if (key === this.#drawnKey) return;
        this.#drawnKey = key;
        this.#labelScale = this.#desiredScale();
        this.#draw();
    }

    #specKey(): string {
        const data = this.data as PlateNodeData;
        return JSON.stringify({
            w: this.#plateW,
            h: this.#plateH,
            headH: data.headH ?? DEFAULT_HEAD_H,
            title: data.title ?? this.label ?? '',
            titleAct: data.titleAct ?? null,
            titleAriaLabel: data.titleAriaLabel ?? null,
            headItems: data.headItems ?? [],
            rows: data.rows ?? [],
            foot: data.foot ?? [],
            pad: data.pad ?? DEFAULT_PAD,
            gap: data.gap ?? DEFAULT_GAP,
            itemGap: data.itemGap ?? DEFAULT_ITEM_GAP,
            fontSize: data.fontSize ?? DEFAULT_FONT_SIZE,
            radius: data.radius ?? DEFAULT_RADIUS,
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

    #press(payload: HoverPayload, pressed: boolean): void {
        if (payload.node?.id !== undefined && payload.node.id !== this.id) return;
        const key = payload.pointerId ?? 0;
        const before = this.#surfaceKey();
        if (pressed) this.#down.set(key, payload.areaId);
        else this.#down.delete(key);
        if (this.#surfaceKey() !== before) this.#draw();
    }

    #surfaceKey(): string {
        const areas = (map: Map<number, string | undefined>): string =>
            [...map.values()].filter(Boolean).sort().join(',');
        return `${areas(this.#hovered)}|${areas(this.#down)}`;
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
        while (
            scale > 1 &&
            (this.#plateW * scale > MAX_CANVAS || this.#plateH * scale > MAX_CANVAS)
        )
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
        const data = this.data as PlateNodeData;
        const W = this.#plateW;
        const H = this.#plateH;
        const headH = data.headH ?? DEFAULT_HEAD_H;
        const pad = data.pad ?? DEFAULT_PAD;
        const gap = data.gap ?? DEFAULT_GAP;
        const itemGap = data.itemGap ?? DEFAULT_ITEM_GAP;
        const fontSize = data.fontSize ?? DEFAULT_FONT_SIZE;
        const radius = data.radius ?? DEFAULT_RADIUS;
        const foot = data.foot?.length ? data.foot : undefined;
        const footH = foot ? FOOT_PAD * 2 + BUTTON_H : 0;
        const colors = { ...DEFAULT_COLORS, ...(data.colors ?? {}) };
        const buttonFill = data.colors?.button ?? colors.panel;
        const scale = this.#labelScale;
        const canvas = createElement('canvas');
        canvas.width = Math.max(1, Math.round(W * scale));
        canvas.height = Math.max(1, Math.round(H * scale));
        this.canvas = canvas;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
        ctx.clearRect(0, 0, W, H);
        const font = data.fontFamily ?? 'sans-serif';
        const fontFor = (size: number, bold = false): string =>
            `${bold ? '700 ' : ''}${size}px ${font}`;
        const textW = (text: string, size: number, bold = false): number => {
            ctx.font = fontFor(size, bold);
            return ctx.measureText(text).width;
        };
        const local = (r: Rect): { x: number; y: number; width: number; height: number } => ({
            x: r.x - W / 2,
            y: H / 2 - (r.y + r.height),
            width: r.width,
            height: r.height,
        });
        const rounded = (r: Rect, rad: number): void => {
            const c = Math.min(rad, r.width / 2, r.height / 2);
            ctx.beginPath();
            ctx.moveTo(r.x + c, r.y);
            ctx.lineTo(r.x + r.width - c, r.y);
            ctx.arcTo(r.x + r.width, r.y, r.x + r.width, r.y + c, c);
            ctx.lineTo(r.x + r.width, r.y + r.height - c);
            ctx.arcTo(r.x + r.width, r.y + r.height, r.x + r.width - c, r.y + r.height, c);
            ctx.lineTo(r.x + c, r.y + r.height);
            ctx.arcTo(r.x, r.y + r.height, r.x, r.y + r.height - c, c);
            ctx.lineTo(r.x, r.y + c);
            ctx.arcTo(r.x, r.y, r.x + c, r.y, c);
            ctx.closePath();
        };

        const buttons: PlacedButton[] = [];
        const texts: PlacedText[] = [];
        const areas: HitArea[] = [
            { id: 'body', x: -W / 2, y: -H / 2, width: W, height: H, act: 'body' },
            {
                id: 'head',
                x: -W / 2,
                y: H / 2 - headH,
                width: W,
                height: headH,
                act: 'head',
            },
        ];
        const buttonArea = (act: string, r: Rect, ariaLabel?: string): void => {
            areas.push({
                id: act,
                ...local(r),
                act,
                role: 'button',
                ...(ariaLabel !== undefined ? { ariaLabel } : {}),
                tabIndex: 0,
            });
        };

        // Head: title left, buttons right (auto width from their labels).
        const headItems = data.headItems ?? [];
        const headWidths = headItems.map(
            (item) => Math.max(25, textW(item.label, fontSize) + 12),
        );
        const headTotal =
            headWidths.reduce((sum, w) => sum + w, 0) +
            itemGap * Math.max(0, headItems.length - 1);
        let title = data.title ?? this.label ?? '';
        const titleAvail = Math.max(
            0,
            W - pad * 2 - headTotal - (title ? itemGap : 0) - (headItems.length ? itemGap : 0),
        );
        while (title.length > 1 && textW(title, fontSize, true) > titleAvail)
            title = title.slice(0, -1);
        if (title !== (data.title ?? this.label ?? '')) title += '…';
        const titleW = title ? textW(title, fontSize, true) : 0;
        if (data.titleAct && title) {
            const rect = { x: pad, y: 0, width: titleW + 8, height: headH };
            areas.push({
                id: 'title',
                ...local(rect),
                act: data.titleAct,
                role: 'button',
                ariaLabel: data.titleAriaLabel ?? (data.title ?? title),
                tabIndex: 0,
            });
        }
        const headBtnH = headH - 8;
        let hx = W - pad - headTotal;
        headItems.forEach((item, index) => {
            const w = headWidths[index]!;
            const rect = { x: hx, y: (headH - headBtnH) / 2, width: w, height: headBtnH };
            buttons.push({
                item: {
                    type: 'button',
                    act: item.act,
                    label: item.label,
                    ...(item.ariaLabel !== undefined ? { ariaLabel: item.ariaLabel } : {}),
                    ...(item.pressed !== undefined ? { pressed: item.pressed } : {}),
                },
                rect,
            });
            buttonArea(item.act, rect, item.ariaLabel ?? item.label);
            hx += w + itemGap;
        });

        // One row of items: fixed widths first, flex shares the rest.
        const layoutRow = (
            items: readonly PlateItem[],
            x0: number,
            y: number,
            width: number,
            height: number,
        ): void => {
            const fixed = (item: PlateItem): number | undefined => {
                if ('width' in item && item.width !== undefined) return item.width;
                if (item.flex !== undefined) return undefined;
                if (item.type === 'label') return LABEL_W;
                if (item.type === 'button')
                    return Math.max(25, textW(item.label, fontSize) + 12);
                return undefined;
            };
            const widths = items.map(fixed);
            const fixedSum =
                widths.reduce<number>((sum, w) => sum + (w ?? 0), 0) +
                itemGap * Math.max(0, items.length - 1);
            const flexTotal = items.reduce(
                (sum, item, index) =>
                    sum + (widths[index] === undefined ? (item.flex ?? 1) : 0),
                0,
            );
            const rest = Math.max(0, width - fixedSum);
            let x = x0;
            items.forEach((item, index) => {
                const w =
                    widths[index] ??
                    (flexTotal > 0 ? (rest * (item.flex ?? 1)) / flexTotal : 0);
                const rect = { x, y, width: w, height };
                if (item.type === 'button') {
                    buttons.push({ item, rect });
                    buttonArea(item.act, rect, item.ariaLabel ?? item.label);
                } else if (item.type === 'label' || item.type === 'output') {
                    texts.push({ item, rect });
                }
                x += w + itemGap;
            });
        };

        const rows = data.rows ?? [];
        const bodyTop = headH + pad;
        const bodyBottom = H - footH - pad;
        const rowGaps = gap * Math.max(0, rows.length - 1);
        const fixedRows = rows.reduce(
            (sum, row) => sum + (row.flex !== undefined ? 0 : (row.height ?? BUTTON_H)),
            0,
        );
        const flexRows = rows.reduce((sum, row) => sum + (row.flex ?? 0), 0);
        const flexSpace = Math.max(0, bodyBottom - bodyTop - rowGaps - fixedRows);
        let rowY = bodyTop;
        for (const row of rows) {
            const rowH =
                row.flex !== undefined && flexRows > 0
                    ? (flexSpace * row.flex) / flexRows
                    : (row.height ?? BUTTON_H);
            layoutRow(row.items, pad, rowY, W - pad * 2, rowH);
            rowY += rowH + gap;
        }
        if (foot)
            layoutRow(foot, pad, H - footH + FOOT_PAD, W - pad * 2, BUTTON_H);

        // Plate surface: rounded panel, clipped so chrome respects corners.
        rounded({ x: 0, y: 0, width: W, height: H }, radius);
        ctx.fillStyle = colors.panel;
        ctx.fill();
        ctx.save();
        rounded({ x: 0, y: 0, width: W, height: H }, radius);
        ctx.clip();
        ctx.lineWidth = 1;
        ctx.strokeStyle = colors.line;
        ctx.beginPath();
        ctx.moveTo(0, headH - 0.5);
        ctx.lineTo(W, headH - 0.5);
        ctx.stroke();
        if (foot) {
            ctx.beginPath();
            ctx.moveTo(0, H - footH + 0.5);
            ctx.lineTo(W, H - footH + 0.5);
            ctx.stroke();
        }
        if (title) {
            ctx.fillStyle = colors.text;
            ctx.font = fontFor(fontSize, true);
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(title, pad, headH / 2 + 0.5);
        }
        const hoveredAreas = new Set(this.#hovered.values());
        const downAreas = new Set(this.#down.values());
        const fitFont = (text: string, maxW: number): string => {
            let size = fontSize;
            while (size > 7 && textW(text, size) > maxW) size -= 1;
            return fontFor(size);
        };
        for (const { item, rect } of texts) {
            const isOutput = item.type === 'output';
            ctx.fillStyle = isOutput
                ? colors.accent
                : item.tone === 'accent'
                  ? colors.accent
                  : item.tone === 'text'
                    ? colors.text
                    : colors.muted;
            ctx.font = fontFor(fontSize);
            ctx.textBaseline = 'middle';
            ctx.textAlign = isOutput
                ? 'center'
                : (item.align ?? 'left') === 'center'
                  ? 'center'
                  : (item.align ?? 'left') === 'right'
                    ? 'right'
                    : 'left';
            const tx =
                ctx.textAlign === 'center'
                    ? rect.x + rect.width / 2
                    : ctx.textAlign === 'right'
                      ? rect.x + rect.width
                      : rect.x;
            ctx.fillText(item.text, tx, rect.y + rect.height / 2 + 0.5);
        }
        for (const { item, rect } of buttons) {
            const pressed = item.pressed === true;
            const isDown = downAreas.has(item.act);
            const isHovered = hoveredAreas.has(item.act);
            rounded(rect, 3);
            ctx.fillStyle = pressed ? colors.accent : buttonFill;
            ctx.fill();
            if (!pressed && (isDown || isHovered)) {
                ctx.globalAlpha = isDown ? 0.35 : 0.18;
                ctx.fillStyle = colors.accent;
                ctx.fill();
                ctx.globalAlpha = 1;
            }
            ctx.strokeStyle = isHovered && !pressed ? colors.accent : colors.line;
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.fillStyle = pressed ? colors.panel : colors.text;
            ctx.font = fitFont(item.label, Math.max(6, rect.width - 8));
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(item.label, rect.x + rect.width / 2, rect.y + rect.height / 2 + 0.5);
        }
        ctx.restore();
        rounded({ x: 0.5, y: 0.5, width: W - 1, height: H - 1 }, radius);
        ctx.strokeStyle = colors.line;
        ctx.lineWidth = 1;
        ctx.stroke();

        (this.data as { hitAreas?: HitArea[] }).hitAreas = areas;
        this.canvasTexture?.dispose();
        this.canvasTexture = new CanvasTexture(canvas);
        this.planeMaterial.map = this.canvasTexture;
        this.planeMaterial.needsUpdate = true;
    }
}
