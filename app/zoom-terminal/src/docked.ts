import type { RenderModel } from '@spacegraphjs/renderer';
import { FONT_FAMILY } from '../../pi-repl/src/tui-render';
import { keyOfNode, offsetOrZero, SURFACE } from './util';

/**
 * Docked satellites: the shared shape of the control panel and the on-screen
 * keyboard — one optional graph node per terminal, projected beside or
 * beneath it, opened/closed/fitted as one, and parked by dragging its head.
 * SpaceGraph renders and hit-tests the nodes; this factory owns the node
 * boilerplate, the open/close status line, and the delegated pointer wiring
 * (acts land on pointerdown, before the re-projection they trigger; the head
 * drag stores a world offset from the docked spot; keyboard-generated clicks
 * land on click). Each satellite supplies only its geometry, markup and acts.
 */

export type DockedDef = {
    readonly key: string;
    readonly title: string;
    readonly offset: [number, number];
};

export type DockedHost<Def extends DockedDef> = {
    readonly stage: HTMLElement;
    defOf(key: string): Def | undefined;
    /** The terminal's world size, for docking a proportional satellite. */
    termSize(def: Def): { readonly width: number; readonly height: number };
    /** Screen pixels per world unit, for head-drag deltas. */
    pxPerUnit(): { readonly sx: number; readonly sy: number } | undefined;
    /** Frame terminal + satellite together. */
    fit(key: string): void;
    status(text: string): void;
    /** Re-project and re-sync chrome (and save) after any change. */
    settled(): void;
};

export type Docked<Def extends DockedDef> = {
    nodes(defs: readonly Def[]): RenderModel['nodes'];
    edges(defs: readonly Def[]): RenderModel['edges'];
    toggle(key: string): void;
    setOpen(key: string, open: boolean): void;
    openKeys(defs: readonly Def[]): string[];
};

export type DockedConfig<Def extends DockedDef, Hit> = DockedHost<Def> & {
    /** Node-id suffix (`:panel`), graph kind and edge id/kind per terminal. */
    readonly suffix: string;
    readonly kind: string;
    readonly edgeId: (key: string) => string;
    readonly edgeKind: string;
    readonly noun: string;
    readonly labelOf: (def: Def) => string;
    readonly className: string;
    readonly isOpen: (def: Def) => boolean;
    readonly setOpenValue: (def: Def, open: boolean) => void;
    readonly onClose?: (key: string) => void;
    readonly offsetOf: (def: Def) => [number, number] | undefined;
    readonly setOffset: (def: Def, offset: [number, number]) => void;
    readonly geometry: (
        def: Def,
        term: { readonly width: number; readonly height: number },
    ) => { width: number; height: number; position: [number, number, number] };
    readonly html: (def: Def) => string;
    /** The delegated act under a pointer event, when the event is one. */
    readonly hit: (event: Event) => Hit | undefined;
    readonly act: (hit: Hit, api: { setOpen(key: string, open: boolean): void }) => void;
    /** A tap on the head itself (the satellite title renames), drag excluded. */
    readonly headTap?: (event: Event, key: string, moved: boolean) => boolean;
    /** Head-drag grip selector; anything button-shaped inside it is exempt. */
    readonly headSelector: string;
};

/** The terminal key a pointer event belongs to, when it is over this satellite's node. */
export const keyFromEvent = (event: Event, suffix: string): string | undefined => {
    const holder = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-node-id]');
    const id = holder?.dataset['nodeId'];
    return id?.endsWith(suffix) ? keyOfNode(id) : undefined;
};

export const createDocked = <Def extends DockedDef, Hit>(
    cfg: DockedConfig<Def, Hit>,
): Docked<Def> => {
    const nodeOf = (def: Def): RenderModel['nodes'][number] => {
        const { width, height, position } = cfg.geometry(def, cfg.termSize(def));
        return {
            id: `${def.key}${cfg.suffix}`,
            kind: cfg.kind,
            label: cfg.labelOf(def),
            position,
            size: [width, height, 1],
            interactive: true,
            shape: 'card',
            affordances: ['activate'],
            html: cfg.html(def),
            data: {
                useRawHtml: true,
                showControls: false,
                metaWidget: false,
                // Parked by projection, never core-dragged: the frame head
                // moves the terminal and the satellite follows it.
                draggable: false,
                className: cfg.className,
                minWidth: width,
                minHeight: height,
                style: {
                    background: SURFACE.panel,
                    border: `1px solid ${SURFACE.line}`,
                    borderRadius: '6px',
                    overflow: 'hidden',
                    color: SURFACE.text,
                    fontFamily: FONT_FAMILY,
                },
            },
        };
    };

    const setOpen = (key: string, open: boolean): void => {
        const def = cfg.defOf(key);
        if (!def || cfg.isOpen(def) === open) return;
        cfg.setOpenValue(def, open);
        if (!open) cfg.onClose?.(key);
        cfg.settled();
        cfg.status(`${def.title} ${cfg.noun} ${open ? 'open' : 'closed'}`);
        if (open) cfg.fit(key);
    };

    const keyAt = (event: Event): string | undefined => keyFromEvent(event, cfg.suffix);

    // Free parking: drag the head (not a button) to store a world offset
    // from the docked spot.
    let parkDrag: { key: string; x: number; y: number; moved: boolean } | undefined;
    let parkMoved = false;
    cfg.stage.addEventListener(
        'pointerdown',
        (event) => {
            const target = event.target as HTMLElement | null;
            const key = keyAt(event);
            if (key && !target?.closest('button') && target?.closest(cfg.headSelector)) {
                parkDrag = { key, x: event.clientX, y: event.clientY, moved: false };
                parkMoved = false;
                event.preventDefault();
                event.stopPropagation();
                return;
            }
            const hit = cfg.hit(event);
            if (!hit) return;
            event.preventDefault();
            event.stopPropagation();
            cfg.act(hit, { setOpen });
        },
        true,
    );
    window.addEventListener('pointermove', (event) => {
        if (!parkDrag) return;
        const def = cfg.defOf(parkDrag.key);
        const px = cfg.pxPerUnit();
        if (!def || !px) return;
        const dx = (event.clientX - parkDrag.x) / px.sx;
        const dy = (event.clientY - parkDrag.y) / px.sy;
        if (Math.abs(event.clientX - parkDrag.x) + Math.abs(event.clientY - parkDrag.y) > 3)
            parkDrag.moved = true;
        if (!dx && !dy) return;
        const [offX, offY] = offsetOrZero(cfg.offsetOf(def));
        cfg.setOffset(def, [offX + dx, offY + dy]);
        parkDrag.x = event.clientX;
        parkDrag.y = event.clientY;
        cfg.settled();
    });
    window.addEventListener('pointerup', () => {
        if (parkDrag?.moved) parkMoved = true;
        parkDrag = undefined;
    });
    // Keyboard-generated clicks (detail 0) land here: a pointerdown act is
    // already consumed above, so only unfocused-button activation replays.
    cfg.stage.addEventListener('click', (event) => {
        const key = keyAt(event);
        if (key && cfg.headTap?.(event, key, parkMoved)) return;
        if (event.detail > 0) return;
        const hit = cfg.hit(event);
        if (hit) cfg.act(hit, { setOpen });
    });

    const openDefs = (defs: readonly Def[]): Def[] => defs.filter((def) => cfg.isOpen(def));
    return {
        nodes: (defs) => openDefs(defs).map(nodeOf),
        edges: (defs) =>
            openDefs(defs).map((def) => ({
                id: cfg.edgeId(def.key),
                source: `${def.key}:screen`,
                target: `${def.key}${cfg.suffix}`,
                kind: cfg.edgeKind,
            })),
        toggle: (key) => {
            const def = cfg.defOf(key);
            if (def) setOpen(key, !cfg.isOpen(def));
        },
        setOpen,
        openKeys: (defs) => openDefs(defs).map((def) => def.key),
    };
};
