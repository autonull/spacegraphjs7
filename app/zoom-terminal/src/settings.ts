/**
 * One versioned persistence store for the space: window layout and notes today,
 * wall/render/pinned settings as the workstreams land. Every module reads and
 * writes through here; no feature module owns its own localStorage key.
 */

export type SavedTerm = {
    key: string;
    title: string;
    columns: number;
    rows: number;
    scale: number;
    offset: [number, number];
    cwd?: string;
    lines?: readonly string[];
    pinned?: boolean;
    /** Line-height multiplier over the default leading. */
    leading?: number;
    /** Matrix surface opacity, 0.35–1. */
    opacity?: number;
    /** Matrix contrast filter, 0.7–1.6. */
    contrast?: number;
    /** Matrix background tint (graphite default). */
    tint?: string;
    panelOpen?: boolean;
    panelSide?: 'left' | 'right';
    /** Pop-out panel width in world units. */
    panelWidth?: number;
    wall?: Partial<WallConfig>;
};

export type SavedNote = {
    n: number;
    text: string;
    pinned: boolean;
    x: number;
    y: number;
    width: number;
    height: number;
};

export type WallConfig = {
    readonly pip: boolean;
    readonly edge: boolean;
    readonly flash: boolean;
    readonly summary: boolean;
    readonly minimap: boolean;
    readonly floor: boolean;
    readonly guides: boolean;
};

export type LayoutMode = 'grid' | 'shelf' | 'focus';

export type WallPreset = 'full' | 'minimal' | 'off';

const WALL_PRESETS: Record<WallPreset, WallConfig> = {
    full: {
        pip: true,
        edge: true,
        flash: true,
        summary: true,
        minimap: true,
        floor: true,
        guides: true,
    },
    minimal: {
        pip: true,
        edge: false,
        flash: true,
        summary: true,
        minimap: false,
        floor: false,
        guides: false,
    },
    off: {
        pip: false,
        edge: false,
        flash: false,
        summary: false,
        minimap: false,
        floor: false,
        guides: false,
    },
};

/** The wall's default is `minimal`: readable at rest, without edge or heads. */
export const wallOf = (wall: WallPreset | Partial<WallConfig> | undefined): WallConfig => ({
    ...WALL_PRESETS[typeof wall === 'string' ? wall : 'minimal'],
    ...(typeof wall === 'object' ? wall : {}),
});

export type Settings = {
    readonly version: 3;
    readonly layout?: readonly SavedTerm[];
    readonly notes?: readonly SavedNote[];
    readonly wall?: WallPreset | Partial<WallConfig>;
    readonly layoutMode?: LayoutMode;
};

export const NOTE_WIDTH = 300;
export const NOTE_HEIGHT = 160;

const KEY = 'zoom-terminal:settings-v3';
const LEGACY_LAYOUT = 'zoom-terminal:layout-v2';
const LEGACY_NOTES = 'zoom-terminal:notes-v2';
const LEGACY_NOTES_V1 = 'zoom-terminal:notes-v1';

const read = <T>(key: string): T | undefined => {
    try {
        const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
        return parsed === null ? undefined : (parsed as T);
    } catch {
        return undefined;
    }
};

const write = (settings: Settings): void => {
    try {
        localStorage.setItem(KEY, JSON.stringify(settings));
    } catch {
        // Persistence is a convenience; the space still works in-session.
    }
};

/** v1 notes were fixed HUD widgets: migrated as pinned, with default geometry. */
const migrate = (): Settings => {
    const stored = read<Settings>(KEY);
    if (stored) return stored;
    const layout = read<SavedTerm[]>(LEGACY_LAYOUT);
    const notes = read<SavedNote[]>(LEGACY_NOTES);
    const legacyV1 = read<{ n: number; text: string }[]>(LEGACY_NOTES_V1);
    const migrated: Settings = {
        version: 3,
        ...(Array.isArray(layout) ? { layout } : {}),
        ...(Array.isArray(notes)
            ? { notes }
            : Array.isArray(legacyV1) && legacyV1.length
              ? {
                    notes: legacyV1.map((note) => ({
                        ...note,
                        pinned: true,
                        x: 0,
                        y: 0,
                        width: NOTE_WIDTH,
                        height: NOTE_HEIGHT,
                    })),
                }
              : {}),
    };
    // The old keys stay untouched for one release, so a rollback still reads.
    write(migrated);
    return migrated;
};

let cached: Settings | undefined;

export const settings = {
    load: (): Settings => (cached ??= migrate()),
    save: (patch: Partial<Omit<Settings, 'version'>>): void => {
        const next: Settings = { ...(cached ?? migrate()), ...patch, version: 3 };
        cached = next;
        write(next);
    },
};
