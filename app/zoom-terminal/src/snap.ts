import type { OverlayQuad } from '@spacegraphjs/renderer';
import type { Rect } from './util';
/**
 * Snap-to-alignment: a dragged box pulls to another box's edges and
 * centres, within a tolerance in world units (the caller converts the
 * 8 screen pixels). Pure geometry: the frame gesture owns the drag and
 * the host paints the returned guides as overlay quads.
 */
/** One guide line: its world coordinate and the span it marks. */
export type SnapGuide = {
    readonly axis: 'x' | 'y';
    /** The line's world coordinate (x for a vertical, y for a horizontal). */
    readonly at: number;
    readonly from: number;
    readonly to: number;
};
export type Snap = {
    readonly dx: number;
    readonly dy: number;
    readonly guides: readonly SnapGuide[];
};
/** A snap tolerance per axis: 8 screen pixels over screen pixels per unit. */
export type SnapTolerance = { readonly x: number; readonly y: number };
const columns = (rect: Rect): readonly number[] => [
    rect.x,
    rect.x + rect.width / 2,
    rect.x + rect.width,
];
const rows = (rect: Rect): readonly number[] => [
    rect.y,
    rect.y + rect.height / 2,
    rect.y + rect.height,
];
/** The nearest target coordinate within tolerance, with its signed pull. */
const nearest = (
    own: readonly number[],
    targets: readonly number[],
    tolerance: number,
): { readonly at: number; readonly delta: number } | undefined => {
    let best: { at: number; delta: number } | undefined;
    for (const mine of own)
        for (const target of targets) {
            const delta = target - mine;
            if (Math.abs(delta) > tolerance) continue;
            if (!best || Math.abs(delta) < Math.abs(best.delta))
                best = { at: target, delta };
        }
    return best;
};
const atColumn = (rect: Rect, at: number): boolean =>
    columns(rect).some((value) => value === at);
const atRow = (rect: Rect, at: number): boolean => rows(rect).some((value) => value === at);
export const snapTo = (
    rect: Rect,
    others: readonly Rect[],
    tolerance: SnapTolerance,
): Snap => {
    const x = nearest(columns(rect), others.flatMap((other) => columns(other)), tolerance.x);
    const y = nearest(rows(rect), others.flatMap((other) => rows(other)), tolerance.y);
    const dx = x?.delta ?? 0;
    const dy = y?.delta ?? 0;
    const moved: Rect = { ...rect, x: rect.x + dx, y: rect.y + dy };
    const guides: SnapGuide[] = [];
    if (x) {
        const marked = others.filter((other) => atColumn(other, x.at));
        const from = Math.min(moved.y, ...marked.map((other) => other.y));
        const to = Math.max(
            moved.y + moved.height,
            ...marked.map((other) => other.y + other.height),
        );
        guides.push({ axis: 'x', at: x.at, from, to });
    }
    if (y) {
        const marked = others.filter((other) => atRow(other, y.at));
        const from = Math.min(moved.x, ...marked.map((other) => other.x));
        const to = Math.max(
            moved.x + moved.width,
            ...marked.map((other) => other.x + other.width),
        );
        guides.push({ axis: 'y', at: y.at, from, to });
    }
    return { dx, dy, guides };
};
/** Guide lines as world-rect overlay quads, one screen pixel wide. */
export const guideQuads = (
    guides: readonly SnapGuide[],
    thickness: number,
    fill: string,
): readonly OverlayQuad[] =>
    guides.map((guide) =>
        guide.axis === 'x'
            ? {
                  x: guide.at - thickness / 2,
                  y: guide.from,
                  width: thickness,
                  height: guide.to - guide.from,
                  fill,
              }
            : {
                  x: guide.from,
                  y: guide.at - thickness / 2,
                  width: guide.to - guide.from,
                  height: thickness,
                  fill,
              },
    );
