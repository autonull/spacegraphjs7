import { clamp, isRecord, parseJson, storeJson, storedJson } from '@spacegraphjs/renderer';
import { dropView, viewAt } from './permalink';
import type { ChromeTheme } from './theme';
import {
    finiteNumber,
    MAX_COLUMNS,
    MAX_ROWS,
    MAX_SCALE,
    MIN_COLUMNS,
    MIN_ROWS,
    MIN_SCALE,
    NOTE_HEIGHT,
    NOTE_MIN_HEIGHT,
    NOTE_MIN_WIDTH,
    NOTE_WIDTH,
} from './util';

/**
 * One workspace document: the windows, the notes, the camera, the theme and
 * the profiles of one wall. An index names every workspace and which one is
 * current; each document lives under its own key, so a second tab on the
 * same wall writes the same document and the last write wins.
 *
 * The document has no version and no migration: it is the shape this build
 * writes, and another build's keys are ignored. A session id names a live
 * shell on this machine only: it rides in `sessions`, and an export never
 * carries it. The slices stay opaque here — `layout.ts` and this module
 * sanitize their own shapes, so one bad field costs that field.
 */

export type TermBase = {
    key: string;
    title: string;
    columns: number;
    rows: number;
    scale: number;
    offset: [number, number];
    /** Parked satellite offset from its default spot, when head-dragged. */
    panelOffset?: [number, number];
    /** Custom program for a PTY window (absent = the user's shell). */
    command?: string;
    args?: readonly string[];
    /** The user renamed this window; a program-set title must not override. */
    titleCustom?: boolean;
    keyboardOpen?: boolean;
    /** Parked keyboard offset from its docked spot, when head-dragged. */
    keyboardOffset?: [number, number];
    panelOpen?: boolean;
    panelSide?: 'left' | 'right';
    /** Simulated window with a background job that keeps printing. */
    worker?: boolean;
    /** The host's PTY session, in memory only: a reload reattaches it. */
    sessionId?: string;
};

export type SavedTerm = TermBase & {
    cwd?: string;
    lines?: readonly string[];
};

/** A saved command: the launch settings of a window, without its identity. */
export type Profile = {
    /** The profile's name and the window title it launches. */
    title: string;
    columns: number;
    rows: number;
    scale: number;
    command?: string;
    args?: readonly string[];
    cwd?: string;
    panelSide?: 'left' | 'right';
};

/**
 * A note is an annotation: `id`, an optional `target` window key and a
 * plain-text `body`; `data` keeps its placement, pin and anchor offset.
 */
export type Note = {
    id: string;
    target?: string;
    body: string;
    data: {
        pinned: boolean;
        x: number;
        y: number;
        width: number;
        height: number;
        /** The note's offset from its target window, while anchored. */
        anchor?: [number, number];
    };
};

export type Camera = { readonly zoom: number; readonly center: [number, number, number] };

export type WorkspaceDocument = {
    name: string;
    /** Saved windows, sanitized by `sanitizeSavedTerms` on read. */
    terms: unknown;
    /** Saved notes, sanitized by `sanitizeNotes` on read. */
    notes: unknown;
    camera?: Camera;
    theme: ChromeTheme;
    /** Saved commands (a `SavedTerm` without its identity), sanitized on read. */
    profiles: Profile[];
    /** Window key → host session id; machine-local, stripped on export. */
    sessions: Record<string, string>;
};

export type WorkspaceIndex = { readonly current: string; readonly slugs: readonly string[] };

const SEED_SLUG = 'welcome';
const SEED_NAME = 'Welcome';
const INDEX_KEY = 'zoom-terminal:workspaces';
const docKey = (slug: string): string => `zoom-terminal:workspace:${slug}`;
/** The theme hint the inline boot script reads before this module loads. */
export const THEME_HINT = 'zoom-terminal:theme';
/** The wall this window pinned; a switch rewrites it before the reload. */
const WALL_KEY = 'zoom-terminal:wall';

/** The wall this window shows: its saved pin, else the index's last used. */
const pinnedSlug = (slugs: readonly string[]): string | undefined => {
    try {
        const pinned = sessionStorage.getItem(WALL_KEY);
        return pinned && slugs.includes(pinned) ? pinned : undefined;
    } catch {
        return undefined;
    }
};

/** Pin this window to a wall: a reload keeps it, a new window does not. */
const pinSlug = (slug: string): void => {
    try {
        sessionStorage.setItem(WALL_KEY, slug);
    } catch {
        // Storage can be blocked: the window falls back to the last used wall.
    }
};

/** A stored value, with `null` (an absent key) read as absent. */
const storedValue = (key: string): unknown => {
    const value = storedJson(key);
    return value === null ? undefined : value;
};

/** A workspace slug: lowercase words joined by single hyphens. */
const slugOf = (name: string): string =>
    name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || SEED_SLUG;

const isSlug = (value: unknown): value is string =>
    typeof value === 'string' && /^[a-z0-9][a-z0-9-]*$/.test(value);

/** A free slug for `base`: the same one when nothing owns it, else `-2`, `-3`… */
const freeSlug = (base: string, taken: ReadonlySet<string>): string => {
    let slug = base;
    for (let index = 2; taken.has(slug); index += 1) slug = `${base}-${index}`;
    return slug;
};

const indexOf = (value: unknown): WorkspaceIndex | undefined => {
    if (!isRecord(value)) return undefined;
    const slugs = [...new Set(Array.isArray(value['slugs']) ? value['slugs'].filter(isSlug) : [])];
    const current = isSlug(value['current']) ? value['current'] : slugs[0];
    if (!current) return undefined;
    return { current, slugs: slugs.includes(current) ? slugs : [...slugs, current] };
};

const cameraOf = (value: unknown): Camera | undefined => {
    if (!isRecord(value)) return undefined;
    const zoom = finiteNumber(value['zoom']);
    const raw = value['center'];
    if (zoom === undefined || zoom <= 0 || !Array.isArray(raw)) return undefined;
    const center = [finiteNumber(raw[0]), finiteNumber(raw[1]), finiteNumber(raw[2])];
    if (center.some((entry) => entry === undefined)) return undefined;
    return { zoom, center: [center[0]!, center[1]!, center[2]!] };
};

/** A session id: the UUID the registry hands out. */
const isSessionId = (value: unknown): value is string =>
    typeof value === 'string' && /^[0-9a-f-]{36}$/i.test(value);

const sessionsOf = (value: unknown): Record<string, string> =>
    isRecord(value)
        ? Object.fromEntries(
              Object.entries(value).filter((entry): entry is [string, string] =>
                  isSessionId(entry[1]),
              ),
          )
        : {};

/** A document from storage or an import: the name only, the slices opaque. */
const documentOf = (value: unknown): WorkspaceDocument | undefined => {
    if (!isRecord(value)) return undefined;
    const name = value['name'];
    if (typeof name !== 'string' || !name.trim()) return undefined;
    const profiles = value['profiles'];
    return {
        name: name.trim(),
        terms: value['terms'],
        notes: value['notes'],
        camera: cameraOf(value['camera']),
        theme: value['theme'] === 'friendly' ? 'friendly' : 'minimal',
        profiles: profilesOf(profiles),
        sessions: sessionsOf(value['sessions']),
    };
};

const seedDocument = (name = SEED_NAME): WorkspaceDocument => ({
    name,
    terms: undefined,
    notes: undefined,
    theme: 'minimal',
    profiles: [],
    sessions: {},
});

/** The URL picks a workspace: `?workspace=<name or slug>`. */
const urlSlug = (): string | undefined => {
    const param = new URLSearchParams(location.search).get('workspace');
    return param ? slugOf(param) : undefined;
};

/** The URL selection is applied and persisted: remove it from the address. */
const cleanWorkspaceParam = (): void => {
    const url = new URL(location.href);
    url.searchParams.delete('workspace');
    history.replaceState(null, '', url);
};

/** Write the pre-paint theme hint; storage may be blocked and the doc stays. */
const hintTheme = (theme: ChromeTheme): void => {
    try {
        localStorage.setItem(THEME_HINT, theme);
    } catch {
        // Storage can be blocked: the live switch still applies.
    }
};

const welcomeNote = (): Note => ({
    id: 'welcome',
    body: [
        'welcome to the zooming terminal',
        '',
        'drag my head to move me · pull my corner to resize',
        '⇱ drops me into the space, where I zoom with it',
        '⚓ anchors me to a window · Ctrl+Enter sends my last line',
    ].join('\n'),
    data: {
        pinned: true,
        x: 0,
        y: 0,
        width: NOTE_WIDTH,
        height: NOTE_HEIGHT,
    },
});

/** The anchor offset from a target window: a pair of finite numbers. */
const anchorOf = (value: unknown): [number, number] | undefined => {
    if (!Array.isArray(value) || value.length !== 2) return undefined;
    const dx = finiteNumber(value[0]);
    const dy = finiteNumber(value[1]);
    return dx === undefined || dy === undefined ? undefined : [dx, dy];
};

/** A note's placement: one bad field costs that field, not the note. */
const noteDataOf = (value: unknown): Note['data'] => {
    const data = isRecord(value) ? value : {};
    const sizeOf = (field: string, fallback: number, min: number): number =>
        Math.max(min, finiteNumber(data[field]) ?? fallback);
    const anchor = anchorOf(data['anchor']);
    return {
        pinned: data['pinned'] === true,
        x: finiteNumber(data['x']) ?? 0,
        y: finiteNumber(data['y']) ?? 0,
        width: sizeOf('width', NOTE_WIDTH, NOTE_MIN_WIDTH),
        height: sizeOf('height', NOTE_HEIGHT, NOTE_MIN_HEIGHT),
        ...(anchor ? { anchor } : {}),
    };
};

/** One stored note, sanitized: a usable id and a plain-text body survive. */
const noteOf = (value: unknown): Note | undefined => {
    if (!isRecord(value)) return undefined;
    const id = value['id'];
    if (typeof id !== 'string' || !id) return undefined;
    const target = value['target'];
    return {
        id,
        ...(typeof target === 'string' && target ? { target } : {}),
        body: typeof value['body'] === 'string' ? value['body'] : '',
        data: noteDataOf(value['data']),
    };
};

/**
 * Validate parsed notes: entries with a usable id survive, duplicates
 * drop, and an empty list stays empty (the user deleted every note).
 */
const sanitizeNotes = (value: unknown): Note[] | undefined => {
    if (!Array.isArray(value)) return undefined;
    const seen = new Set<string>();
    return value.flatMap((entry) => {
        const note = noteOf(entry);
        if (!note || seen.has(note.id)) return [];
        seen.add(note.id);
        return [note];
    });
};

/** An optional saved boolean: only `true` is kept, anything else means default. */
const flagOf = (value: unknown): true | undefined => (value === true ? true : undefined);

/** A docked side, when the stored value names one; anything else is the default. */
const sideOf = (value: unknown): 'left' | 'right' | undefined =>
    value === 'left' || value === 'right' ? value : undefined;

/** A usable, unique key: `:` is the node-id separator (`key:screen`). */
const usableKey = (key: unknown, seen: Set<string>): key is string =>
    typeof key === 'string' && !!key && !key.includes(':') && !seen.has(key);

const usableTitle = (title: unknown): title is string =>
    typeof title === 'string' && title.length > 0;

const stringsOf = (value: unknown): string[] | undefined =>
    Array.isArray(value)
        ? value.filter((entry): entry is string => typeof entry === 'string')
        : undefined;

const pairOf = (value: unknown): [number, number] | undefined => {
    if (!Array.isArray(value)) return undefined;
    const first = finiteNumber(value[0]);
    const second = finiteNumber(value[1]);
    return first !== undefined && second !== undefined ? [first, second] : undefined;
};

/** A positive grid, or undefined when any component is missing or invalid. */
const gridOf = (raw: Record<string, unknown>) => {
    const columns = finiteNumber(raw['columns']);
    const rows = finiteNumber(raw['rows']);
    const scale = finiteNumber(raw['scale']);
    return columns !== undefined &&
        rows !== undefined &&
        scale !== undefined &&
        columns >= 1 &&
        rows >= 1 &&
        scale > 0
        ? { columns, rows, scale }
        : undefined;
};

/**
 * Validate the saved terms: entries with a usable key/title/grid/offset
 * survive with dead fields stripped, the rest are dropped. A corrupt value
 * must always yield sane definitions or `undefined`.
 */
export const sanitizeSavedTerms = (value: unknown): SavedTerm[] | undefined => {
    if (!Array.isArray(value)) return undefined;
    const seen = new Set<string>();
    const terms = value.flatMap((entry) => {
        const term = sanitizeSavedTerm(entry, seen);
        return term ? [term] : [];
    });
    return terms.length ? terms : undefined;
};

/**
 * One saved entry, sanitized against a shared key set. A corrupt key,
 * title, grid or offset drops the entry; valid ones keep only live fields.
 */
const sanitizeSavedTerm = (value: unknown, seen: Set<string>): SavedTerm | undefined => {
    if (!isRecord(value)) return undefined;
    const key = value['key'];
    const title = value['title'];
    const offset = pairOf(value['offset']);
    const grid = gridOf(value);
    if (!usableKey(key, seen) || !usableTitle(title) || !offset || !grid) return undefined;
    seen.add(key);
    const panelOffset = pairOf(value['panelOffset']);
    const keyboardOffset = pairOf(value['keyboardOffset']);
    const lines = stringsOf(value['lines']);
    const args = stringsOf(value['args']);
    const command = value['command'];
    return {
        key,
        title,
        // Clamp a stored grid/scale to the interactive bounds: a corrupt
        // value shrinks once on load and no gesture re-clamps it.
        columns: clamp(Math.round(grid.columns), MIN_COLUMNS, MAX_COLUMNS),
        rows: clamp(Math.round(grid.rows), MIN_ROWS, MAX_ROWS),
        scale: clamp(grid.scale, MIN_SCALE, MAX_SCALE),
        offset,
        // Undefined entries are not stored, and read back as the default.
        panelOffset,
        keyboardOffset,
        lines: lines?.length ? lines : undefined,
        args: args?.length ? args : undefined,
        cwd: typeof value['cwd'] === 'string' ? value['cwd'] : undefined,
        panelSide: sideOf(value['panelSide']),
        command: typeof command === 'string' && command ? command : undefined,
        panelOpen: flagOf(value['panelOpen']),
        keyboardOpen: flagOf(value['keyboardOpen']),
        titleCustom: flagOf(value['titleCustom']),
        worker: flagOf(value['worker']),
    };
};

/** A profile's command line: only non-empty strings survive. */
const commandOf = (value: unknown): string | undefined =>
    typeof value === 'string' && value ? value : undefined;

/** Saved profiles, sanitized: a bad title or grid drops the entry. */
const profilesOf = (value: unknown): Profile[] =>
    Array.isArray(value)
        ? value.flatMap((entry) => {
              if (!isRecord(entry)) return [];
              const title = entry['title'];
              const grid = gridOf(entry);
              if (typeof title !== 'string' || !title.trim() || !grid) return [];
              return [
                  {
                      title: title.trim(),
                      columns: clamp(Math.round(grid.columns), MIN_COLUMNS, MAX_COLUMNS),
                      rows: clamp(Math.round(grid.rows), MIN_ROWS, MAX_ROWS),
                      scale: clamp(grid.scale, MIN_SCALE, MAX_SCALE),
                      command: commandOf(entry['command']),
                      args: stringsOf(entry['args']),
                      cwd: typeof entry['cwd'] === 'string' ? entry['cwd'] : undefined,
                      panelSide: sideOf(entry['panelSide']),
                  },
              ];
          })
        : [];

/** The live document, its index entry and the pending writes around them. */
export type Workspace = {
    readonly slug: string;
    doc(): WorkspaceDocument;
    index(): WorkspaceIndex;
    /** Merge a change into the current document and persist it. */
    write(patch: Partial<WorkspaceDocument>): void;
    /** The saved windows; `undefined` asks the seed wall. */
    terms(): SavedTerm[] | undefined;
    setTerms(terms: readonly SavedTerm[]): void;
    /** The notes to mount, seeded with the welcome note on a first run. */
    notes(): Note[];
    setNotes(notes: readonly Note[]): void;
    sessionOf(key: string): string | undefined;
    rememberSession(key: string, id: string): void;
    forgetSession(key: string): void;
    camera(): Camera | undefined;
    /** Remember the camera, debounced: a gesture writes once it settles. */
    rememberCamera(viewport: Camera): void;
    setTheme(theme: ChromeTheme): void;
    /** Flush a pending camera write before a switch or an export. */
    flush(): void;
    /** Select a workspace by name or slug; `false` when there is none. */
    switchTo(name: string): boolean;
    /** Copy the current document under `name` and make the copy current. */
    saveAs(name: string): string;
    /** Replace the Welcome workspace with the seed wall and make it current. */
    reset(): void;
    /** The document as JSON, with the session ids stripped. */
    exportJson(): string;
    /** Adopt an exported document as a new workspace; `false` when it is not one. */
    importJson(text: string): boolean;
    /** A second tab wrote the current document; call `fn` once per write. */
    watch(fn: () => void): void;
    /** One report about the boot selection, read once. */
    notice(): string | undefined;
};

type State = {
    readonly slug: string;
    readonly doc: WorkspaceDocument;
    readonly index: WorkspaceIndex;
};

export const createWorkspace = (): Workspace => {
    let state: State | undefined;
    let notice: string | undefined;
    let cameraTimer: ReturnType<typeof setTimeout> | undefined;
    let pendingCamera: Camera | undefined;
    /** A switch reloads: this tab's old document must not write again. */
    let closed = false;

    /** The first read opens the document: the URL selects, else the index. */
    const open = (): State => {
        const storedIndex = indexOf(storedValue(INDEX_KEY));
        // A permalink names its wall too: the boot selects it like `?workspace=`.
        const wanted = urlSlug() ?? viewAt(location.search)?.slug;
        const index: WorkspaceIndex = storedIndex ?? {
            current: SEED_SLUG,
            slugs: [SEED_SLUG],
        };
        const pinned = pinnedSlug(index.slugs);
        const selected =
            wanted !== undefined && index.slugs.includes(wanted)
                ? wanted
                : (pinned ?? index.current);
        if (wanted !== undefined && selected !== wanted)
            notice = `no workspace ${wanted} — ${selected}`;
        // Only an explicit URL moves the last used wall: a pinned reload
        // keeps this window where it was without moving other windows.
        const next: WorkspaceIndex =
            wanted !== undefined && selected === wanted && selected !== index.current
                ? { current: selected, slugs: index.slugs }
                : index;
        // The selection persists, so drop the param: a later switch sticks
        // instead of a stale URL pulling the boot back on every load.
        if (wanted !== undefined && selected === wanted) cleanWorkspaceParam();
        // The index lands with the first document: a URL boot needs it.
        if (next !== index || storedIndex === undefined) storeJson(INDEX_KEY, next);
        pinSlug(selected);
        const stored = documentOf(storedValue(docKey(selected)));
        if (stored) return { slug: selected, doc: stored, index: next };
        // No document yet: the wall starts from the seed wall.
        const doc = seedDocument(selected === SEED_SLUG ? SEED_NAME : selected);
        storeJson(docKey(selected), doc);
        return { slug: selected, doc, index: next };
    };

    const stateOf = (): State => (state ??= open());

    const write = (patch: Partial<WorkspaceDocument>): void => {
        if (closed) return;
        const current = stateOf();
        const doc = { ...current.doc, ...patch };
        state = { ...current, doc };
        storeJson(docKey(current.slug), doc);
    };

    const flush = (): void => {
        if (cameraTimer === undefined) return;
        clearTimeout(cameraTimer);
        cameraTimer = undefined;
        const viewport = pendingCamera;
        pendingCamera = undefined;
        if (viewport) write({ camera: viewport });
    };

    /** A document operation applies on the next boot: stop writing this one. */
    const stop = (): void => {
        closed = true;
        state = undefined;
        // The operation replaces the view: an old permalink must not replay.
        dropView();
        clearTimeout(cameraTimer);
        cameraTimer = undefined;
        pendingCamera = undefined;
    };

    const saveAs = (name: string): string => {
        const current = stateOf();
        const label = name.trim() || SEED_NAME;
        const slug = freeSlug(slugOf(label), new Set(current.index.slugs));
        // A copy shares its wall, never a live shell: session ids drop.
        storeJson(docKey(slug), { ...current.doc, name: label, sessions: {} });
        storeJson(INDEX_KEY, { current: slug, slugs: [...current.index.slugs, slug] });
        pinSlug(slug);
        hintTheme(current.doc.theme);
        stop();
        return slug;
    };

    const reset = (): void => {
        const current = stateOf();
        const slugs = current.index.slugs.includes(SEED_SLUG)
            ? current.index.slugs
            : [...current.index.slugs, SEED_SLUG];
        storeJson(docKey(SEED_SLUG), seedDocument());
        storeJson(INDEX_KEY, { current: SEED_SLUG, slugs });
        pinSlug(SEED_SLUG);
        hintTheme('minimal');
        stop();
    };

    const importJson = (text: string): boolean => {
        const doc = documentOf(parseJson(text));
        if (!doc) return false;
        const current = stateOf();
        const slug = freeSlug(slugOf(doc.name), new Set(current.index.slugs));
        storeJson(docKey(slug), { ...doc, sessions: {} });
        storeJson(INDEX_KEY, { current: slug, slugs: [...current.index.slugs, slug] });
        pinSlug(slug);
        hintTheme(doc.theme);
        stop();
        return true;
    };

    return {
        get slug() {
            return stateOf().slug;
        },
        doc: () => stateOf().doc,
        index: () => stateOf().index,
        write,
        terms: () => sanitizeSavedTerms(stateOf().doc.terms),
        setTerms: (terms) => write({ terms }),
        notes: () => {
            const saved = sanitizeNotes(stateOf().doc.notes);
            if (saved) return saved;
            const seeded = [welcomeNote()];
            write({ notes: seeded });
            return seeded;
        },
        // A note is already the document's shape; the write serializes it.
        setNotes: (notes) => write({ notes }),
        sessionOf: (key) => stateOf().doc.sessions[key],
        rememberSession: (key, id) => {
            const sessions = stateOf().doc.sessions;
            if (sessions[key] === id) return;
            write({ sessions: { ...sessions, [key]: id } });
        },
        forgetSession: (key) => {
            const sessions = stateOf().doc.sessions;
            if (!(key in sessions)) return;
            const next = { ...sessions };
            delete next[key];
            write({ sessions: next });
        },
        camera: () => stateOf().doc.camera,
        rememberCamera: (viewport) => {
            pendingCamera = viewport;
            clearTimeout(cameraTimer);
            cameraTimer = setTimeout(flush, 300);
        },
        setTheme: (theme) => {
            write({ theme });
            hintTheme(theme);
        },
        flush,
        switchTo: (name) => {
            const current = stateOf();
            const slug = slugOf(name);
            if (!current.index.slugs.includes(slug)) return false;
            flush();
            storeJson(INDEX_KEY, { current: slug, slugs: current.index.slugs });
            pinSlug(slug);
            const target = documentOf(storedValue(docKey(slug)));
            if (target) hintTheme(target.theme);
            stop();
            return true;
        },
        saveAs,
        reset,
        exportJson: () => JSON.stringify({ ...stateOf().doc, sessions: {} }),
        importJson,
        watch: (fn) => {
            const key = docKey(stateOf().slug);
            window.addEventListener('storage', (event) => {
                if (event.key === key) fn();
            });
        },
        notice: () => {
            stateOf();
            const text = notice;
            notice = undefined;
            return text;
        },
    };
};

/** The host's one document: every module reads and writes through it. */
export const wall = createWorkspace();
