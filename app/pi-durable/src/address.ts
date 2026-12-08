import {
    TERMINAL_LOD_BANDS,
    TERMINAL_MODES,
    TERMINAL_PROFILES,
    terminalPresentationFromKey,
    type TerminalMode,
} from 'spacegraphjs/terminal';
import { parseViewCenter, viewStateCodec, type ViewStateRecord } from 'spacegraphjs/view-state';
import { LAYOUT_NAMES, type LayoutName } from './lens';
import { PROFILES } from 'pi-kit/durable';
import { isRung, type Rung } from 'pi-kit/durable';
import { VIEW_NAMES, type ViewName } from 'pi-kit/durable';

export type Address = {
    readonly s?: string;
    readonly shot?: string;
    readonly view?: ViewName;
    readonly rung?: Rung;
    readonly layout?: LayoutName;
    readonly asOf?: number;
    readonly zoom?: number;
    readonly focus?: string;
    /** Console selection, encoded as `anchorID:offset~focusID:offset`. */
    readonly sel?: string;
    /** Console tail or followed line id. */
    readonly tail?: string;
    /** Console palette id. */
    readonly pal?: string;
    /** Console detail state as `mode` or `mode~lineID`. */
    readonly det?: string;
    /** Console selector search text; the other selector fields stay host-local. */
    readonly q?: string;
    /** Console view mode. */
    readonly mode?: TerminalMode;
    /** Focused console lens target, encoded by `terminalLensKey`. */
    readonly lens?: string;
    /** Saved console bookmark, encoded by `terminalBookmark`. */
    readonly bm?: string;
    /** Console region overlays, encoded as `on`. */
    readonly regions?: string;
    /** Pinned console fidelity band, from `TERMINAL_LOD_BANDS`. */
    readonly lod?: string;
    /** Console reading chrome, encoded by `terminalPresentationKey`. */
    readonly pres?: string;
    /** Fractal view opt-in, mirrored from the shared `fractal=1` URL key. */
    readonly fractal?: 'on';
    /** Fractal camera zoom and centre; the same shared fields Pi Agent's permalink carries. */
    readonly fzoom?: number;
    readonly fcenter?: string;
    /** Labs chrome, encoded as `on`. */
    readonly wlabs?: string;
    /** Representation weave mode, from the shared lab catalogue. */
    readonly weave?: string;
    /** Representation weave selection, a committed kernel id. */
    readonly wsel?: string;
    /** Representation weave query. */
    readonly wq?: string;
    /** Surface profile id, from `profile/PROFILES`. */
    readonly profile?: string;
    /** Comma-joined module-id override over the profile's declared modules. */
    readonly modules?: string;
    /** Named console policy preset, from `terminal/TERMINAL_PROFILES`. */
    readonly policy?: string;
    /** Comma-joined transcript overlay pins, from `OVERLAY_PIN_NAMES`. */
    readonly pins?: string;
    /** Spine orientation for the spine view: 'vertical' (default) or 'horizontal'. */
    readonly spine?: 'vertical' | 'horizontal';
};

/** Overlay surfaces pinnable from the transcript home (`g` cycles these). */
export const OVERLAY_PIN_NAMES = [
    'graph',
    'tasks',
    'timeline',
    'diff',
    'trace',
    'docs',
    'spine',
] as const;

/** Parse a comma-joined pin list; undefined for empty or unknown entries. */
export const parsePins = (value: string | undefined): readonly string[] | undefined => {
    if (value === undefined || value === '') return undefined;
    const names = value.split(',');
    const known: ReadonlySet<string> = new Set(OVERLAY_PIN_NAMES);
    return names.every((name) => known.has(name)) ? [...new Set(names)] : undefined;
};

const PROFILE_IDS: ReadonlySet<string> = new Set(PROFILES.map((profile) => profile.id));
const MODULE_IDS: ReadonlySet<string> = new Set(
    PROFILES.flatMap((profile) => profile.modules.map((module) => module.id)),
);
const POLICY_IDS: ReadonlySet<string> = new Set(TERMINAL_PROFILES.map((profile) => profile.id));

const parseModuleIDs = (value: unknown): boolean =>
    typeof value === 'string' &&
    value.length > 0 &&
    value.split(',').every((id) => id.length > 0 && MODULE_IDS.has(id));

export const CONSOLE_DETAIL_MODES = ['inline', 'popup', 'rail'] as const;
export type ConsoleDetailMode = (typeof CONSOLE_DETAIL_MODES)[number];

export const detailKey = (mode: ConsoleDetailMode, lineID?: string): string =>
    lineID ? `${mode}~${lineID}` : mode;

export const parseDetailKey = (
    key: string | undefined,
): { readonly mode: ConsoleDetailMode; readonly id?: string } | undefined => {
    if (!key) return undefined;
    const separator = key.indexOf('~');
    const mode = separator < 0 ? key : key.slice(0, separator);
    if (!CONSOLE_DETAIL_MODES.includes(mode as ConsoleDetailMode)) return undefined;
    const id = separator < 0 ? undefined : key.slice(separator + 1);
    return { mode: mode as ConsoleDetailMode, ...(id ? { id } : {}) };
};

/** The compact address is a projection of the shared view state; `rung` stays a legacy alias. */
const flatten = (address: Address): ViewStateRecord => ({
    version: 1,
    view: address.view,
    band: address.rung,
    layout: address.layout,
    focus: address.focus,
    zoom: address.zoom,
    asOf: address.asOf,
    s: address.s,
    shot: address.shot,
    sel: address.sel,
    tail: address.tail,
    pal: address.pal,
    det: address.det,
    q: address.q,
    mode: address.mode,
    lens: address.lens,
    bm: address.bm,
    regions: address.regions,
    lod: address.lod,
    pres: address.pres,
    fractal: address.fractal,
    fzoom: address.fzoom,
    fcenter: address.fcenter,
    wlabs: address.wlabs,
    weave: address.weave,
    wsel: address.wsel,
    wq: address.wq,
    profile: address.profile,
    modules: address.modules,
    policy: address.policy,
    pins: address.pins,
    spine: address.spine,
});

const parse = (record: ViewStateRecord): Address | undefined => {
    const {
        view,
        layout,
        focus,
        zoom,
        asOf,
        s,
        shot,
        sel,
        tail,
        pal,
        det,
        q,
        mode,
        lens,
        bm,
        regions,
        lod,
        pres,
        wlabs,
        weave,
        wsel,
        wq,
        fractal,
        fzoom,
        fcenter,
        profile,
        modules,
        policy,
        pins,
        spine,
    } = record;
    if (fractal !== undefined && fractal !== 'on') return undefined;
    if (fzoom !== undefined && (typeof fzoom !== 'number' || !Number.isFinite(fzoom) || fzoom <= 0))
        return undefined;
    if (fcenter !== undefined && (typeof fcenter !== 'string' || !parseViewCenter(fcenter)))
        return undefined;
    if (pres !== undefined) {
        if (typeof pres !== 'string' || terminalPresentationFromKey(pres) === undefined)
            return undefined;
    }
    if (typeof det === 'string' && !parseDetailKey(det)) return undefined;
    if (mode !== undefined && !TERMINAL_MODES.includes(mode as TerminalMode)) return undefined;
    if (
        lod !== undefined &&
        !TERMINAL_LOD_BANDS.includes(lod as (typeof TERMINAL_LOD_BANDS)[number])
    )
        return undefined;
    const band: unknown = record.band ?? record.rung;
    if (view !== undefined && !VIEW_NAMES.includes(view as ViewName)) return undefined;
    if (band !== undefined && !isRung(band)) return undefined;
    if (layout !== undefined && !LAYOUT_NAMES.includes(layout as LayoutName)) return undefined;
    for (const value of [
        s,
        shot,
        focus,
        sel,
        tail,
        pal,
        det,
        q,
        lens,
        bm,
        regions,
        lod,
        pres,
        fcenter,
        wlabs,
        weave,
        wsel,
        wq,
    ])
        if (value !== undefined && typeof value !== 'string') return undefined;
    if (wlabs !== undefined && wlabs !== 'on') return undefined;
    if (profile !== undefined && (typeof profile !== 'string' || !PROFILE_IDS.has(profile)))
        return undefined;
    if (modules !== undefined && !parseModuleIDs(modules)) return undefined;
    if (policy !== undefined && (typeof policy !== 'string' || !POLICY_IDS.has(policy)))
        return undefined;
    if (pins !== undefined && (typeof pins !== 'string' || parsePins(pins) === undefined))
        return undefined;
    if (spine !== undefined && spine !== 'vertical' && spine !== 'horizontal')
        return undefined;
    return Object.fromEntries(
        Object.entries({
            s,
            shot,
            view,
            rung: band,
            layout,
            asOf,
            zoom,
            focus,
            sel,
            tail,
            pal,
            det,
            q,
            mode,
            lens,
            bm,
            regions,
            lod,
            pres,
            fractal,
            fzoom,
            fcenter,
            wlabs,
            weave,
            wsel,
            wq,
            profile,
            modules,
            policy,
            pins,
            spine,
        }).filter(([, value]) => value !== undefined),
    ) as Address;
};

const codec = viewStateCodec<Address>({
    format: 'compact',
    keys: [
        's',
        'shot',
        'view',
        'band',
        'rung',
        'layout',
        'asOf',
        'zoom',
        'focus',
        'sel',
        'tail',
        'pal',
        'det',
        'q',
        'mode',
        'lens',
        'bm',
        'regions',
        'lod',
        'pres',
        'fractal',
        'fzoom',
        'fcenter',
        'wlabs',
        'weave',
        'wsel',
        'wq',
        'profile',
        'modules',
        'policy',
        'pins',
        'spine',
        'version',
    ],
    flatten,
    parse,
});

/** A compact, URL-safe codec for the same address the explicit query params carry. */
export const encodeAddress = (address: Address): string => codec.encode(address);

export const decodeAddress = (value: string | null | undefined): Address | undefined =>
    codec.decode(value);

export const isProfileID = (value: string): boolean => PROFILE_IDS.has(value);
export const isModuleList = (value: string): boolean => parseModuleIDs(value);
export const isPolicyID = (value: string): boolean => POLICY_IDS.has(value);
