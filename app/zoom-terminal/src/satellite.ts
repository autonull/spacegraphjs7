import { clamp } from '@spacegraphjs/renderer';
import { createDocked, type Docked, type DockedHost } from './docked';
import type { TermDef } from './layout';
import {
    fractionSize,
    offsetOrZero,
    DEFAULT_COLUMNS,
    DEFAULT_ROWS,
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

export type SatelliteHost = DockedHost & {
    resize(key: string, columns: number, rows: number): void;
    /** Clone a terminal (cwd/grid/font/side); its satellite starts closed. */
    duplicate?(key: string): void;
    /** Open the rename prompt for a terminal. */
    rename?(key: string): void;
    /** Copy the terminal's working directory to the clipboard. */
    copyCwd?(key: string): void;
};

export type Satellites = Docked & {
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

/** Numeric stepper acts: field, step, bounds; font rounds to cents. */
const STEPPERS: Readonly<
    Partial<
        Record<SatelliteAct, readonly ['scale' | 'columns' | 'rows', number, number, number, true?]>
    >
> = {
    'font-down': ['scale', -0.1, MIN_SCALE, MAX_SCALE, true],
    'font-up': ['scale', 0.1, MIN_SCALE, MAX_SCALE, true],
    'cols-down': ['columns', -4, MIN_COLUMNS, MAX_COLUMNS],
    'cols-up': ['columns', 4, MIN_COLUMNS, MAX_COLUMNS],
    'rows-down': ['rows', -2, MIN_ROWS, MAX_ROWS],
    'rows-up': ['rows', 2, MIN_ROWS, MAX_ROWS],
};

const stepperRow = (label: string, value: string, down: SatelliteAct, up: SatelliteAct) => ({
    items: [
        { type: 'label' as const, text: label },
        { type: 'button' as const, act: down, label: '−', ariaLabel: `${label} down` },
        { type: 'output' as const, text: value },
        { type: 'button' as const, act: up, label: '+', ariaLabel: `${label} up` },
    ],
});

/** Satellite plate content: steppers and foot buttons as declared items. */
const plateOf = (def: TermDef) => ({
    title: `${def.title} controls`,
    titleAct: 'rename',
    titleAriaLabel: `${def.title} controls — rename terminal`,
    headItems: [{ act: 'hide', label: '×', ariaLabel: 'Hide panel' }],
    rows: [
        stepperRow('Font', `${def.scale.toFixed(2)}×`, 'font-down', 'font-up'),
        stepperRow('Cols', `${def.columns}`, 'cols-down', 'cols-up'),
        stepperRow('Rows', `${def.rows}`, 'rows-down', 'rows-up'),
    ],
    foot: [
        {
            type: 'button' as const,
            act: 'side',
            label: 'Side',
            flex: 1,
            ariaLabel: 'Move panel to the other side (also unparks it)',
        },
        {
            type: 'button' as const,
            act: 'fit',
            label: '⛶ Fit',
            flex: 1,
            ariaLabel: 'Fit terminal and panel',
        },
        {
            type: 'button' as const,
            act: 'duplicate',
            label: 'Duplicate',
            flex: 1,
            ariaLabel: 'Duplicate this terminal',
        },
        {
            type: 'button' as const,
            act: 'cwd',
            label: 'Copy cwd',
            flex: 1,
            ariaLabel: "Copy this terminal's working directory",
        },
        {
            type: 'button' as const,
            act: 'reset',
            label: 'Reset',
            flex: 1,
            ariaLabel: 'Reset font and grid',
        },
    ],
});

export const createSatellites = (host: SatelliteHost): Satellites => {
    const act = (key: string, action: SatelliteAct): void => {
        const def = host.defOf(key);
        if (!def) return;
        const finish = (): void => {
            if (GRID_ACTS.has(action)) host.resize(key, def.columns, def.rows);
            host.settled();
            if (action === 'fit') host.fit(key);
            else if (action === 'hide') host.status(`${def.title} panel closed`);
            else if (action.startsWith('font'))
                host.status(`${def.title} font ${def.scale.toFixed(2)}×`);
            else if (action === 'reset') host.status(`${def.title}: size and look reset`);
        };
        const stepper = STEPPERS[action];
        if (stepper) {
            const [field, step, min, max, round] = stepper;
            const next = def[field] + step;
            def[field] = clamp(round ? Math.round(next * 100) / 100 : next, min, max);
            return finish();
        }
        switch (action) {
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
        finish();
    };

    const docked = createDocked({
        ...host,
        suffix: ':panel',
        edgeId: (key) => `${key}:satellite-link`,
        edgeKind: 'satellite',
        noun: 'panel',
        labelOf: (def) => `${def.title} controls`,
        openField: 'panelOpen',
        parkField: 'panelOffset',
        geometry: (def, term) => {
            const width = fractionSize(
                term.width,
                PANEL_WIDTH_FRACTION,
                PANEL_MIN_WIDTH,
                PANEL_MAX_WIDTH,
            );
            const height = fractionSize(
                term.height,
                PANEL_HEIGHT_FRACTION,
                PANEL_MIN_HEIGHT,
                PANEL_MAX_HEIGHT,
            );
            // Terminal offsets are world top-lefts (y grows up): the satellite's
            // left edge sits a gap past the terminal, top-aligned with it.
            // Free parking (C2): a stored world offset from the parked spot,
            // projected instead of core-dragged, so it follows its terminal.
            const [left, top] = def.offset;
            const parkedX =
                def.panelSide === 'right'
                    ? left + term.width + PANEL_GAP
                    : left - PANEL_GAP - width;
            const [offX, offY] = offsetOrZero(def.panelOffset);
            return {
                width,
                height,
                position: [parkedX + offX + width / 2, top - height / 2 + offY, 0],
            };
        },
        plateOf,
        press: (key, areaId) => act(key, areaId as SatelliteAct),
        // A title tap (that was not a parking drag) renames the terminal.
        tap: (key) => act(key, 'rename'),
    });

    return { ...docked, act };
};
