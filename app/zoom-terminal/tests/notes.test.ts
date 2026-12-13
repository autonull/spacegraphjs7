import { beforeEach, describe, expect, test, vi } from 'vitest';
import { mountNotes, type NotesController, type NotesStore } from '../src/notes';
import type { Rect } from '../src/util';
import type { Note } from '../src/workspace';

type NotesHost = Parameters<typeof mountNotes>[0];

/** A note's document shape: placement, pin and anchor live in `data`. */
const note = (id: string, body = '', data: Partial<Note['data']> = {}): Note => ({
    id,
    body,
    data: { pinned: false, x: 0, y: 0, width: 200, height: 100, ...data },
});

/** Mount over one in-memory store: the test reads what the document got. */
const mount = (
    notes: Note[] = [],
    extra: Partial<NotesHost> = {},
): { controller: NotesController; saved: () => Note[]; sent: string[] } => {
    const stage = document.createElement('div');
    document.body.append(stage);
    let saved = notes;
    const sent: string[] = [];
    // The document answers copies: a live note never aliases the store.
    const store: NotesStore = {
        load: () => saved.map((value) => structuredClone(value)),
        save: (value) => {
            saved = value.map((entry) => structuredClone(entry));
        },
    };
    const controller = mountNotes({
        stage,
        store,
        projectWorld: () => ({ x: 0, y: 0 }),
        worldAt: () => ({ x: 0, y: 0 }),
        pxPerUnit: () => ({ sx: 1, sy: 1 }),
        defAt: () => undefined,
        rectOf: () => undefined,
        send: (key, text) => sent.push(`${key}:${text}`),
        onChange: () => undefined,
        status: () => undefined,
        onLayout: () => undefined,
        ...extra,
    });
    return { controller, saved: () => saved, sent };
};

describe('notes', () => {
    beforeEach(() => {
        localStorage.clear();
        document.body.replaceChildren();
    });

    test('world notes stack above every terminal rank', () => {
        const { controller } = mount([note('a', 'one'), note('b', 'two', { y: 200 })]);
        expect(controller.nodes(4).map((node) => node.position[2])).toEqual([4.5, 5.5]);
    });

    test('a drag saves on idle, and flush writes it before a switch', () => {
        const { controller, saved } = mount([note('a', 'one')]);
        vi.useFakeTimers();
        controller.move('note:a', 40, 30);
        expect(saved()[0]?.data.x).toBe(0);
        controller.flush();
        expect(saved()[0]?.data).toMatchObject({ x: 40, y: 30 });
        vi.useRealTimers();
    });

    test('a new note lands in the store and takes the next id', () => {
        const { controller, saved } = mount([note('a', 'four')]);
        controller.add({ x: 0, y: 0 });
        expect(saved().map((entry) => entry.id)).toEqual(['a', 'n1']);
        expect(controller.keys()).toEqual(['note:a', 'note:n1']);
    });

    test('an anchored note follows its window, sends a line and breaks free', () => {
        const rects = new Map<string, Rect>([
            ['shell', { x: 100, y: 200, width: 300, height: 160 }],
        ]);
        const { controller, saved, sent } = mount(
            [note('a', 'first\nship the retry loop', { x: 130, y: 230 })],
            {
                defAt: () => 'shell',
                rectOf: (key) => rects.get(key),
            },
        );
        controller.anchor('note:a');
        expect(saved()[0]?.target).toBe('shell');

        rects.set('shell', { x: 220, y: 260, width: 300, height: 160 });
        controller.nodes(0);
        expect(controller.rectOf('note:a')).toMatchObject({ x: 250, y: 290 });

        controller.send('note:a');
        expect(sent).toEqual(['shell:ship the retry loop\n']);

        // A drag breaks the anchor: the note keeps the spot it was dragged to.
        vi.useFakeTimers();
        controller.move('note:a', 5, 7);
        controller.flush();
        vi.useRealTimers();
        expect(saved()[0]?.target).toBeUndefined();
        expect(saved()[0]?.data).toMatchObject({ x: 255, y: 297 });
    });

    test('a window that goes away frees its note where it was last seen', () => {
        const rects = new Map<string, Rect>([
            ['shell', { x: 100, y: 200, width: 300, height: 160 }],
        ]);
        const { controller, saved } = mount([note('a', 'orphan', { x: 130, y: 230 })], {
            defAt: () => 'shell',
            rectOf: (key) => rects.get(key),
        });
        controller.anchor('note:a');
        rects.delete('shell');
        vi.useFakeTimers();
        controller.nodes(0);
        controller.flush();
        expect(saved()[0]?.target).toBeUndefined();
        expect(saved()[0]?.data).toMatchObject({ x: 130, y: 230 });
        vi.useRealTimers();
    });
});
