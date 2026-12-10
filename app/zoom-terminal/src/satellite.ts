import { createDocked, type Docked, type DockedHost } from './docked';
import { escapeHtml } from './text';
import {
    clamp,
    DEFAULT_COLUMNS,
    DEFAULT_ROWS,
    keyOfNode,
    MAX_COLUMNS,
    MAX_ROWS,
    MAX_SCALE,
    MIN_COLUMNS,
    MIN_ROWS,
    MIN_SCALE,
} from './util';

/**
 * Satellite control nodes: one optional graph node per terminal, parked
 * beside it in the same space (see docked.ts for the shared wiring).
 * Steppers, not sliders: a pointer-down lands before the re-projection it
 * triggers, so no control is ever destroyed mid-gesture, and every control
 * is reachable by keyboard at any zoom. Satellites attend their terminal at
 * a small fraction of its size, capped both ways — never rivalling it.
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
    | 'cwd'
    | 'reset'
    | 'side'
    | 'duplicate'
    | 'rename';

export type SatelliteHost = DockedHost<SatelliteDef> & {
    resize(key: string, columns: number, rows: number): void;
    /** Clone a terminal (cwd/grid/font/side); its satellite starts closed. */
    duplicate?(key: string): void;
    /** Open the rename prompt for a terminal. */
    rename?(key: string): void;
    /** Copy the terminal's working directory to the clipboard. */
    copyCwd?(key: string): void;
};

export type Satellites = Docked<SatelliteDef> & {
    act(key: string, act: SatelliteAct): void;
};

const PANEL_GAP = 12;
/** Satellite size as a fraction of its terminal, capped so it stays an attendant. */
const PANEL_WIDTH_FRACTION = 0.38;
const PANEL_HEIGHT_FRACTION = 0.46;
const PANEL_MIN_WIDTH = 168;
const PANEL_MAX_WIDTH = 248;
const PANEL_MIN_HEIGHT = 148;
const PANEL_MAX_HEIGHT = 176;
/** Acts that change the grid, so the session must resize after the switch. */
const GRID_ACTS: ReadonlySet<SatelliteAct> = new Set([
    'cols-down',
    'cols-up',
    'rows-down',
    'rows-up',
    'reset',
]);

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
    `<button type="button" data-zt-act="cwd" title="Copy this terminal's working directory">Copy cwd</button>` +
    `<button type="button" data-zt-act="reset" title="Reset font and grid">Reset</button>` +
    `</div></div>`;

export const createSatellites = (host: SatelliteHost): Satellites => {
    const act = (key: string, action: SatelliteAct): void => {
        const def = host.defOf(key);
        if (!def) return;
        switch (action) {
            case 'font-down':
            case 'font-up':
                def.scale = clamp(
                    Math.round((def.scale + (action === 'font-up' ? 0.1 : -0.1)) * 100) / 100,
                    MIN_SCALE,
                    MAX_SCALE,
                );
                break;
            case 'cols-down':
            case 'cols-up':
                def.columns = clamp(
                    def.columns + (action === 'cols-up' ? 4 : -4),
                    MIN_COLUMNS,
                    MAX_COLUMNS,
                );
                break;
            case 'rows-down':
            case 'rows-up':
                def.rows = clamp(def.rows + (action === 'rows-up' ? 2 : -2), MIN_ROWS, MAX_ROWS);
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
                def.columns = DEFAULT_COLUMNS;
                def.rows = DEFAULT_ROWS;
                break;
            case 'hide':
                def.panelOpen = false;
                break;
            case 'cwd':
                host.copyCwd?.(key);
                break;
            case 'fit':
                break;
        }
        if (GRID_ACTS.has(action)) host.resize(key, def.columns, def.rows);
        host.settled();
        if (action === 'fit') host.fit(key);
        else if (action === 'hide') host.status(`${def.title} panel closed`);
        else if (action.startsWith('font')) host.status(`${def.title} font ${def.scale.toFixed(2)}×`);
        else if (action === 'reset') host.status(`${def.title}: size and look reset`);
    };

    const actFor = (event: Event): { key: string; act: SatelliteAct } | undefined => {
        const target = event.target as HTMLElement | null;
        const action = target?.closest<HTMLElement>('[data-zt-act]')?.dataset['ztAct'] as
            | SatelliteAct
            | undefined;
        const holder = target?.closest<HTMLElement>('[data-node-id]');
        if (!action || !holder?.dataset['nodeId']?.endsWith(':panel')) return undefined;
        return { key: keyOfNode(holder.dataset['nodeId']), act: action };
    };

    const docked = createDocked<SatelliteDef, { key: string; act: SatelliteAct }>({
        ...host,
        suffix: ':panel',
        kind: 'panel',
        edgeId: (key) => `${key}:satellite-link`,
        edgeKind: 'satellite',
        noun: 'panel',
        labelOf: (def) => `${def.title} controls`,
        className: 'zt-satellite-node',
        isOpen: (def) => def.panelOpen,
        setOpenValue: (def, open) => {
            def.panelOpen = open;
        },
        offsetOf: (def) => def.panelOffset,
        setOffset: (def, offset) => {
            def.panelOffset = offset;
        },
        headSelector: '.zt-satellite-head',
        geometry: (def, term) => {
            const width = clamp(
                term.width * PANEL_WIDTH_FRACTION,
                PANEL_MIN_WIDTH,
                PANEL_MAX_WIDTH,
            );
            const height = clamp(
                term.height * PANEL_HEIGHT_FRACTION,
                PANEL_MIN_HEIGHT,
                PANEL_MAX_HEIGHT,
            );
            // Terminal offsets are world top-lefts (y grows up): the satellite's
            // left edge sits a gap past the terminal, top-aligned with it.
            // Free parking (C2): a stored world offset from the parked spot,
            // projected instead of core-dragged, so it follows its terminal.
            const [left, top] = def.offset;
            const parkedX =
                def.panelSide === 'right' ? left + term.width + PANEL_GAP : left - PANEL_GAP - width;
            const [offX = 0, offY = 0] = def.panelOffset ?? [0, 0];
            return {
                width,
                height,
                position: [parkedX + offX + width / 2, top - height / 2 + offY, 0],
            };
        },
        html: buildSatelliteHtml,
        hit: actFor,
        act: (hit) => act(hit.key, hit.act),
        // A title click (that was not a parking drag) renames the terminal.
        headTap: (event, key, moved) => {
            if (moved) return false;
            if (!(event.target as HTMLElement | null)?.closest('.zt-satellite-title')) return false;
            act(key, 'rename');
            return true;
        },
    });

    return { ...docked, act };
};
