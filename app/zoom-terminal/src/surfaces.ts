/**
 * One geometry table for the whole space: every terminal and note surface, in
 * world or screen space. It is a derived index, not a second state: window
 * offsets/scales and note geometry stay the truth, and `sync` rebuilds the table
 * after they change. Screen rects are projected on demand, so a camera move
 * never invalidates an entry.
 */

export type Rect = {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
};
export type ScreenRect = {
    readonly left: number;
    readonly top: number;
    readonly width: number;
    readonly height: number;
};
export type CellPoint = { readonly x: number; readonly y: number };
export type SurfaceKind = 'terminal' | 'note' | 'panel' | 'keyboard';
export type SurfaceHome = 'world' | 'screen';

export type Surface = {
    readonly key: string;
    readonly kind: SurfaceKind;
    /** Human label: the window title, not its key. */
    readonly label?: string;
    readonly home: SurfaceHome;
    /** World rect: the truth for a world surface, the anchor for a pinned one. */
    readonly world: Rect;
    /** Explicit screen rect for a screen surface (pinned panels). */
    readonly screen?: ScreenRect;
    readonly columns: number;
    readonly rows: number;
    /** The window's own em multiplier; notes are 1. */
    readonly scale: number;
    /** World units per cell at this surface's own scale. */
    readonly cellW: number;
    readonly cellH: number;
    /** Elevation for z-order: higher = front. Updated by elevate(). */
    readonly order?: number;
    /** Terminal appearance, carried so the renderer needs no second lookup. */
    readonly leading?: number;
    readonly opacity?: number;
    readonly contrast?: number;
    readonly tint?: string;
};

export type SurfacesHost = {
    /** World point → the stage's own screen space (the canvas origin). */
    readonly project: (
        point: readonly [number, number, number],
    ) => { x: number; y: number } | undefined;
    /** Screen pixels per world unit. */
    readonly pxPerUnit: () => { readonly sx: number; readonly sy: number } | undefined;
};

export type SurfacesHandle = {
    /** Rebuild the table from the windows' and notes' own geometry. */
    sync(surfaces: readonly Surface[]): void;
    get(key: string): Surface | undefined;
    keys(): readonly string[];
    worldKeys(): readonly string[];
    /** The union of the world surfaces' rects, or undefined when none exist. */
    worldBounds(): Rect | undefined;
    /** A surface's rect in the stage's own screen space. */
    screen(key: string): ScreenRect | undefined;
    /** A cell block's screen rect. */
    cellScreenRect(
        key: string,
        x: number,
        y: number,
        columns: number,
        rows: number,
    ): ScreenRect | undefined;
    /** The cell under a screen point, clamped into that surface's grid. */
    cellAt(key: string, clientX: number, clientY: number): CellPoint | undefined;
    /** The topmost surface under a screen point. */
    hit(clientX: number, clientY: number): Surface | undefined;
    /** Elevate a surface to the front (highest order). Returns the new order. */
    elevate(key: string): number | undefined;
    /** Get surfaces sorted by order (front to back). */
    ordered(): readonly Surface[];
    /** Screen point → world point, from the renderer's own projection. */
    worldAt(clientX: number, clientY: number): { x: number; y: number } | undefined;
};

export const clamp = (value: number, min: number, max: number): number =>
    Math.min(max, Math.max(min, value));

/**
 * The first visible buffer row for a window's history. Without history the
 * buffer is the screen, so the top is row zero.
 */
export const topOf = (
    history: { readonly offset: number; readonly total: number } | undefined,
): number => (history ? Math.max(0, history.total - history.offset) : 0);

export const mountSurfaces = (host: SurfacesHost): SurfacesHandle => {
    const table = new Map<string, Surface>();
    let nextOrder = 0;

    /** Screen point → world point, from the renderer's own projection. */
    const worldAt = (clientX: number, clientY: number) => {
        const origin = host.project([0, 0, 0]);
        const scale = host.pxPerUnit();
        if (!origin || !scale) return undefined;
        return { x: (clientX - origin.x) / scale.sx, y: (clientY - origin.y) / scale.sy };
    };

    const screenOf = (surface: Surface): ScreenRect | undefined => {
        if (surface.home === 'screen') return surface.screen;
        const { x, y, width, height } = surface.world;
        const topLeft = host.project([x, y + height, 0]);
        const bottomRight = host.project([x + width, y, 0]);
        if (!topLeft || !bottomRight) return undefined;
        return {
            left: Math.min(topLeft.x, bottomRight.x),
            top: Math.min(topLeft.y, bottomRight.y),
            width: Math.abs(bottomRight.x - topLeft.x),
            height: Math.abs(bottomRight.y - topLeft.y),
        };
    };

    const contains = (rect: Rect, point: { x: number; y: number }): boolean =>
        point.x >= rect.x &&
        point.x <= rect.x + rect.width &&
        point.y >= rect.y &&
        point.y <= rect.y + rect.height;

    const cellAt = (key: string, clientX: number, clientY: number): CellPoint | undefined => {
        const surface = table.get(key);
        if (!surface) return undefined;
        if (surface.home === 'screen') {
            const rect = surface.screen;
            if (!rect) return undefined;
            const pitchX = rect.width / Math.max(1, surface.columns);
            const pitchY = rect.height / Math.max(1, surface.rows);
            return {
                x: clamp(Math.floor((clientX - rect.left) / pitchX), 0, surface.columns - 1),
                y: clamp(Math.floor((clientY - rect.top) / pitchY), 0, surface.rows - 1),
            };
        }
        const point = worldAt(clientX, clientY);
        if (!point) return undefined;
        // World Y grows upward: rows run downward from the block's top edge.
        return {
            x: clamp(
                Math.floor((point.x - surface.world.x) / surface.cellW),
                0,
                surface.columns - 1,
            ),
            y: clamp(
                Math.floor((surface.world.y + surface.world.height - point.y) / surface.cellH),
                0,
                surface.rows - 1,
            ),
        };
    };

    const hit = (clientX: number, clientY: number): Surface | undefined => {
        const point = worldAt(clientX, clientY);
        // Sort by order (front to back) for hit testing
        const sorted = [...table.values()].sort((a, b) => (b.order ?? 0) - (a.order ?? 0));
        for (const surface of sorted) {
            if (surface.home === 'screen') {
                const rect = surface.screen;
                if (
                    rect &&
                    clientX >= rect.left &&
                    clientX <= rect.left + rect.width &&
                    clientY >= rect.top &&
                    clientY <= rect.top + rect.height
                )
                    return surface;
                continue;
            }
            if (point && contains(surface.world, point)) return surface;
        }
        return undefined;
    };

    const elevate = (key: string): number | undefined => {
        const surface = table.get(key);
        if (!surface) return undefined;
        nextOrder += 1;
        const updated: Surface = { ...surface, order: nextOrder };
        table.set(key, updated);
        return nextOrder;
    };

    const ordered = (): readonly Surface[] => {
        return [...table.values()].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    };

    return {
        sync: (surfaces) => {
            const live = new Set(surfaces.map((surface) => surface.key));
            for (const key of table.keys()) if (!live.has(key)) table.delete(key);
            for (const surface of surfaces) {
                const existing = table.get(surface.key);
                const order = existing?.order ?? nextOrder + 1;
                if (order > nextOrder) nextOrder = order;
                table.set(surface.key, { ...surface, order });
            }
        },
        get: (key) => table.get(key),
        keys: () => [...table.keys()],
        worldKeys: () =>
            [...table.values()]
                .filter((surface) => surface.home === 'world')
                .map((surface) => surface.key),
        worldBounds: () => {
            let bounds: Rect | undefined;
            for (const surface of table.values()) {
                if (surface.home !== 'world') continue;
                const rect = surface.world;
                bounds = bounds
                    ? {
                          x: Math.min(bounds.x, rect.x),
                          y: Math.min(bounds.y, rect.y),
                          width:
                              Math.max(bounds.x + bounds.width, rect.x + rect.width) -
                              Math.min(bounds.x, rect.x),
                          height:
                              Math.max(bounds.y + bounds.height, rect.y + rect.height) -
                              Math.min(bounds.y, rect.y),
                      }
                    : rect;
            }
            return bounds;
        },
        screen: (key) => {
            const surface = table.get(key);
            return surface ? screenOf(surface) : undefined;
        },
        cellScreenRect: (key, x, y, columns, rows) => {
            const surface = table.get(key);
            if (!surface) return undefined;
            const screen = screenOf(surface);
            if (!screen) return undefined;
            if (surface.home === 'screen') {
                const pitchX = screen.width / Math.max(1, surface.columns);
                const pitchY = screen.height / Math.max(1, surface.rows);
                return {
                    left: screen.left + x * pitchX,
                    top: screen.top + y * pitchY,
                    width: columns * pitchX,
                    height: rows * pitchY,
                };
            }
            const topLeft = host.project([
                surface.world.x + x * surface.cellW,
                surface.world.y + surface.world.height - y * surface.cellH,
                0,
            ]);
            const bottomRight = host.project([
                surface.world.x + (x + columns) * surface.cellW,
                surface.world.y + surface.world.height - (y + rows) * surface.cellH,
                0,
            ]);
            if (!topLeft || !bottomRight) return undefined;
            return {
                left: Math.min(topLeft.x, bottomRight.x),
                top: Math.min(topLeft.y, bottomRight.y),
                width: Math.abs(bottomRight.x - topLeft.x),
                height: Math.abs(bottomRight.y - topLeft.y),
            };
        },
        cellAt,
        hit,
        elevate,
        ordered,
        worldAt,
    };
};
