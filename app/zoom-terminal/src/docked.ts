import type { RenderModel } from '@spacegraphjs/renderer';
import type { PlateHeadItem, PlateItem, PlateRow } from 'spacegraphjs/types';
import type { ChromeColors } from './theme';
import { zAsc, type TermDef } from './layout';
import { keyOfNode, screenId } from './node-ids';
import { insideRect, offsetOrZero, trackPresses, type Rect } from './util';

/** Gap between a terminal and its docked satellite, in world units. */
export const DOCK_GAP = 12;

/**
 * Docked satellites: the shared shape of the control panel and the on-screen
 * keyboard — one native `plate` graph node per terminal (see PlateNode in
 * core), projected beside or beneath it, opened/closed/fitted as one, and
 * parked by dragging its head. The plate draws itself and generates its hit
 * areas; attribution rides renderer press/click events as `areaId`, so no
 * DOM markup, `closest()` routing, or click replay survives here. Acts land
 * on pointerdown (before the re-projection they trigger); the head stores a
 * world offset from the docked spot; a trailing click after a press-act is
 * consumed by pointerId, while synthesized clicks (a11y-mirror activation,
 * no pointerId) act once. A press that lands over a DOM card (a parked
 * plate over a matrix) is resolved host-side from the live node's areas,
 * the same seam frames use for their grip.
 */

type DockPress = { id?: string; areaId?: string; pointerId?: number };

export type DockedHost = {
    readonly stage: HTMLElement;
    defOf(key: string): TermDef | undefined;
    /** The terminal's world size, for docking a proportional satellite. */
    termSize(def: TermDef): { readonly width: number; readonly height: number };
    /** Screen pixels per world unit, for head-drag deltas. */
    pxPerUnit(): { readonly sx: number; readonly sy: number } | undefined;
    /** Client point → world point, for the DOM-interception check. */
    worldAt(clientX: number, clientY: number): { x: number; y: number } | undefined;
    /** Whether a world point sits over a DOM card that would intercept a press. */
    overDom(point: { x: number; y: number }): boolean;
    /** The winning plate area at a world point, resolved on the live node. */
    areaAt(nodeId: string, point: { x: number; y: number }): string | undefined;
    readonly colors: ChromeColors;
    readonly fontFamily: string;
    onNodePointerDown(handler: (payload: DockPress) => void): void;
    onNodeClick(handler: (payload: DockPress) => void): void;
    /** Frame terminal + satellite together. */
    fit(key: string): void;
    status(text: string): void;
    /** Re-project (and re-sync chrome, save) after any change. */
    settled(): void;
    /** Re-project a parking drag without persisting; the drag end persists. */
    readonly reproject?: () => void;
};

/** The host-declared plate content (everything but size/colours, which the factory fills). */
type DockedPlate = {
    readonly title?: string;
    readonly titleAct?: string;
    readonly titleAriaLabel?: string;
    readonly headItems?: readonly PlateHeadItem[];
    readonly rows?: readonly PlateRow[];
    readonly foot?: readonly PlateItem[];
    readonly gap?: number;
    readonly itemGap?: number;
    readonly fontSize?: number;
};

export type Docked = {
    nodes(defs: readonly TermDef[]): RenderModel['nodes'];
    edges(defs: readonly TermDef[]): RenderModel['edges'];
    toggle(key: string): void;
    setOpen(key: string, open: boolean): void;
    openKeys(defs: readonly TermDef[]): string[];
    /** Whether a world point is over an open docked plate (geometry chrome exclusion). */
    contains(point: { x: number; y: number }): boolean;
};

type DockedConfig = DockedHost & {
    /** The plate's node id and edge id/kind per terminal. */
    /** The plate's node id for a terminal key (`build:panel`). */
    readonly nodeId: (key: string) => string;
    readonly edgeId: (key: string) => string;
    readonly edgeKind: string;
    readonly noun: string;
    readonly labelOf: (def: TermDef) => string;
    /** The def fields holding open state and the parked offset. */
    readonly openField: 'panelOpen' | 'keyboardOpen';
    readonly parkField: 'panelOffset' | 'keyboardOffset';
    readonly onClose?: (key: string, def: TermDef) => void;
    readonly geometry: (
        def: TermDef,
        term: { readonly width: number; readonly height: number },
    ) => { width: number; height: number; position: [number, number, number] };
    readonly plateOf: (def: TermDef) => DockedPlate;
    /** A button-area press (or mirror activation when `viaPress` is false). */
    readonly press: (
        key: string,
        areaId: string,
        viaPress: boolean,
        api: { setOpen(key: string, open: boolean): void },
    ) => void;
    /** A tap on the head title itself (the satellite title renames), drag excluded. */
    readonly tap?: (key: string) => void;
};

export const createDocked = (cfg: DockedConfig): Docked => {
    /** Defs from the latest projection, topmost first, for hit resolution. */
    let stacked: readonly TermDef[] = [];
    /** Stacking rank per key from that projection. */
    let ranks = new Map<string, number>();

    const remember = (defs: readonly TermDef[]): void => {
        const asc = zAsc(defs);
        stacked = [...asc].reverse();
        ranks = new Map(asc.map((def, rank) => [def.key, rank]));
    };

    /** A plate's centre and the world rect the hit tests use. */
    const placementOf = (
        def: TermDef,
    ): { position: readonly [number, number, number]; rect: Rect } => {
        const { width, height, position } = cfg.geometry(def, cfg.termSize(def));
        return {
            position,
            rect: { x: position[0] - width / 2, y: position[1] - height / 2, width, height },
        };
    };

    /** The topmost open plate under a world point (latest projection only). */
    const defAt = (point: { x: number; y: number }): TermDef | undefined =>
        stacked.find(
            (def) => def[cfg.openField] && insideRect(point.x, point.y, placementOf(def).rect),
        );

    const nodeOf = (def: TermDef): RenderModel['nodes'][number] => {
        const { position, rect } = placementOf(def);
        // Per-window z band (see render.ts): the satellite rides just above
        // its owner's screen (rank + 0.5), below the next window (rank + 1).
        return {
            id: cfg.nodeId(def.key),
            kind: 'plate',
            label: cfg.labelOf(def),
            position: [position[0], position[1], (ranks.get(def.key) ?? 0) + 0.9],
            size: [rect.width, rect.height, 1],
            interactive: true,
            data: {
                ...cfg.plateOf(def),
                width: rect.width,
                height: rect.height,
                colors: cfg.colors,
                fontFamily: cfg.fontFamily,
                // Parked by projection, never core-dragged: the plate head
                // moves the terminal and the satellite follows it.
                draggable: false,
            },
        };
    };

    const setOpen = (key: string, open: boolean): void => {
        const def = cfg.defOf(key);
        if (!def || def[cfg.openField] === open) return;
        def[cfg.openField] = open;
        if (!open) cfg.onClose?.(key, def);
        cfg.settled();
        cfg.status(`${def.title} ${cfg.noun} ${open ? 'open' : 'closed'}`);
        if (open) cfg.fit(key);
    };

    // Free parking: drag the head (not a button) to store a world offset
    // from the docked spot.
    let parkDrag:
        | {
              key: string;
              x: number;
              y: number;
              moved: boolean;
              fromTitle: boolean;
              pointerId: number;
          }
        | undefined;
    // A pointer owns one active press, so one stamp per pointer covers the
    // press that already acted and the trailing renderer click it consumes.
    const consumed = new Map<number, string>();
    const pressStamp = (id: string, areaId: string): string => `${id}:${areaId}`;
    const rememberPress = (pointerId: number, id: string, areaId: string): void => {
        consumed.set(pointerId, pressStamp(id, areaId));
    };
    const consumePress = (pointerId: number, id: string, areaId: string): boolean => {
        if (consumed.get(pointerId) !== pressStamp(id, areaId)) return false;
        consumed.delete(pointerId);
        return true;
    };

    const handlePress = (
        key: string,
        areaId: string,
        pointerId: number | undefined,
        client: { x: number; y: number },
    ): void => {
        if (areaId === 'head' || areaId === 'title') {
            parkDrag = {
                key,
                x: client.x,
                y: client.y,
                moved: false,
                fromTitle: areaId === 'title',
                pointerId: pointerId ?? -1,
            };
            return;
        }
        if (areaId === 'body') return;
        if (pointerId !== undefined) rememberPress(pointerId, cfg.nodeId(key), areaId);
        cfg.press(key, areaId, true, { setOpen });
    };

    // Stage capture records press points by pointerId (renderer presses
    // carry no client coords) and resolves presses the DOM layer would
    // intercept before the canvas (a plate parked over a matrix card).
    const pressAt = trackPresses(cfg.stage);
    cfg.stage.addEventListener(
        'pointerdown',
        (event) => {
            const point = cfg.worldAt(event.clientX, event.clientY);
            if (!point || !cfg.overDom(point)) return;
            const def = defAt(point);
            if (!def) return;
            const areaId = cfg.areaAt(cfg.nodeId(def.key), point);
            if (!areaId) return;
            handlePress(def.key, areaId, event.pointerId, {
                x: event.clientX,
                y: event.clientY,
            });
            event.preventDefault();
            event.stopPropagation();
        },
        true,
    );

    /** A docked plate id's terminal key; other surfaces (frames) are not ours. */
    const keyOf = (id: string | undefined): string | undefined => {
        const key = id && keyOfNode(id);
        return key && cfg.nodeId(key) === id ? key : undefined;
    };

    cfg.onNodePointerDown((payload) => {
        const key = keyOf(payload.id);
        if (!key || !payload.areaId) return;
        const client = pressAt(payload.pointerId);
        if (!client && (payload.areaId === 'head' || payload.areaId === 'title')) return;
        handlePress(key, payload.areaId, payload.pointerId, client ?? { x: 0, y: 0 });
    });
    cfg.onNodeClick((payload) => {
        const key = keyOf(payload.id);
        if (!key || !payload.areaId) return;
        // A title tap lands at pointerup (window handler below); the click
        // path here is the mirror's synthesized activation only.
        if (payload.areaId === 'title') {
            if (payload.pointerId === undefined) cfg.tap?.(key);
            return;
        }
        if (payload.areaId === 'head' || payload.areaId === 'body') return;
        if (payload.pointerId !== undefined) {
            if (consumePress(payload.pointerId, cfg.nodeId(key), payload.areaId)) return;
        }
        cfg.press(key, payload.areaId, false, { setOpen });
    });

    window.addEventListener('pointermove', (event) => {
        if (!parkDrag || event.pointerId !== parkDrag.pointerId) return;
        const def = cfg.defOf(parkDrag.key);
        const px = cfg.pxPerUnit();
        if (!def || !px) return;
        const dx = (event.clientX - parkDrag.x) / px.sx;
        const dy = (event.clientY - parkDrag.y) / px.sy;
        if (Math.abs(event.clientX - parkDrag.x) + Math.abs(event.clientY - parkDrag.y) > 3)
            parkDrag.moved = true;
        if (!dx && !dy) return;
        const [offX, offY] = offsetOrZero(def[cfg.parkField]);
        def[cfg.parkField] = [offX + dx, offY + dy];
        parkDrag.x = event.clientX;
        parkDrag.y = event.clientY;
        // Persisting every frame would write localStorage on each pointermove.
        (cfg.reproject ?? cfg.settled)();
    });
    window.addEventListener('pointerup', (event) => {
        if (parkDrag && event.pointerId === parkDrag.pointerId) {
            if (!parkDrag.moved && parkDrag.fromTitle) cfg.tap?.(parkDrag.key);
            if (parkDrag.moved) cfg.settled();
            parkDrag = undefined;
        }
        // The trailing click (if any) was emitted before this bubble handler
        // ran; stamps left over belong to DOM-intercepted presses whose click
        // never synthesizes. Clear this pointer's either way.
        consumed.delete(event.pointerId);
    });
    window.addEventListener('pointercancel', (event) => {
        if (parkDrag?.pointerId === event.pointerId) {
            if (parkDrag.moved) cfg.settled();
            parkDrag = undefined;
        }
        consumed.delete(event.pointerId);
    });

    const openDefs = (defs: readonly TermDef[]): TermDef[] =>
        defs.filter((def) => def[cfg.openField]);
    return {
        nodes: (defs) => {
            remember(defs);
            return openDefs(defs).map(nodeOf);
        },
        edges: (defs) => {
            remember(defs);
            return openDefs(defs).map((def) => ({
                id: cfg.edgeId(def.key),
                source: screenId(def.key),
                target: cfg.nodeId(def.key),
                kind: cfg.edgeKind,
            }));
        },
        toggle: (key) => {
            const def = cfg.defOf(key);
            if (def) setOpen(key, !def[cfg.openField]);
        },
        setOpen,
        openKeys: (defs) => openDefs(defs).map((def) => def.key),
        contains: (point) => defAt(point) !== undefined,
    };
};
