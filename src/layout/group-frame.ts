import { boundsFromExtents } from './bounds';

/** An item that can take part in a frame: stable id, world position and optional footprint. */
export type FrameItem = {
    readonly id: string;
    readonly position: readonly [number, number, number];
    readonly size?: readonly [number, number] | readonly [number, number, number];
};

export type GroupFrame = {
    readonly id: string;
    readonly members: readonly string[];
    readonly position: readonly [number, number, number];
    readonly size: readonly [number, number];
};

export type GroupFrameOptions = {
    readonly id?: string;
    readonly padding?: readonly [number, number];
    readonly z?: number;
};

/** A frame is a read model over selected items; it never records a graph fact. */
export const groupFrame = (
    items: readonly FrameItem[],
    ids: readonly string[],
    options: GroupFrameOptions = {},
): GroupFrame | undefined => {
    const wanted = new Set(ids);
    const members = items.filter((item) => wanted.has(item.id));
    if (!members.length) return undefined;
    const boxes = members.map((item) => {
        const halfWidth = (item.size?.[0] ?? 0) / 2;
        const halfHeight = (item.size?.[1] ?? 0) / 2;
        return {
            left: item.position[0] - halfWidth,
            right: item.position[0] + halfWidth,
            top: item.position[1] - halfHeight,
            bottom: item.position[1] + halfHeight,
        };
    });
    const bounds = boundsFromExtents(
        Math.min(...boxes.map((box) => box.left)),
        Math.min(...boxes.map((box) => box.top)),
        options.z ?? 0,
        Math.max(...boxes.map((box) => box.right)),
        Math.max(...boxes.map((box) => box.bottom)),
        options.z ?? 0,
    );
    const [padX, padY] = options.padding ?? [24, 12];
    return {
        id: options.id ?? `group:${members.map((item) => item.id).join(',')}`,
        members: members.map((item) => item.id),
        position: [bounds.center.x, bounds.center.y, bounds.center.z],
        size: [bounds.size[0] + padX, bounds.size[1] + padY],
    };
};
