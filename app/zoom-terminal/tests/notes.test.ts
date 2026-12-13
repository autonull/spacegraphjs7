import { beforeEach, describe, expect, test, vi } from 'vitest';
import { mountNotes, type NotesController, type NotesStore } from '../src/notes';
import type { Note } from '../src/workspace';

const host = (stage: HTMLElement, store: NotesStore) => ({
    stage,
    store,
    projectWorld: () => ({ x: 0, y: 0 }),
    worldAt: () => ({ x: 0, y: 0 }),
    pxPerUnit: () => ({ sx: 1, sy: 1 }),
    onChange: () => undefined,
    status: () => undefined,
});

/** Mount over one in-memory store: the test reads what the document got. */
const mount = (notes: Note[] = []): { controller: NotesController; saved: () => Note[] } => {
    const stage = document.createElement('div');
    document.body.append(stage);
    let saved = notes;
    // The document answers copies: a live note never aliases the store.
    const store: NotesStore = {
        load: () => saved.map((note) => ({ ...note })),
        save: (value) => {
            saved = value.map((note) => ({ ...note }));
        },
    };
    return { controller: mountNotes(host(stage, store)), saved: () => saved };
};

describe('notes', () => {
    beforeEach(() => {
        localStorage.clear();
        document.body.replaceChildren();
    });

    test('world notes stack above every terminal rank', () => {
        const { controller } = mount([
            { n: 1, text: 'one', pinned: false, x: 0, y: 0, width: 200, height: 100 },
            { n: 2, text: 'two', pinned: false, x: 0, y: 200, width: 200, height: 100 },
        ]);
        expect(controller.nodes(4).map((node) => node.position[2])).toEqual([4.5, 5.5]);
    });

    test('a drag saves on idle, and flush writes it before a switch', () => {
        const { controller, saved } = mount([
            { n: 1, text: 'one', pinned: false, x: 0, y: 0, width: 200, height: 100 },
        ]);
        vi.useFakeTimers();
        controller.move('note:1', 40, 30);
        expect(saved()[0]?.x).toBe(0);
        controller.flush();
        expect(saved()[0]).toMatchObject({ x: 40, y: 30 });
        vi.useRealTimers();
    });

    test('a new note lands in the store and takes the next id', () => {
        const { controller, saved } = mount([
            { n: 4, text: 'four', pinned: false, x: 0, y: 0, width: 200, height: 100 },
        ]);
        controller.add({ x: 0, y: 0 });
        expect(saved().map((note) => note.n)).toEqual([4, 5]);
        expect(controller.keys()).toEqual(['note:4', 'note:5']);
    });
});
