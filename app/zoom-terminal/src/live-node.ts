/** Live core nodes: frame and plate hit areas resolved on the projected graph. */

import type { SpaceGraphRenderer } from '@spacegraphjs/spacegraph-renderer';
import type { Rect } from './util';

type LiveArea = {
    readonly id: string;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
};

type LiveNode = {
    readonly position: { readonly x: number; readonly y: number };
    readonly data?: { readonly hitAreas?: readonly LiveArea[] };
    hitAreaAt?(local: {
        readonly x: number;
        readonly y: number;
    }): { readonly id: string } | undefined;
};

const nodeAt = (renderer: SpaceGraphRenderer, id: string): LiveNode | undefined =>
    renderer.getSpaceGraph()?.graph.queryEngine.getNode(id) as LiveNode | undefined;

/** A core-generated area's world rect, from the live node's position and areas. */
export const areaWorldRect = (
    renderer: SpaceGraphRenderer,
    nodeId: string,
    areaId: string,
): Rect | undefined => {
    const node = nodeAt(renderer, nodeId);
    const area = node?.data?.hitAreas?.find((candidate) => candidate.id === areaId);
    return node && area
        ? {
              x: node.position.x + area.x,
              y: node.position.y + area.y,
              width: area.width,
              height: area.height,
          }
        : undefined;
};

/** The topmost area id at a world point, resolved on the live node. */
export const areaIdAt = (
    renderer: SpaceGraphRenderer,
    nodeId: string,
    point: { readonly x: number; readonly y: number },
): string | undefined => {
    const node = nodeAt(renderer, nodeId);
    return node?.hitAreaAt?.({ x: point.x - node.position.x, y: point.y - node.position.y })?.id;
};
