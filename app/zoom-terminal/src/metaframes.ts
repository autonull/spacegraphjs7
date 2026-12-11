import type { SpaceGraphRenderer } from '@spacegraphjs/spacegraph-renderer';
import { FRAME_SUFFIX, NOTE_PREFIX, SCREEN_SUFFIX } from './node-ids';

/**
 * The live hover affordances (`__zt.metaframes()`): the renderer's hover
 * changes become the declared affordance of each hovered node, keyed by pointer.
 */

export type MetaFrameHover = { id?: string; areaId?: string };

/** The affordance a hovered node offers, when it declares one. */
export const affordanceOf = (hover: MetaFrameHover): string | undefined => {
    if (hover.areaId === 'move' || hover.areaId === 'resize') return hover.areaId;
    if (hover.id?.endsWith(FRAME_SUFFIX)) return hover.areaId ? 'activate' : 'move';
    if (hover.id?.endsWith(SCREEN_SUFFIX) || hover.id?.startsWith(NOTE_PREFIX)) return 'select';
    return undefined;
};

export type Metaframes = {
    active(): { pointerId: number; affordance: string; key: string }[];
};

export const mountMetaframes = (renderer: SpaceGraphRenderer): Metaframes => {
    const hoverFrames = new Map<number, MetaFrameHover & { id: string }>();
    renderer.on('hoverChange', ({ id, pointerId, areaId }) => {
        if (pointerId === undefined) return;
        if (id) hoverFrames.set(pointerId, { id, ...(areaId !== undefined ? { areaId } : {}) });
        else hoverFrames.delete(pointerId);
    });
    return {
        active: () =>
            [...hoverFrames.entries()].flatMap(([pointerId, hover]) => {
                const affordance = affordanceOf(hover);
                return affordance ? [{ pointerId, affordance, key: hover.id }] : [];
            }),
    };
};
