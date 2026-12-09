import type { RenderModel } from '@spacegraphjs/renderer';
import { mountMetaWidget } from '../../pi-repl/src/meta-widget';
import {
    NOTE_HEIGHT as DEFAULT_HEIGHT,
    NOTE_WIDTH as DEFAULT_WIDTH,
    settings,
    type SavedNote,
} from './settings';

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

type Note = SavedNote;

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
};

export type NotesController = {
    /** Unpinned notes as graph nodes. */
    nodes(): RenderModel['nodes'];
    /** Frame keys of the unpinned notes, in the windows' shared key space. */
    keys(): readonly string[];
    /** A note's world rect. */
    rectOf(key: string): NoteRect | undefined;
    move(key: string, dx: number, dy: number): void;
    resize(key: string, width: number, height: number): void;
    /** Create a note centred on `at` (world), staggered clear of the ones already there. */
    add(at: { x: number; y: number }): void;
    remove(key: string): void;
    togglePin(key: string): void;
    isPinned(key: string): boolean;
    count(): number;
};

const MIN_WIDTH = 160;
const MIN_HEIGHT = 80;
const STAGGER = 26;

const noteKey = (n: number): string => `note:${n}`;
const nOf = (key: string): number => Number(key.slice('note:'.length));

/** World → screen: the exact widget geometry the meta frame mounts with. */
export const pinToScreen = (
    host: Pick<NotesHost, 'projectWorld'>,
    rect: NoteRect,
): { left: number; top: number; width: number; height: number } | undefined => {
    const topLeft = host.projectWorld([rect.x, rect.y + rect.height, 0]);
    const bottomRight = host.projectWorld([rect.x + rect.width, rect.y, 0]);
    if (!topLeft || !bottomRight) return undefined;
    return {
        left: Math.round(Math.min(topLeft.x, bottomRight.x)),
        top: Math.round(Math.min(topLeft.y, bottomRight.y)),
        width: Math.round(Math.abs(bottomRight.x - topLeft.x)),
        height: Math.round(Math.abs(bottomRight.y - topLeft.y)),
    };
};

/** Screen → world: the widget's centre becomes the node's centre. */
export const unpinToWorld = (
    host: Pick<NotesHost, 'worldAt' | 'pxPerUnit'>,
    screen: {
        readonly left: number;
        readonly top: number;
        readonly width: number;
        readonly height: number;
    },
): NoteRect | undefined => {
    const scale = host.pxPerUnit();
    const centre = host.worldAt(screen.left + screen.width / 2, screen.top + screen.height / 2);
    if (!centre || !scale) return undefined;
    const width = Math.max(MIN_WIDTH, Math.abs(screen.width / scale.sx));
    const height = Math.max(MIN_HEIGHT, Math.abs(screen.height / scale.sy));
    return { x: centre.x - width / 2, y: centre.y - height / 2, width, height };
};

export const mountNotes = (host: NotesHost): NotesController => {
    const notes: Note[] = [];
    const widgets = new Map<number, { root: HTMLElement; dispose: () => void }>();
    let counter = 0;

    const save = (): void => {
        settings.save({ notes });
    };

    const changed = (): void => {
        save();
        host.onChange();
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
            minWidth: MIN_WIDTH,
            minHeight: MIN_HEIGHT,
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
            const screen = pinToScreen(host, {
                x: note.x,
                y: note.y,
                width: note.width,
                height: note.height,
            });
            note.pinned = true;
            widgets.get(note.n)?.dispose();
            widgets.delete(note.n);
            mountWidget(note, screen);
        } else {
            // Screen → world: the widget's centre becomes the node's centre.
            const rect = widgetRect(note.n);
            const world = rect ? unpinToWorld(host, rect) : undefined;
            if (world) {
                note.width = world.width;
                note.height = world.height;
                note.x = world.x;
                note.y = world.y;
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
        const saved = settings.load().notes;
        if (saved) {
            for (const note of saved) {
                notes.push(note);
                counter = Math.max(counter, note.n);
                if (note.pinned) mountWidget(note);
            }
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
        notes.push(welcome);
        mountWidget(welcome);
        save();
    };

    restore();

    // World notes are editable graph nodes, not widgets: their text arrives
    // through the stage, so capture it where it is typed and save on idle.
    let saveTimer: ReturnType<typeof setTimeout> | undefined;
    host.stage.addEventListener('input', (event) => {
        const target = event.target as HTMLElement | null;
        const holder = target?.closest<HTMLElement>('[data-node-id]');
        if (!holder?.dataset['nodeId']?.startsWith('note:')) return;
        const note = find(holder.dataset['nodeId']);
        if (!note) return;
        note.text = target?.textContent ?? '';
        clearTimeout(saveTimer);
        saveTimer = setTimeout(save, 300);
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
                        editable: true,
                        content: note.text,
                        // The frame head moves a note, exactly as it moves a window.
                        draggable: false,
                        className: 'zt-note',
                        // The card's own box is the note's surface: no status
                        // border, no card shadow, the text left to the stylesheet.
                        style: {
                            whiteSpace: 'pre-wrap',
                            background: '#1a1e24',
                            border: '1px solid #30353c',
                            borderRadius: '2px',
                            boxShadow: 'none',
                            color: '#c7cdd5',
                        },
                        minWidth: MIN_WIDTH,
                        minHeight: MIN_HEIGHT,
                    },
                })),
        keys: () => notes.filter((note) => !note.pinned).map((note) => noteKey(note.n)),
        rectOf: (key) => {
            const note = find(key);
            return note && !note.pinned
                ? { x: note.x, y: note.y, width: note.width, height: note.height }
                : undefined;
        },
        move: (key, dx, dy) => {
            const note = find(key);
            if (!note) return;
            note.x += dx;
            note.y += dy;
            host.onChange();
        },
        resize: (key, width, height) => {
            const note = find(key);
            if (!note) return;
            note.width = Math.max(MIN_WIDTH, width);
            note.height = Math.max(MIN_HEIGHT, height);
            host.onChange();
        },
        add,
        remove,
        togglePin,
        isPinned: (key: string) => {
            const note = find(key);
            return note?.pinned ?? false;
        },
        count: () => notes.length,
    };
};
