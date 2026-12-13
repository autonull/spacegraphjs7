import {
    mountMetaWidget,
    projectWorldRect,
    storeJson,
    storedJson,
    type MetaWidgetHandle,
    type RenderModel,
    type RenderNode,
} from '@spacegraphjs/renderer';
import { NOTE_PREFIX, noteId } from './node-ids';
import {
    actButton,
    actOf,
    announceCopy,
    holderOf,
    insideRect,
    nodeIdOf,
    NOTE_HEIGHT,
    NOTE_WIDTH,
    NOTE_MIN_HEIGHT,
    NOTE_MIN_WIDTH,
    targetOf,
    type Rect,
} from './util';
import { SURFACE } from './theme';
import type { Note } from './workspace';

/**
 * Notes: free text in the space, one concept with two homes.
 *
 * A note is an annotation — `id`, an optional `target` window and a
 * plain-text `body` — dropped in a world card. An unpinned note is a graph
 * node, so it pans and zooms with the camera, counts in `fit`, and is moved
 * by its frame head like a terminal window. An anchored note follows its
 * window; dragging it breaks the anchor, and a window that goes away leaves
 * the note where it was last seen. A pinned note is a fixed HUD widget over
 * the stage: always readable, never in the way of the world. `togglePin`
 * moves a note between the two, keeping its text.
 */

/** Notes as the workspace document stores them: the whole layer per save. */
export type NotesStore = {
    load(): readonly Note[];
    save(notes: readonly Note[]): void;
};

type NotesHost = {
    readonly stage: HTMLElement;
    readonly store: NotesStore;
    /** World point → the stage's own screen space (the canvas origin). */
    readonly projectWorld: (
        point: readonly [number, number, number],
    ) => { x: number; y: number } | undefined;
    /** Stage screen point → world point. */
    readonly worldAt: (clientX: number, clientY: number) => { x: number; y: number } | undefined;
    /** Screen pixels per world unit. */
    readonly pxPerUnit: () => { readonly sx: number; readonly sy: number } | undefined;
    /** The window under a world point (an anchor target). */
    defAt(point: { readonly x: number; readonly y: number }): string | undefined;
    /** A window's world rect, to keep anchored notes in step. */
    rectOf(key: string): Rect | undefined;
    /** Send a line to a window's session. */
    send(key: string, text: string): void;
    /** Notes changed: re-project them into the space. */
    onChange: () => void;
    status(text: string): void;
    /** A layout change (add, remove, pin, anchor) is ready to persist. */
    onLayout(): void;
};

export type NotesController = {
    /** Unpinned notes as graph nodes, stacked above `baseRank` terminal ranks. */
    nodes(baseRank: number): RenderModel['nodes'];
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
    /** Create a note centred on `at` (world), staggered clear of the rest. */
    add(at: { x: number; y: number }): void;
    remove(key: string): void;
    togglePin(key: string): void;
    /** The window a note is anchored to, when any. */
    targetOf(key: string): string | undefined;
    /** Anchor or release a note: the window under its centre, or nothing. */
    anchor(key: string): void;
    /** Send the note's last line (or selection) to its anchored window. */
    send(key: string): void;
    /** Notes are editable unless this global mode is on. */
    readOnly(): boolean;
    setReadOnly(value: boolean): void;
    /** Write a pending debounced save now (a workspace switch or an export). */
    flush(): void;
    /** The note layer for a layout snapshot (text and placement). */
    snapshot(): readonly Note[];
    /** Restore a snapshot's placement and existence; live text stays. */
    restore(saved: readonly Note[]): void;
};

/** Global read-only mode: off by default, so every note starts editable. */
const READ_ONLY_KEY = 'zoom-terminal:notes-readonly';
const STAGGER = 26;
/** A note's own copy: a snapshot must not alias the live data. */
const cloneNote = (note: Note): Note => ({
    id: note.id,
    ...(note.target === undefined ? {} : { target: note.target }),
    body: note.body,
    data: {
        ...note.data,
        ...(note.data.anchor
            ? { anchor: [note.data.anchor[0], note.data.anchor[1]] as [number, number] }
            : {}),
    },
});
export const mountNotes = (host: NotesHost): NotesController => {
    const notes: Note[] = [];
    const widgets = new Map<string, { handle: MetaWidgetHandle; dispose: () => void }>();
    let counter = 0;
    let readOnly = storedJson(READ_ONLY_KEY) === true;

    const save = (): void => {
        saveTimer = undefined;
        host.store.save(notes);
    };

    const changed = (): void => {
        save();
        host.onLayout();
        host.onChange();
    };

    /** Debounced save for high-frequency changes (typing, drags, resizes). */
    let saveTimer: ReturnType<typeof setTimeout> | undefined;
    const scheduleSave = (): void => {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(save, 300);
    };

    const flush = (): void => {
        if (saveTimer === undefined) return;
        clearTimeout(saveTimer);
        save();
    };

    const findNote = (key: string): Note | undefined =>
        notes.find((note) => noteId(note.id) === key);

    /** A free note id: the counter skips ids the document already owns. */
    const nextId = (): string => {
        let id: string;
        do {
            counter += 1;
            id = `n${counter}`;
        } while (notes.some((note) => note.id === id));
        return id;
    };

    /** The notes that live in the world (pinned ones are HUD widgets). */
    const worldNotes = (): Note[] => notes.filter((note) => !note.data.pinned);

    const disposeWidget = (id: string): void => {
        widgets.get(id)?.dispose();
        widgets.delete(id);
    };

    /** Mutate one note, then persist (debounced) and re-project. */
    const mutate = (key: string, fn: (note: Note) => void): void => {
        const note = findNote(key);
        if (!note) return;
        fn(note);
        scheduleSave();
        host.onChange();
    };

    /**
     * Keep anchored notes on their window. A window that went away frees the
     * note where it was last seen, so an orphan never jumps.
     */
    const syncAnchors = (): void => {
        for (const note of notes) {
            if (!note.target || note.data.pinned) continue;
            const rect = host.rectOf(note.target);
            const offset = note.data.anchor;
            if (rect && offset) {
                note.data.x = rect.x + offset[0];
                note.data.y = rect.y + offset[1];
                continue;
            }
            delete note.target;
            delete note.data.anchor;
            scheduleSave();
        }
    };

    /** Set or clear the anchor; the offset is the note's box from the window's. */
    const anchorAt = (note: Note, target: string | undefined): void => {
        if (!target) {
            delete note.target;
            delete note.data.anchor;
            return;
        }
        const rect = host.rectOf(target);
        note.target = target;
        note.data.anchor = rect ? [note.data.x - rect.x, note.data.y - rect.y] : [0, 0];
    };

    /** Typed text: the note updates and its layout save debounces. */
    const setText = (note: Note, text: string): void => {
        if (readOnly) return;
        note.body = text;
        scheduleSave();
    };

    const mountWidget = (
        note: Note,
        initial?: { left: number; top: number; width: number; height: number },
    ): void => {
        const root = document.createElement('div');
        root.className = `meta-widget zt-sticky${readOnly ? ' is-readonly' : ''}`;
        root.dataset['ztNote'] = note.id;
        root.style.left = '16px';
        root.style.bottom = '16px';
        root.innerHTML =
            `<div class="meta-head" data-meta-drag>` +
            `<span class="pane-title">note ${note.id}</span>` +
            `<span class="pane-spacer"></span>` +
            actButton('copy', '⧉', 'Copy note text') +
            actButton('pin', '⇱', 'Drop the note into the space') +
            actButton('close', '×', 'Delete note') +
            `</div><div class="meta-body" data-meta-body contenteditable="${readOnly ? 'false' : 'true'}" aria-readonly="${readOnly}" tabindex="0"></div>` +
            `<div class="meta-resize" data-meta-resize aria-hidden="true"></div>`;
        const body = root.querySelector<HTMLElement>('.meta-body')!;
        body.textContent = note.body;
        host.stage.append(root);
        const handle = mountMetaWidget(root, {
            key: `note-${note.id}`,
            stage: host.stage,
            minWidth: NOTE_MIN_WIDTH,
            minHeight: NOTE_MIN_HEIGHT,
            defaultWidth: note.data.width,
            defaultHeight: note.data.height,
            ...(initial ? { initial: { ...initial, font: 13 } } : {}),
        });
        body.addEventListener('input', () => setText(note, body.textContent ?? ''));
        root.addEventListener('click', (event) => {
            const act = actOf(event);
            if (act === 'copy') announceCopy(host.status, note.body, `copied note ${note.id}`);
            if (act === 'pin') togglePin(noteId(note.id));
            if (act === 'close') remove(noteId(note.id));
        });
        widgets.set(note.id, { handle, dispose: () => root.remove() });
    };

    /** Pin a world note where the eye left it: world → screen, keeping its box. */
    const pin = (note: Note): void => {
        const screen = projectWorldRect(host.projectWorld, {
            x: note.data.x,
            y: note.data.y,
            width: note.data.width,
            height: note.data.height,
        });
        note.data.pinned = true;
        disposeWidget(note.id);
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
    };

    /**
     * Drop a pinned note back into the space: screen → world, the widget's
     * live centre (measured by its mounter) becomes the node's centre.
     */
    const unpin = (note: Note): void => {
        const rect = widgets.get(note.id)?.handle.rect();
        const scale = host.pxPerUnit();
        const centre = rect
            ? host.worldAt(rect.left + rect.width / 2, rect.top + rect.height / 2)
            : undefined;
        if (rect && centre && scale) {
            note.data.width = Math.max(NOTE_MIN_WIDTH, Math.abs(rect.width / scale.sx));
            note.data.height = Math.max(NOTE_MIN_HEIGHT, Math.abs(rect.height / scale.sy));
            note.data.x = centre.x - note.data.width / 2;
            note.data.y = centre.y - note.data.height / 2;
        }
        note.data.pinned = false;
        disposeWidget(note.id);
    };

    const togglePin = (key: string): void => {
        const note = findNote(key);
        if (!note) return;
        if (note.data.pinned) unpin(note);
        else pin(note);
        changed();
    };

    const remove = (key: string): void => {
        const note = findNote(key);
        if (!note) return;
        disposeWidget(note.id);
        notes.splice(notes.indexOf(note), 1);
        changed();
    };

    /** Anchor or release a note: the window under its centre, or nothing. */
    const anchor = (key: string): void => {
        const note = findNote(key);
        if (!note) return;
        if (note.target) {
            anchorAt(note, undefined);
            changed();
            host.status('note is free');
            return;
        }
        const target = host.defAt({
            x: note.data.x + note.data.width / 2,
            y: note.data.y + note.data.height / 2,
        });
        if (!target) {
            host.status('no window under the note');
            return;
        }
        anchorAt(note, target);
        changed();
        host.status(`note anchored to ${target}`);
    };

    /** The note's selection, else its last non-empty line. */
    const textToSend = (note: Note): string => {
        const body =
            host.stage.querySelector<HTMLElement>(
                `[data-node-id="${noteId(note.id)}"] .node-content`,
            ) ?? host.stage.querySelector<HTMLElement>(`[data-zt-note="${note.id}"] .meta-body`);
        const selection = window.getSelection();
        const picked =
            body && selection && selection.rangeCount > 0 && body.contains(selection.anchorNode)
                ? selection.toString().trim()
                : '';
        if (picked) return picked;
        return (
            note.body
                .split('\n')
                .map((line) => line.trimEnd())
                .filter((line) => line.trim())
                .at(-1) ?? ''
        );
    };

    /** Send the note's last line (or selection) to its anchored window. */
    const send = (key: string): void => {
        const note = findNote(key);
        if (!note) return;
        if (!note.target) {
            host.status('note is not anchored');
            return;
        }
        const text = textToSend(note);
        if (!text) {
            host.status('nothing to send');
            return;
        }
        host.send(note.target, text.endsWith('\n') ? text : `${text}\n`);
        host.status(`sent to ${note.target}`);
    };

    /** Put the caret in a fresh world note: `+note` should be ready to type into. */
    const focusBody = (id: string): void => {
        requestAnimationFrame(() => {
            host.stage
                .querySelector<HTMLElement>(
                    `[data-node-id="${noteId(id)}"] [contenteditable="true"]`,
                )
                ?.focus();
        });
    };

    const add = (at: { x: number; y: number }): void => {
        const shift = notes.length * STAGGER;
        const note: Note = {
            id: nextId(),
            body: '',
            data: {
                pinned: false,
                x: at.x - NOTE_WIDTH / 2 + shift,
                y: at.y - NOTE_HEIGHT / 2 - shift,
                width: NOTE_WIDTH,
                height: NOTE_HEIGHT,
            },
        };
        notes.push(note);
        changed();
        if (!readOnly) focusBody(note.id);
    };

    /** Switch the whole note layer between editable and read-only. */
    const setReadOnly = (value: boolean): void => {
        if (readOnly === value) return;
        readOnly = value;
        storeJson(READ_ONLY_KEY, value);
        // Pinned widgets carry their editable state in the DOM; remount them.
        for (const note of notes.filter((note) => note.data.pinned)) {
            disposeWidget(note.id);
            mountWidget(note);
        }
        changed();
    };

    /** Adopt one saved note: unique, pinned ones mounted. */
    const adopt = (note: Note, seen: Set<string>): void => {
        if (seen.has(note.id)) return;
        seen.add(note.id);
        notes.push(note);
        if (note.data.pinned) mountWidget(note);
    };

    /** The document's notes: a first run already carries the welcome note. */
    const restore = (): void => {
        const seen = new Set<string>();
        for (const note of host.store.load()) adopt(note, seen);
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
        if (readOnly) return;
        const target = targetOf(event);
        const holder = holderOf(event);
        const body = holder?.querySelector<HTMLElement>('.node-content');
        if (!body?.isContentEditable || target === body) return;
        body.focus();
    });

    /** A note's key from an event: a world node or a pinned widget. */
    const noteKeyAt = (event: Event): string | undefined => {
        const id = nodeIdOf(event);
        if (id?.startsWith(NOTE_PREFIX)) return id;
        const pinned = targetOf(event)?.closest<HTMLElement>('[data-zt-note]')?.dataset['ztNote'];
        return pinned ? noteId(pinned) : undefined;
    };

    // Ctrl+Enter in a note sends its last line (or selection) to its window.
    host.stage.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return;
        const key = noteKeyAt(event);
        if (!key) return;
        event.preventDefault();
        send(key);
    });

    /** Restore a snapshot: re-add removed notes, drop added ones, move the rest. */
    const restoreSnapshot = (saved: readonly Note[]): void => {
        const keep = new Set(saved.map((note) => note.id));
        for (const note of [...notes]) {
            if (keep.has(note.id)) continue;
            disposeWidget(note.id);
            notes.splice(notes.indexOf(note), 1);
        }
        for (const savedNote of saved) {
            const note = findNote(noteId(savedNote.id));
            if (!note) {
                const added = cloneNote(savedNote);
                notes.push(added);
                if (added.data.pinned) mountWidget(added);
                continue;
            }
            // Text stays current: only existence, box, pin and anchor move.
            if (savedNote.target === undefined) delete note.target;
            else note.target = savedNote.target;
            note.data = cloneNote(savedNote).data;
            if (!note.data.pinned) disposeWidget(note.id);
            else if (!widgets.has(note.id)) mountWidget(note);
        }
        scheduleSave();
        host.onChange();
    };
    return {
        nodes: (baseRank) => {
            syncAnchors();
            return worldNotes().map((note, index): RenderNode => ({
                id: noteId(note.id),
                kind: 'note',
                label: `note ${note.id}`,
                // Notes stack above every terminal (hit tests agree): each
                // owns the screen plane of the rank after the last window.
                position: [
                    note.data.x + note.data.width / 2,
                    note.data.y + note.data.height / 2,
                    baseRank + index + 0.5,
                ],
                size: [note.data.width, note.data.height, 1],
                shape: 'card',
                affordances: ['select'],
                data: {
                    editable: !readOnly,
                    content: note.body,
                    // The frame head moves a note, exactly as it moves a window.
                    draggable: false,
                    className: `zt-note${readOnly ? ' is-readonly' : ''}`,
                    // The card's own box is the note's surface: no status
                    // border, no card shadow, the text left to the stylesheet.
                    style: {
                        whiteSpace: 'pre-wrap',
                        background: SURFACE.note,
                        border: `1px solid ${SURFACE.line}`,
                        borderRadius: SURFACE.noteRadius,
                        boxShadow: SURFACE.noteShadow,
                        color: SURFACE.text,
                    },
                    minWidth: NOTE_MIN_WIDTH,
                    minHeight: NOTE_MIN_HEIGHT,
                },
            }));
        },
        keys: () => worldNotes().map((note) => noteId(note.id)),
        rectOf: (key) => {
            const note = findNote(key);
            return note && !note.data.pinned
                ? {
                      x: note.data.x,
                      y: note.data.y,
                      width: note.data.width,
                      height: note.data.height,
                  }
                : undefined;
        },
        contains: (point) =>
            notes.some(
                (note) =>
                    !note.data.pinned &&
                    insideRect(point.x, point.y, {
                        x: note.data.x,
                        y: note.data.y,
                        width: note.data.width,
                        height: note.data.height,
                    }),
            ),
        textOf: (key) => findNote(key)?.body,
        move: (key, dx, dy) =>
            mutate(key, (note) => {
                // Dragging breaks the anchor: the note keeps the new spot.
                delete note.target;
                delete note.data.anchor;
                note.data.x += dx;
                note.data.y += dy;
            }),
        resize: (key, width, height) =>
            mutate(key, (note) => {
                note.data.width = Math.max(NOTE_MIN_WIDTH, width);
                note.data.height = Math.max(NOTE_MIN_HEIGHT, height);
            }),
        add,
        remove,
        togglePin,
        targetOf: (key) => findNote(key)?.target,
        anchor,
        send,
        readOnly: () => readOnly,
        setReadOnly,
        flush,
        snapshot: () => notes.map(cloneNote),
        restore: restoreSnapshot,
    };
};
