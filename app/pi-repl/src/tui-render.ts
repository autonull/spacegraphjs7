import { type RenderModel } from '@spacegraphjs/renderer';
import type { GraphSpec } from 'spacegraphjs';
import { terminalGrid } from 'spacegraphjs/terminal';

/**
 * Shared relative metrics and GraphSpec → RenderModel conversion for the tui
 * demos (gallery page and the hybrid spine terminal). One em is the graph
 * container's font size in world units; per-terminal scales multiply it and
 * the cell advance is a unitless em ratio — no absolute sizing anywhere.
 */
export const FONT_FAMILY =
    'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace';
export const LEADING = 1.3;

/** World units per em at scale 1 (the graph container's inherited font size). */
export const EM =
    Number.parseFloat(getComputedStyle(document.getElementById('graph')!).fontSize) || 13;

let cellAdvanceEm: number | undefined;
/** Cell advance in em for the configured mono font, measured once as a ratio. */
export const advanceEm = (): number => {
    if (cellAdvanceEm) return cellAdvanceEm;
    const context = document.createElement('canvas').getContext('2d');
    cellAdvanceEm = !context
        ? 0.6
        : ((context.font = `100px ${FONT_FAMILY}`),
          context.measureText('MMMMMMMMMM').width / 1000 || 0.6);
    return cellAdvanceEm;
};

/** Bridge grid for a relative scale: measured advance, exact leading pitch, no gutter. */
export const gridFor = (scale: number) =>
    terminalGrid({
        charWidth: scale * advanceEm() * EM,
        lineHeight: scale * LEADING * EM,
        gutter: 0,
    });

/** Raw-surface node data: no border, shadow or radius — rows form one surface. */
export const rawSurface = (scale: number) =>
    ({
        useRawHtml: true,
        style: { borderRadius: '0', fontSize: `${scale}em`, lineHeight: `${LEADING}` },
    }) as const;

/**
 * GraphSpec row nodes become surface rectangles at an optional world offset;
 * intra-terminal spine edges are dropped so the strokes do not seam the surface.
 */
export const toRenderModel = (
    spec: GraphSpec,
    options: {
        readonly offset?: readonly [number, number];
        readonly prefix?: string;
        readonly scale?: number;
    } = {},
): RenderModel => {
    const offset = options.offset ?? [0, 0];
    const prefix = options.prefix ?? 'tui';
    const scale = options.scale ?? 1;
    return {
        nodes: (spec.nodes ?? []).map((node) => ({
            id: node.id,
            kind: 'tui-row',
            label: node.label ?? node.id,
            html: String(node.data?.['html'] ?? ''),
            position: [
                (node.position?.[0] ?? 0) + offset[0],
                (node.position?.[1] ?? 0) + offset[1],
                node.position?.[2] ?? 0,
            ],
            size: [
                Number(node.data?.['width'] ?? 320),
                Number(node.data?.['height'] ?? scale * LEADING * EM),
                1,
            ],
            interactive: true,
            shape: 'card' as const,
            data: { ...rawSurface(scale) },
        })),
        edges: (spec.edges ?? [])
            .filter(
                (edge) =>
                    !(edge.source.startsWith(`${prefix}:`) && edge.target.startsWith(`${prefix}:`)),
            )
            .map((edge) => ({
                id: edge.id,
                source: edge.source,
                target: edge.target,
                kind: 'orders',
                directed: true,
            })),
    };
};

/** Decoded RGBA → PNG data URL (host-side image rendering for overlays). */
export const rgbaDataUrl = (width: number, height: number, rgba: Uint8Array): string => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d')!;
    context.putImageData(new ImageData(new Uint8ClampedArray(rgba), width, height), 0, 0);
    return canvas.toDataURL('image/png');
};
