import {
    isRecord,
    mountMetaWidget,
    projectWorldRect,
    storeJson,
    storedJson,
    type MetaWidgetHandle,
    type RenderModel,
} from '@spacegraphjs/renderer';
import { finiteNumber } from './layout';
import { NOTE_PREFIX, noteId, noteIndexOf } from './node-ids';
import {
    actButton,
    actOf,
    announceCopy,
    holderOf,
    insideRect,
    nodeIdOf,
    NOTE_MIN_HEIGHT,
    NOTE_MIN_WIDTH,
    targetOf,
    type Rect,
} from './util';
import { SURFACE } from './theme';

/**
 * Notes: free text in the space, one concept with two homes.
 *
 * An unpinned note is a graph node, so it pans and zooms with the camera, counts
 * in `fit`, and is moved by its frame head like a terminal window. A pinned note
 * is a fixed HUD widget over the stage: always readable, never in the way of the
 * world. `togglePin` moves a note between the two, keeping its text.
 */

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
    rectOf(key: string): Rect | undefined;
    /** Whether a world point is over a note (notes stack above terminals). */
    contains(point: { readonly x: number; readonly y: number }): boolean;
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

export const mountNotes = (host: NotesHost): NotesController => {
    const notes: Note[] = [];
    const widgets = new Map<
        number,
        { root: HTMLElement; handle: MetaWidgetHandle; dispose: () => void }
    >();
    let counter = 0;

    const save = (): void => storeJson(STORAGE_KEY, notes);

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

    const findNote = (key: string): Note | undefined =>
        notes.find((note) => note.n === noteIndexOf(key));

    /** The notes that live in the world (pinned ones are HUD widgets). */
    const worldNotes = (): Note[] => notes.filter((note) => !note.pinned);

    const disposeWidget = (n: number): void => {
        widgets.get(n)?.dispose();
        widgets.delete(n);
    };

    /** Mutate one note, then persist (debounced) and re-project. */
    const mutate = (key: string, fn: (note: Note) => void): void => {
        const note = findNote(key);
        if (!note) return;
        fn(note);
        scheduleSave();
        host.onChange();
    };

    /** Typed text: the note updates and its layout save debounces. */
    const setText = (note: Note, text: string): void => {
        note.text = text;
        scheduleSave();
    };

    const widgetTemplate = (n: number): HTMLElement => {
        const root = document.createElement('div');
        root.className = 'meta-widget zt-sticky';
        root.dataset['ztNote'] = String(n);
        root.innerHTML =
            `<div class="meta-head" data-meta-drag>` +
            `<span class="pane-title">note ${n}</span>` +
            `<span class="pane-spacer"></span>` +
            actButton('copy', '⧉', 'Copy note text') +
            actButton('pin', '⇱', 'Drop the note into the space') +
            actButton('close', '×', 'Delete note') +
            `</div><div class="meta-body" data-meta-body contenteditable="true" tabindex="0"></div>` +
            `<div class="meta-resize" data-meta-resize aria-hidden="true"></div>`;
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
        const handle = mountMetaWidget(root, {
            key: `note-${note.n}`,
            stage: host.stage,
            minWidth: NOTE_MIN_WIDTH,
            minHeight: NOTE_MIN_HEIGHT,
            defaultWidth: note.width,
            defaultHeight: note.height,
            ...(initial ? { initial: { ...initial, font: 13 } } : {}),
        });
        body.addEventListener('input', () => setText(note, body.textContent ?? ''));
        root.addEventListener('click', (event) => {
            const act = actOf(event);
            if (act === 'copy') announceCopy(host.status, note.text, `copied note ${note.n}`);
            if (act === 'pin') togglePin(noteId(note.n));
            if (act === 'close') remove(noteId(note.n));
        });
        widgets.set(note.n, { root, handle, dispose: () => root.remove() });
    };

    const togglePin = (key: string): void => {
        const note = findNote(key);
        if (!note) return;
        if (!note.pinned) {
            // World → screen: keep the note where the eye left it.
            const screen = projectWorldRect(host.projectWorld, {
                x: note.x,
                y: note.y,
                width: note.width,
                height: note.height,
            });
            note.pinned = true;
            disposeWidget(note.n);
            mountWidget(
                note,
                screen
                    ? {
                          left: Math.round(screen.left),
                          top: Math.round(screen.top),
                          width: Math.round(screen.width),
                          height: Math.round(screen.height),
                      }
                    : undefined,
            );
        } else {
            // Screen → world: the widget's centre becomes the node's centre.
            // The rect is the pinned widget's live screen rect (its mounter measures it).
            const rect = widgets.get(note.n)?.handle.rect();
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
            disposeWidget(note.n);
        }
        changed();
    };

    const remove = (key: string): void => {
        const note = findNote(key);
        if (!note) return;
        disposeWidget(note.n);
        notes.splice(notes.indexOf(note), 1);
        changed();
    };

    /** Put the caret in a fresh world note: `+note` should be ready to type into. */
    const focusBody = (n: number): void => {
        requestAnimationFrame(() => {
            host.stage
                .querySelector<HTMLElement>(
                    `[data-node-id="${noteId(n)}"] [contenteditable="true"]`,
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

    /** One stored note, sanitized; `pinned` overrides for the legacy HUD shape. */
    const saneNote = (value: unknown, pinned = false): Note | undefined => {
        if (!isRecord(value)) return undefined;
        const n = finiteNumber(value['n']);
        if (n === undefined) return undefined;
        const sizeOf = (field: string, fallback: number, min: number): number =>
            Math.max(min, finiteNumber(value[field]) ?? fallback);
        return {
            n,
            text: typeof value['text'] === 'string' ? value['text'] : '',
            pinned: pinned || value['pinned'] === true,
            x: finiteNumber(value['x']) ?? 0,
            y: finiteNumber(value['y']) ?? 0,
            width: sizeOf('width', DEFAULT_WIDTH, NOTE_MIN_WIDTH),
            height: sizeOf('height', DEFAULT_HEIGHT, NOTE_MIN_HEIGHT),
        };
    };

    const restore = (): void => {
        const saved = storedJson(STORAGE_KEY);
        // v1 notes were fixed HUD widgets: sanitize them pinned to the defaults.
        const legacy = Array.isArray(saved) ? undefined : storedJson(LEGACY_KEY);
        const source = Array.isArray(saved) ? saved : Array.isArray(legacy) ? legacy : [];
        const seen = new Set<number>();
        const adopt = (note: Note): void => {
            if (seen.has(note.n)) return;
            seen.add(note.n);
            notes.push(note);
            counter = Math.max(counter, note.n);
            if (note.pinned) mountWidget(note);
        };
        for (const entry of source) {
            const note = saneNote(entry, legacy !== undefined);
            if (note) adopt(note);
        }
        if (Array.isArray(saved)) return;
        if (source.length) {
            save();
            return;
        }
        counter = 1;
        adopt({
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
        });
        save();
    };

    restore();

    // World notes are editable graph nodes, not widgets: their text arrives
    // through the stage, so capture it where it is typed and save on idle.
    host.stage.addEventListener('input', (event) => {
        const id = nodeIdOf(event);
        if (!id?.startsWith(NOTE_PREFIX)) return;
        const note = findNote(id);
        if (note) setText(note, targetOf(event)?.textContent ?? '');
    });

    // A note is all text: pressing anywhere inside it puts the caret where it
    // was pressed, not only on the line the editable's box happens to cover.
    host.stage.addEventListener('pointerdown', (event) => {
        const target = targetOf(event);
        const holder = holderOf(event);
        const body = holder?.querySelector<HTMLElement>('.node-content');
        if (!body?.isContentEditable || target === body) return;
        body.focus();
    });

    return {
        nodes: () =>
            worldNotes().map((note) => ({
                id: noteId(note.n),
                kind: 'note',
                label: `note ${note.n}`,
                position: [note.x + note.width / 2, note.y + note.height / 2, 0] as [
                    number,
                    number,
                    number,
                ],
                size: [note.width, note.height, 1] as [number, number, number],
                shape: 'card' as const,
                affordances: ['select'] as const,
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
                        background: SURFACE.note,
                        border: `1px solid ${SURFACE.line}`,
                        borderRadius: '0',
                        boxShadow: 'none',
                        color: SURFACE.text,
                    },
                    minWidth: NOTE_MIN_WIDTH,
                    minHeight: NOTE_MIN_HEIGHT,
                },
            })),
        keys: () => worldNotes().map((note) => noteId(note.n)),
        rectOf: (key) => {
            const note = findNote(key);
            return note && !note.pinned
                ? { x: note.x, y: note.y, width: note.width, height: note.height }
                : undefined;
        },
        contains: (point) => worldNotes().some((note) => insideRect(point.x, point.y, note)),
        textOf: (key) => findNote(key)?.text,
        move: (key, dx, dy) =>
            mutate(key, (note) => {
                note.x += dx;
                note.y += dy;
            }),
        resize: (key, width, height) =>
            mutate(key, (note) => {
                note.width = Math.max(NOTE_MIN_WIDTH, width);
                note.height = Math.max(NOTE_MIN_HEIGHT, height);
            }),
        add,
        remove,
        togglePin,
    };
};
