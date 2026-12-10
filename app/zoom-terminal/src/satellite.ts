import type { RenderModel } from '@spacegraphjs/renderer';
import { FONT_FAMILY } from '../../pi-repl/src/tui-render';
import { escapeHtml } from './text';

/**
 * Satellite control nodes: one optional graph node per terminal, parked
 * beside it in the same space. SpaceGraph renders, projects and hit-tests
 * them; this module only projects them and answers their button acts by
 * delegation. Steppers, not sliders: a pointer-down lands before the
 * re-projection it triggers, so no control is ever destroyed mid-gesture,
 * and every control is reachable by keyboard at any zoom.
 *
 * Terminals are the top-level concern; satellites attend them at a small
 * fraction of their size (capped both ways), never rivalling them for the
 * space. The space is infinite, but it is not a dumping ground.
 */

export type SatelliteDef = {
    key: string;
    title: string;
    columns: number;
    rows: number;
    scale: number;
    offset: [number, number];
    panelOpen: boolean;
    panelSide: 'left' | 'right';
    /** World offset from the parked spot, set by dragging the satellite head. */
    panelOffset?: [number, number];
};

export type SatelliteAct =
    | 'font-down'
    | 'font-up'
    | 'cols-down'
    | 'cols-up'
    | 'rows-down'
    | 'rows-up'
    | 'fit'
    | 'hide'
    | 'reset'
    | 'side'
    | 'duplicate'
    | 'rename';

export type SatelliteHost = {
    readonly stage: HTMLElement;
    defOf(key: string): SatelliteDef | undefined;
    /** The terminal's world size, for parking a proportional satellite beside it. */
    termSize(def: SatelliteDef): { readonly width: number; readonly height: number };
    resize(key: string, columns: number, rows: number): void;
    /** Clone a terminal (cwd/grid/font/side); its satellite starts closed. */
    duplicate?(key: string): void;
    /** Open the rename prompt for a terminal. */
    rename?(key: string): void;
    /** Screen pixels per world unit, for head-drag deltas. */
    pxPerUnit(): { readonly sx: number; readonly sy: number } | undefined;
    /** Frame terminal + satellite together. */
    fit(key: string): void;
    status(text: string): void;
    /** Re-project and re-sync chrome after any change. */
    settled(): void;
};

export type Satellites = {
    nodes(defs: readonly SatelliteDef[]): RenderModel['nodes'];
    edges(defs: readonly SatelliteDef[]): RenderModel['edges'];
    toggle(key: string): void;
    setOpen(key: string, open: boolean): void;
    act(key: string, act: SatelliteAct): void;
    openKeys(defs: readonly SatelliteDef[]): string[];
};

const PANEL_GAP = 12;
/** Satellite size as a fraction of its terminal, capped so it stays an attendant. */
const PANEL_WIDTH_FRACTION = 0.38;
const PANEL_HEIGHT_FRACTION = 0.46;
const PANEL_MIN_WIDTH = 168;
const PANEL_MAX_WIDTH = 248;
const PANEL_MIN_HEIGHT = 148;
const PANEL_MAX_HEIGHT = 176;

const clamp = (value: number, min: number, max: number): number =>
    Math.min(max, Math.max(min, value));
/** A node id's owner key: `build:panel` → `build`, `note:3` → `note:3`. */
const keyOfNode = (id: string): string =>
    id.startsWith('note:') ? id : id.slice(0, Math.max(0, id.lastIndexOf(':')));

const stepper = (label: string, value: string, down: SatelliteAct, up: SatelliteAct): string =>
    `<div class="zt-sat-row"><span class="zt-sat-label">${label}</span>` +
    `<button type="button" data-zt-act="${down}" aria-label="${label} down">−</button>` +
    `<output>${value}</output>` +
    `<button type="button" data-zt-act="${up}" aria-label="${label} up">+</button></div>`;

/** Satellite markup: buttons only, no inline handlers and no live inputs. */
const buildSatelliteHtml = (def: SatelliteDef): string =>
    `<div class="zt-satellite" data-zt-satellite="${def.key}">` +
    `<div class="zt-satellite-head"><span class="zt-satellite-title" title="Click to rename · drag the head to park">` +
    `${escapeHtml(def.title)} controls</span>` +
    `<button type="button" data-zt-act="hide" title="Hide panel" aria-label="Hide panel">×</button></div>` +
    `<div class="zt-satellite-body">` +
    stepper('Font', `${def.scale.toFixed(2)}×`, 'font-down', 'font-up') +
    stepper('Cols', `${def.columns}`, 'cols-down', 'cols-up') +
    stepper('Rows', `${def.rows}`, 'rows-down', 'rows-up') +
    `</div>` +
    `<div class="zt-satellite-foot">` +
    `<button type="button" data-zt-act="side" title="Move panel to the other side (also unparks it)" aria-label="Move panel to the other side">Side</button>` +
    `<button type="button" data-zt-act="fit" title="Fit terminal and panel">⛶ Fit</button>` +
    `<button type="button" data-zt-act="duplicate" title="Duplicate this terminal (Ctrl+Shift+D)">Duplicate</button>` +
    `<button type="button" data-zt-act="reset" title="Reset font and grid">Reset</button>` +
    `</div></div>`;

export const createSatellites = (host: SatelliteHost): Satellites => {
    const nodeOf = (def: SatelliteDef): RenderModel['nodes'][number] => {
        const term = host.termSize(def);
        const panelWidth = clamp(term.width * PANEL_WIDTH_FRACTION, PANEL_MIN_WIDTH, PANEL_MAX_WIDTH);
        const panelHeight = clamp(
            term.height * PANEL_HEIGHT_FRACTION,
            PANEL_MIN_HEIGHT,
            PANEL_MAX_HEIGHT,
        );
        // Terminal offsets are world top-lefts (y grows up): the satellite's
        // left edge sits a gap past the terminal, top-aligned with it.
        const [left, top] = def.offset;
        const parkedX =
            def.panelSide === 'right' ? left + term.width + PANEL_GAP : left - PANEL_GAP - panelWidth;
        // Free parking (C2): a stored world offset from the parked spot; the
        // core never drags this node (`draggable:false`), the host projects
        // the offset instead, so it follows its terminal when that moves.
        const [offX = 0, offY = 0] = def.panelOffset ?? [0, 0];
        const panelX = parkedX + offX;
        return {
            id: `${def.key}:panel`,
            kind: 'panel',
            label: `${def.title} controls`,
            position: [panelX + panelWidth / 2, top - panelHeight / 2 + offY, 0],
            size: [panelWidth, panelHeight, 1],
            interactive: true,
            shape: 'card',
            affordances: ['activate'],
            html: buildSatelliteHtml(def),
            data: {
                useRawHtml: true,
                showControls: false,
                metaWidget: false,
                // Parked by projection, never core-dragged: the frame head
                // moves the terminal and the satellite follows it.
                draggable: false,
                className: 'zt-satellite-node',
                minWidth: panelWidth,
                minHeight: panelHeight,
                style: {
                    background: '#1b1f24',
                    border: '1px solid #30353c',
                    borderRadius: '6px',
                    overflow: 'hidden',
                    color: '#c7cdd5',
                    fontFamily: FONT_FAMILY,
                },
            },
        };
    };

    const setOpen = (key: string, open: boolean): void => {
        const def = host.defOf(key);
        if (!def || def.panelOpen === open) return;
        def.panelOpen = open;
        host.settled();
        host.status(`${def.title} panel ${open ? 'open' : 'closed'}`);
        if (open) host.fit(key);
    };

    const act = (key: string, action: SatelliteAct): void => {
        const def = host.defOf(key);
        if (!def) return;
        switch (action) {
            case 'font-down':
                def.scale = clamp(Math.round((def.scale - 0.1) * 100) / 100, 0.55, 1.9);
                break;
            case 'font-up':
                def.scale = clamp(Math.round((def.scale + 0.1) * 100) / 100, 0.55, 1.9);
                break;
            case 'cols-down':
                def.columns = clamp(def.columns - 4, 24, 180);
                break;
            case 'cols-up':
                def.columns = clamp(def.columns + 4, 24, 180);
                break;
            case 'rows-down':
                def.rows = clamp(def.rows - 2, 8, 60);
                break;
            case 'rows-up':
                def.rows = clamp(def.rows + 2, 8, 60);
                break;
            case 'side':
                def.panelSide = def.panelSide === 'right' ? 'left' : 'right';
                // Toggling sides is the way back to the parked default (C2).
                def.panelOffset = undefined;
                break;
            case 'duplicate':
                host.duplicate?.(key);
                break;
            case 'rename':
                host.rename?.(key);
                break;
            case 'reset':
                def.scale = 1;
                def.columns = 68;
                def.rows = 20;
                break;
            case 'hide':
                def.panelOpen = false;
                break;
            case 'fit':
                break;
        }
        if (
            action === 'cols-down' ||
            action === 'cols-up' ||
            action === 'rows-down' ||
            action === 'rows-up' ||
            action === 'reset'
        )
            host.resize(key, def.columns, def.rows);
        host.settled();
        if (action === 'fit') host.fit(key);
        else if (action === 'hide') host.status(`${def.title} panel closed`);
        else if (action.startsWith('font')) host.status(`${def.title} font ${def.scale.toFixed(2)}×`);
        else if (action === 'reset') host.status(`${def.title}: size and look reset`);
    };

    // Delegated acts. The core captures the pointer on pointerdown and
    // retargets the following click to the node element, so mouse/touch
    // acts land on pointerdown (capture, before the core sees it);
    // keyboard-generated clicks (detail 0) land on click.
    const actFor = (event: Event): { key: string; act: SatelliteAct } | undefined => {
        const target = event.target as HTMLElement | null;
        const action = target?.closest<HTMLElement>('[data-zt-act]')?.dataset['ztAct'] as
            | SatelliteAct
            | undefined;
        const holder = target?.closest<HTMLElement>('[data-node-id]');
        if (!action || !holder?.dataset['nodeId']?.endsWith(':panel')) return undefined;
        return { key: keyOfNode(holder.dataset['nodeId']), act: action };
    };
    // Free parking (C2): drag the head (not a button) to store a world
    // offset from the parked spot. The title click renames, but only when
    // the press did not turn into a drag.
    let parkDrag:
        | { key: string; x: number; y: number; moved: boolean }
        | undefined;
    let parkMoved = false;
    host.stage.addEventListener(
        'pointerdown',
        (event) => {
            const target = event.target as HTMLElement | null;
            const holder = target?.closest<HTMLElement>('[data-node-id]');
            const inHead = target?.closest('.zt-satellite-head');
            if (!target?.closest('button') && inHead && holder?.dataset['nodeId']?.endsWith(':panel')) {
                parkDrag = {
                    key: keyOfNode(holder.dataset['nodeId']),
                    x: event.clientX,
                    y: event.clientY,
                    moved: false,
                };
                parkMoved = false;
                event.preventDefault();
                event.stopPropagation();
                return;
            }
            const hit = actFor(event);
            if (!hit) return;
            event.preventDefault();
            event.stopPropagation();
            act(hit.key, hit.act);
        },
        true,
    );
    window.addEventListener('pointermove', (event) => {
        if (!parkDrag) return;
        const def = host.defOf(parkDrag.key);
        const px = host.pxPerUnit();
        if (!def || !px) return;
        const dx = (event.clientX - parkDrag.x) / px.sx;
        const dy = (event.clientY - parkDrag.y) / px.sy;
        if (Math.abs(event.clientX - parkDrag.x) + Math.abs(event.clientY - parkDrag.y) > 3)
            parkDrag.moved = true;
        if (!dx && !dy) return;
        const [offX = 0, offY = 0] = def.panelOffset ?? [0, 0];
        def.panelOffset = [offX + dx, offY + dy];
        parkDrag.x = event.clientX;
        parkDrag.y = event.clientY;
        host.settled();
    });
    window.addEventListener('pointerup', () => {
        if (parkDrag?.moved) parkMoved = true;
        parkDrag = undefined;
    });
    host.stage.addEventListener('click', (event) => {
        // A title click (that was not a parking drag) renames the terminal.
        const target = event.target as HTMLElement | null;
        const title = target?.closest<HTMLElement>('.zt-satellite-title');
        const titleHolder = title?.closest<HTMLElement>('[data-node-id]');
        if (title && titleHolder?.dataset['nodeId']?.endsWith(':panel') && !parkMoved) {
            act(keyOfNode(titleHolder.dataset['nodeId']), 'rename');
            return;
        }
        if (event.detail > 0) return;
        const hit = actFor(event);
        if (hit) act(hit.key, hit.act);
    });

    return {
        nodes: (defs) => defs.filter((def) => def.panelOpen).map(nodeOf),
        edges: (defs) =>
            defs
                .filter((def) => def.panelOpen)
                .map((def) => ({
                    id: `${def.key}:satellite-link`,
                    source: `${def.key}:screen`,
                    target: `${def.key}:panel`,
                    kind: 'satellite',
                })),
        toggle: (key) => {
            const def = host.defOf(key);
            if (def) setOpen(key, !def.panelOpen);
        },
        setOpen,
        act,
        openKeys: (defs) => defs.filter((def) => def.panelOpen).map((def) => def.key),
    };
};
