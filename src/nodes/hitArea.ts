import type { HitArea } from '../types';

/**
 * The winning hit area for a node-local point, if any: areas are tested
 * before the node body, and the last declared area at the point wins
 * (later = on top). Bounds are inclusive on the minimum corner.
 */
export function hitAreaAt(
    areas: readonly HitArea[] | undefined,
    localPoint: { x: number; y: number },
): HitArea | undefined {
    if (!areas?.length) return undefined;
    for (let index = areas.length - 1; index >= 0; index--) {
        const area = areas[index]!;
        if (
            localPoint.x >= area.x &&
            localPoint.x <= area.x + area.width &&
            localPoint.y >= area.y &&
            localPoint.y <= area.y + area.height
        )
            return area;
    }
    return undefined;
}
