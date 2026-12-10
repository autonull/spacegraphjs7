import type { RenderModel } from '@spacegraphjs/renderer';
import { mountMetaWidget } from '../../pi-repl/src/meta-widget';
import { finiteNumber } from './text';
import { NOTE_MIN_HEIGHT, NOTE_MIN_WIDTH, parseJson, SURFACE } from './util';

/**
 * Notes: free text in the space, one concept with two homes.
 *
 * An unpinned note is a graph node, so it pans and zooms with the camera, counts
 * in `fit`, and is moved by its frame head like a terminal window. A pinned note
 * is a fixed HUD widget over the stage: always readable, never in the way of the
 * world. `togglePin` moves a note between the two, keeping its text.
 */

export type NoteRect = {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
};

type Note = {
    n: number;
    text: string;
    pinned: boolean;
    x: number;
    y: number;
    width: number;
    height: number;
};

export type NotesHost = {
    readonly stage: HTMLElement;
    /** World point → the stage's own screen space (the canvas origin). */
    readonly projectWorld: (
        point: readonly [number, number, number],
    ) => { x: number; y: number } | undefined;
    /** Stage screen point → world point. */
    readonly worldAt: (clientX: number, clientY: number) => { x: number; y: number } | undefined;
    /** Screen pixels per world unit. */
    readonly pxPerUnit: () => { readonly sx: number; readonly sy: number } | undefined;
    /** Notes changed: re-project them into the space. */
    onChange: () => void;
    status(text: string): void;
};

export type NotesController = {
    /** Unpinned notes as graph nodes. */
    nodes(): RenderModel['nodes'];
    /** Frame keys of the unpinned notes, in the windows' shared key space. */
    keys(): readonly string[];
    /** A note's world rect. */
    rectOf(key: string): NoteRect | undefined;
    /** A note's text, for copy actions. */
    textOf(key: string): string | undefined;
    move(key: string, dx: number, dy: number): void;
    resize(key: string, width: number, height: number): void;
    /** Create a note centred on `at` (world), staggered clear of the ones already there. */
    add(at: { x: number; y: number }): void;
    remove(key: string): void;
    togglePin(key: string): void;
};

// Text, pin state and geometry survive reloads via the v2 key below,
// sanitized on load like the layout.
const STORAGE_KEY = 'zoom-terminal:notes-v2';
const LEGACY_KEY = 'zoom-terminal:notes-v1';
const DEFAULT_WIDTH = 300;
const DEFAULT_HEIGHT = 160;
const STAGGER = 26;

const noteKey = (n: number): string => `note:${n}`;
const nOf = (key: string): number => Number(key.slice('note:'.length));

export const mountNotes = (host: NotesHost): NotesController => {
    const notes: Note[] = [];
    const widgets = new Map<number, { root: HTMLElement; dispose: () => void }>();
    let counter = 0;

    const save = (): void => {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(notes));
        } catch {
            // Persistence is a convenience; notes still work in-session.
        }
    };

    const changed = (): void => {
        save();
        host.onChange();
    };

    /** Debounced save for high-frequency changes (typing, drags, resizes). */
    let saveTimer: ReturnType<typeof setTimeout> | undefined;
    const scheduleSave = (): void => {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(save, 300);
    };

    const find = (key: string): Note | undefined => notes.find((note) => note.n === nOf(key));

    const widgetTemplate = (n: number): HTMLElement => {
        const root = document.createElement('div');
        root.className = 'meta-widget zt-sticky';
        root.dataset['ztNote'] = String(n);
        root.setAttribute('data-metaframe-owner', noteKey(n));
        root.innerHTML =
            `<div class="meta-head" data-meta-drag data-metaframe-move>` +
            `<span class="pane-title">note ${n}</span>` +
            `<span class="pane-spacer"></span>` +
            `<button type="button" data-act="copy" title="Copy note text" aria-label="Copy note text">⧉</button>` +
            `<button type="button" data-act="pin" title="Drop the note into the space">⇱</button>` +
            `<button type="button" data-act="close" title="Delete note">×</button>` +
            `</div><div class="meta-body" data-meta-body contenteditable="true" tabindex="0"></div>` +
            `<div class="meta-resize" data-meta-resize data-metaframe-resize aria-hidden="true"></div>`;
        root.style.left = '16px';
        root.style.bottom = '16px';
        return root;
    };

    const mountWidget = (
        note: Note,
        initial?: { left: number; top: number; width: number; height: number },
    ): void => {
        const root = widgetTemplate(note.n);
        const body = root.querySelector<HTMLElement>('.meta-body')!;
        body.textContent = note.text;
        host.stage.append(root);
        mountMetaWidget(root, {
            key: `note-${note.n}`,
            stage: host.stage,
            minWidth: NOTE_MIN_WIDTH,
            minHeight: NOTE_MIN_HEIGHT,
            defaultWidth: note.width,
            defaultHeight: note.height,
            ...(initial ? { initial: { ...initial, font: 13 } } : {}),
        });
        body.addEventListener('input', () => {
            note.text = body.textContent ?? '';
            save();
        });
        root.addEventListener('click', (event) => {
            const act = (event.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset[
                'act'
            ];
            if (act === 'copy') {
                void navigator.clipboard
                    ?.writeText(note.text)
                    .then(() => host.status(`copied note ${note.n}`))
                    .catch(() => host.status('clipboard blocked'));
            }
            if (act === 'pin') togglePin(noteKey(note.n));
            if (act === 'close') remove(noteKey(note.n));
        });
        widgets.set(note.n, { root, dispose: () => root.remove() });
    };

    /** A pinned widget's live screen rect, in the stage's own space. */
    const widgetRect = (n: number) => {
        const root = widgets.get(n)?.root;
        if (!root) return undefined;
        const stage = host.stage.getBoundingClientRect();
        const rect = root.getBoundingClientRect();
        return {
            left: rect.left - stage.left,
            top: rect.top - stage.top,
            width: rect.width,
            height: rect.height,
        };
    };

    const togglePin = (key: string): void => {
        const note = find(key);
        if (!note) return;
        if (!note.pinned) {
            // World → screen: keep the note where the eye left it.
            const tl = host.projectWorld([note.x, note.y + note.height, 0]);
            const br = host.projectWorld([note.x + note.width, note.y, 0]);
            note.pinned = true;
            widgets.get(note.n)?.dispose();
            widgets.delete(note.n);
            mountWidget(
                note,
                tl && br
                    ? {
                          left: Math.round(Math.min(tl.x, br.x)),
                          top: Math.round(Math.min(tl.y, br.y)),
                          width: Math.round(Math.abs(br.x - tl.x)),
                          height: Math.round(Math.abs(br.y - tl.y)),
                      }
                    : undefined,
            );
        } else {
            // Screen → world: the widget's centre becomes the node's centre.
            const rect = widgetRect(note.n);
            const scale = host.pxPerUnit();
            const centre = rect
                ? host.worldAt(rect.left + rect.width / 2, rect.top + rect.height / 2)
                : undefined;
            if (rect && centre && scale) {
                note.width = Math.max(NOTE_MIN_WIDTH, Math.abs(rect.width / scale.sx));
                note.height = Math.max(NOTE_MIN_HEIGHT, Math.abs(rect.height / scale.sy));
                note.x = centre.x - note.width / 2;
                note.y = centre.y - note.height / 2;
            }
            note.pinned = false;
            widgets.get(note.n)?.dispose();
            widgets.delete(note.n);
        }
        changed();
    };

    const remove = (key: string): void => {
        const index = notes.findIndex((note) => note.n === nOf(key));
        if (index < 0) return;
        widgets.get(notes[index]!.n)?.dispose();
        widgets.delete(notes[index]!.n);
        notes.splice(index, 1);
        changed();
    };

    /** Put the caret in a fresh world note: `+note` should be ready to type into. */
    const focusBody = (n: number): void => {
        requestAnimationFrame(() => {
            host.stage
                .querySelector<HTMLElement>(
                    `[data-node-id="${noteKey(n)}"] [contenteditable="true"]`,
                )
                ?.focus();
        });
    };

    const add = (at: { x: number; y: number }): void => {
        counter += 1;
        const shift = notes.length * STAGGER;
        notes.push({
            n: counter,
            text: '',
            pinned: false,
            x: at.x - DEFAULT_WIDTH / 2 + shift,
            y: at.y - DEFAULT_HEIGHT / 2 - shift,
            width: DEFAULT_WIDTH,
            height: DEFAULT_HEIGHT,
        });
        changed();
        focusBody(counter);
    };

    const restore = (): void => {
        const load = (key: string): unknown => {
            try {
                return parseJson(localStorage.getItem(key));
            } catch {
                return undefined;
            }
        };
        const seen = new Set<number>();
        const adopt = (note: Note): void => {
            if (seen.has(note.n)) return;
            seen.add(note.n);
            notes.push(note);
            counter = Math.max(counter, note.n);
            if (note.pinned) mountWidget(note);
        };
        const num = (value: unknown, fallback: number): number => finiteNumber(value) ?? fallback;
        const sane = (raw: unknown): Note | undefined => {
            if (!raw || typeof raw !== 'object') return undefined;
            const entry = raw as Record<string, unknown>;
            if (typeof entry['n'] !== 'number' || !Number.isFinite(entry['n'])) return undefined;
            return {
                n: entry['n'],
                text: typeof entry['text'] === 'string' ? entry['text'] : '',
                pinned: entry['pinned'] === true,
                x: num(entry['x'], 0),
                y: num(entry['y'], 0),
                width: Math.max(NOTE_MIN_WIDTH, num(entry['width'], DEFAULT_WIDTH)),
                height: Math.max(NOTE_MIN_HEIGHT, num(entry['height'], DEFAULT_HEIGHT)),
            };
        };
        const parsed = load(STORAGE_KEY);
        if (Array.isArray(parsed)) {
            for (const entry of parsed) {
                const note = sane(entry);
                if (note) adopt(note);
            }
            return;
        }
        // v1 notes were fixed HUD widgets with no geometry of their own.
        const legacy = load(LEGACY_KEY);
        if (Array.isArray(legacy) && legacy.length) {
            for (const note of legacy as { n: number; text: string }[]) {
                if (typeof note?.n !== 'number' || !Number.isFinite(note.n)) continue;
                adopt({
                    n: note.n,
                    text: note.text,
                    pinned: true,
                    x: 0,
                    y: 0,
                    width: DEFAULT_WIDTH,
                    height: DEFAULT_HEIGHT,
                });
            }
            save();
            return;
        }
        counter = 1;
        const welcome: Note = {
            n: 1,
            text: [
                'welcome to the zooming terminal',
                '',
                'drag my head to move me · pull my corner to resize',
                '⇱ drops me into the space, where I zoom with it',
            ].join('\n'),
            pinned: true,
            x: 0,
            y: 0,
            width: DEFAULT_WIDTH,
            height: DEFAULT_HEIGHT,
        };
        adopt(welcome);
        save();
    };

    restore();

    // World notes are editable graph nodes, not widgets: their text arrives
    // through the stage, so capture it where it is typed and save on idle.
    host.stage.addEventListener('input', (event) => {
        const target = event.target as HTMLElement | null;
        const holder = target?.closest<HTMLElement>('[data-node-id]');
        if (!holder?.dataset['nodeId']?.startsWith('note:')) return;
        const note = find(holder.dataset['nodeId']);
        if (!note) return;
        note.text = target?.textContent ?? '';
        scheduleSave();
    });

    // A note is all text: pressing anywhere inside it puts the caret where it
    // was pressed, not only on the line the editable's box happens to cover.
    host.stage.addEventListener('pointerdown', (event) => {
        const target = event.target as HTMLElement | null;
        const holder = target?.closest<HTMLElement>('[data-node-id]');
        const body = holder?.querySelector<HTMLElement>('.node-content');
        if (!body?.isContentEditable || target === body) return;
        body.focus();
    });

    return {
        nodes: () =>
            notes
                .filter((note) => !note.pinned)
                .map((note) => ({
                    id: noteKey(note.n),
                    kind: 'note',
                    label: `note ${note.n}`,
                    position: [note.x + note.width / 2, note.y + note.height / 2, 0] as [
                        number,
                        number,
                        number,
                    ],
                    size: [note.width, note.height, 1] as [number, number, number],
                    shape: 'card' as const,
                    data: {
                        metaWidget: false,
                        editable: true,
                        content: note.text,
                        // The frame head moves a note, exactly as it moves a window.
                        draggable: false,
                        className: 'zt-note',
                        // The card's own box is the note's surface: no status
                        // border, no card shadow, the text left to the stylesheet.
                        style: {
                            whiteSpace: 'pre-wrap',
                            background: SURFACE.note,
                            border: `1px solid ${SURFACE.line}`,
                            borderRadius: '2px',
                            boxShadow: 'none',
                            color: SURFACE.text,
                        },
                        minWidth: NOTE_MIN_WIDTH,
                        minHeight: NOTE_MIN_HEIGHT,
                    },
                })),
        keys: () => notes.filter((note) => !note.pinned).map((note) => noteKey(note.n)),
        rectOf: (key) => {
            const note = find(key);
            return note && !note.pinned
                ? { x: note.x, y: note.y, width: note.width, height: note.height }
                : undefined;
        },
        textOf: (key) => find(key)?.text,
        move: (key, dx, dy) => {
            const note = find(key);
            if (!note) return;
            note.x += dx;
            note.y += dy;
            scheduleSave();
            host.onChange();
        },
        resize: (key, width, height) => {
            const note = find(key);
            if (!note) return;
            note.width = Math.max(NOTE_MIN_WIDTH, width);
            note.height = Math.max(NOTE_MIN_HEIGHT, height);
            scheduleSave();
            host.onChange();
        },
        add,
        remove,
        togglePin,
    };
};
