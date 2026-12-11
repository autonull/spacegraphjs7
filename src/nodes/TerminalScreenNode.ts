import { CanvasTexture, PlaneGeometry, SRGBColorSpace, Vector3 } from 'three';
import type { SpaceGraph } from '../SpaceGraph';
import type { NodeSpec, TerminalScreenNodeData } from '../types';
import { createElement } from '../utils/DOMUtils';
import { worldToScreen } from '../utils/projection';
import { labelScaleFor } from './WidgetNode';
import { TexturedMeshNode } from './TexturedMeshNode';

/**
 * TerminalScreenNode — a character-grid screen drawn as one canvas texture:
 * coalesced glyph runs over exact cell rects in world units, so no per-row
 * box can seam, alias or drift at fractional zoom (the DOM matrix's
 * invariant, kept without a DOM text flow). The texture regenerates per
 * zoom band exactly like widget/frame/plate labels (quantized supersample,
 * cumulative ≥40% re-measure gate), so it never trails screen resolution
 * below the canvas cap. Colours arrive resolved by the terminal bridge;
 * the inverse-default `var(--tg-fg)`/`var(--tg-bg)` sentinels resolve here
 * against the node's foreground/background. Square corners, always.
 */

const MAX_CANVAS = 2048;
const DEFAULT_BACKGROUND = '#16191d';
const DEFAULT_FOREGROUND = '#c7cdd5';
const DEFAULT_ACCENT = '#7cc4ff';
const DEFAULT_LINE = '#30353c';
const DEFAULT_CELL_W = 8;
const DEFAULT_CELL_H = 16;
const DEFAULT_FONT_SIZE = 13;
const DEFAULT_FONT_FAMILY = 'ui-monospace, monospace';
// The bridge's inverse-default sentinels (see terminalTuiColor consumers).
const FG_SENTINEL = 'var(--tg-bg,transparent)';
const BG_SENTINEL = 'var(--tg-fg,inherit)';

type Style = {
    background: string;
    foreground: string;
    accent: string;
    line: string;
    fontFamily: string;
    fontSize: number;
    cellW: number;
    cellH: number;
};

export class TerminalScreenNode extends TexturedMeshNode {
    static readonly typeName: string = 'TerminalScreenNode';
    // The grid must stay put under the pointer: hover scaling would move
    // cells against the host's cell math.
    override readonly scalesOnHover = false;
    canvas!: HTMLCanvasElement;
    protected canvasTexture!: CanvasTexture;
    #screenW = 200;
    #screenH = 100;
    #drawnKey: string | undefined;
    #labelScale = 2;
    #pxPerUnit: number | undefined;
    #lastMeasuredZoom: number | undefined;
    #subscriptions: { dispose(): void }[] = [];

    constructor(sg: SpaceGraph | undefined, spec: NodeSpec) {
        const data = (spec.data ?? {}) as TerminalScreenNodeData;
        const screenW = data.width ?? 200;
        const screenH = data.height ?? 100;
        super(sg, spec, screenW, screenH);
        this.#screenW = screenW;
        this.#screenH = screenH;
        this.planeMaterial.depthWrite = false;
        // In front of the window's frame plate (its head mesh sits at 0.1):
        // the screen is the content surface, so body picks attribute here
        // and only the head strip / grip overhangs — outside this rect —
        // belong to the frame.
        this.plane.position.z = 0.2;
        this.focusable = false;
        this.#labelScale = this.#desiredScale();
        this.#drawnKey = this.#specKey();
        this.#draw();
        this.syncSpecTransform();
        if (sg) {
            this.#subscriptions.push(
                sg.events.on('zoom:change', ({ zoom }) => this.#refreshForZoom(zoom)),
            );
        }
    }

    override isDraggable(): boolean {
        return false;
    }

    override dispose(): void {
        for (const sub of this.#subscriptions) sub.dispose();
        this.#subscriptions = [];
        this.canvasTexture?.dispose();
        super.dispose();
    }

    protected override applyNodeSpec(updates: Partial<NodeSpec>): void {
        if (!updates.data) return;
        const data = this.data as TerminalScreenNodeData;
        const screenW = data.width ?? this.#screenW;
        const screenH = data.height ?? this.#screenH;
        if (screenW !== this.#screenW || screenH !== this.#screenH) {
            this.#screenW = screenW;
            this.#screenH = screenH;
            this.planeGeometry.dispose();
            this.planeGeometry = new PlaneGeometry(screenW, screenH);
            this.plane.geometry = this.planeGeometry;
        }
        // Reprojections re-spec every frame; redraw only when the screen
        // content or chrome actually changed, so settles don't repaint.
        const key = this.#specKey();
        if (key === this.#drawnKey) return;
        this.#drawnKey = key;
        this.#labelScale = this.#desiredScale();
        this.#draw();
    }

    #specKey(): string {
        const data = this.data as TerminalScreenNodeData;
        return JSON.stringify({
            w: this.#screenW,
            h: this.#screenH,
            cellW: data.cellWidth ?? DEFAULT_CELL_W,
            cellH: data.cellHeight ?? DEFAULT_CELL_H,
            fontSize: data.fontSize ?? DEFAULT_FONT_SIZE,
            fontFamily: data.fontFamily ?? DEFAULT_FONT_FAMILY,
            background: data.background ?? DEFAULT_BACKGROUND,
            foreground: data.foreground ?? DEFAULT_FOREGROUND,
            colors: data.colors ?? {},
            focused: data.focused ?? false,
            hoverLink: data.hoverLink ?? null,
            // The host's content fingerprint when it sends one; the runs
            // themselves otherwise.
            fingerprint: data.fingerprint ?? data.rows ?? [],
        });
    }

    #desiredScale(): number {
        const sg = this.sg;
        const camera = sg?.renderer?.camera;
        const dom = sg?.renderer?.renderer?.domElement;
        if (!sg || !camera || !dom?.clientWidth || !this.#screenW) return this.#labelScale;
        const from = worldToScreen(this.position, camera, dom);
        const to = worldToScreen(
            new Vector3(this.position.x + this.#screenW, this.position.y, this.position.z),
            camera,
            dom,
        );
        const pxPerUnit = Math.abs(to.x - from.x) / this.#screenW;
        this.#pxPerUnit = pxPerUnit > 0 ? pxPerUnit : undefined;
        let scale = labelScaleFor(pxPerUnit, globalThis.devicePixelRatio || 1);
        while (
            scale > 1 &&
            (this.#screenW * scale > MAX_CANVAS || this.#screenH * scale > MAX_CANVAS)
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
        // Cumulative baseline: only a re-measure resets it, so a smooth
        // flight of small steps still crosses the band after ≥40% total.
        this.#lastMeasuredZoom = normalizedZoom;
        const desired = this.#desiredScale();
        if (desired === this.#labelScale) return;
        this.#labelScale = desired;
        this.#draw();
    }

    #style(data: TerminalScreenNodeData): Style {
        return {
            background: data.background ?? DEFAULT_BACKGROUND,
            foreground: data.foreground ?? DEFAULT_FOREGROUND,
            accent: data.colors?.accent ?? DEFAULT_ACCENT,
            line: data.colors?.line ?? DEFAULT_LINE,
            fontFamily: data.fontFamily ?? DEFAULT_FONT_FAMILY,
            fontSize: data.fontSize ?? DEFAULT_FONT_SIZE,
            cellW: data.cellWidth ?? DEFAULT_CELL_W,
            cellH: data.cellHeight ?? DEFAULT_CELL_H,
        };
    }

    #resolve(value: string | undefined, fallback: string, style: Style): string {
        if (value === undefined) return fallback;
        if (value === FG_SENTINEL) return style.background;
        if (value === BG_SENTINEL) return style.foreground;
        return value;
    }

    #draw(): void {
        const data = this.data as TerminalScreenNodeData;
        const W = this.#screenW;
        const H = this.#screenH;
        const style = this.#style(data);
        const scale = this.#labelScale;
        const canvas = createElement('canvas');
        canvas.width = Math.max(1, Math.round(W * scale));
        canvas.height = Math.max(1, Math.round(H * scale));
        this.canvas = canvas;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
        ctx.clearRect(0, 0, W, H);
        ctx.fillStyle = style.background;
        ctx.fillRect(0, 0, W, H);

        const rows = data.rows ?? [];
        // One screen pixel at any zoom: cursors and the hairline are chrome,
        // measured in screen space, converted once here at paint time.
        const hairline = this.#pxPerUnit ? 1 / this.#pxPerUnit : style.fontSize * 0.05;
        const fontFor = (run: { bold?: boolean; italic?: boolean }): string =>
            `${run.italic ? 'italic ' : ''}${run.bold ? '700 ' : ''}${style.fontSize}px ${style.fontFamily}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        (ctx as CanvasRenderingContext2D & { fontKerning?: string }).fontKerning = 'none';

        for (const row of rows) {
            const top = row.y * style.cellH;
            for (const run of row.runs) {
                if (!run.bg) continue;
                ctx.fillStyle = this.#resolve(run.bg, style.foreground, style);
                ctx.fillRect(
                    run.start * style.cellW,
                    top,
                    (run.end - run.start) * style.cellW,
                    style.cellH,
                );
            }
        }
        for (const row of rows) {
            const top = row.y * style.cellH;
            ctx.font = fontFor({});
            const measured = ctx.measureText('Ag');
            const ascent = measured.actualBoundingBoxAscent || style.fontSize * 0.8;
            const descent = measured.actualBoundingBoxDescent || style.fontSize * 0.2;
            const baseline = top + (style.cellH - (ascent + descent)) / 2 + ascent;
            for (const run of row.runs) {
                if (run.cursor) {
                    ctx.fillStyle = style.accent;
                    const left = run.start * style.cellW;
                    ctx.fillRect(left, top, style.cellW, hairline);
                    ctx.fillRect(left, top + style.cellH - hairline, style.cellW, hairline);
                    ctx.fillRect(left, top, hairline, style.cellH);
                    ctx.fillRect(left + style.cellW - hairline, top, hairline, style.cellH);
                }
                if (run.graphic || !run.text) continue;
                const x = run.start * style.cellW;
                ctx.font = fontFor(run);
                ctx.fillStyle = run.link
                    ? style.accent
                    : this.#resolve(run.fg, style.foreground, style);
                ctx.globalAlpha = run.dim ? 0.65 : 1;
                ctx.fillText(run.text, x, baseline);
                const hovered =
                    run.link !== undefined &&
                    data.hoverLink?.y === row.y &&
                    run.start >= data.hoverLink.start &&
                    run.end <= data.hoverLink.end;
                if (run.underline || run.strikethrough || hovered) {
                    const advance = ctx.measureText(run.text).width;
                    const rule = Math.max(hairline, style.fontSize * 0.045);
                    if (run.underline || hovered) {
                        ctx.fillRect(x, baseline + style.fontSize * 0.12, advance, rule);
                    }
                    if (run.strikethrough) {
                        ctx.fillRect(x, baseline - style.fontSize * 0.3, advance, rule);
                    }
                }
                ctx.globalAlpha = 1;
            }
        }

        // The hairline shared with the window; the focused window's accent.
        ctx.globalAlpha = data.focused ? 0.7 : 0.55;
        ctx.fillStyle = data.focused ? style.accent : style.line;
        ctx.fillRect(0, 0, W, hairline);
        ctx.fillRect(0, H - hairline, W, hairline);
        ctx.fillRect(0, 0, hairline, H);
        ctx.fillRect(W - hairline, 0, hairline, H);
        ctx.globalAlpha = 1;

        this.canvasTexture?.dispose();
        this.canvasTexture = new CanvasTexture(canvas);
        // Canvas paint is sRGB by construction; without the decode the
        // surface lifts to grey and no longer matches the CSS colours the
        // bridge resolved (the DOM matrix's exact card/ink/link tones).
        this.canvasTexture.colorSpace = SRGBColorSpace;
        this.canvasTexture.anisotropy = 4;
        this.planeMaterial.map = this.canvasTexture;
        this.planeMaterial.needsUpdate = true;
    }
}
