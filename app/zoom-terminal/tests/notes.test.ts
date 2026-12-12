import { beforeEach, describe, expect, test } from 'vitest';
import { mountNotes, type NotesController } from '../src/notes';

const host = (stage: HTMLElement) => ({
    stage,
    projectWorld: () => ({ x: 0, y: 0 }),
    worldAt: () => ({ x: 0, y: 0 }),
    pxPerUnit: () => ({ sx: 1, sy: 1 }),
    onChange: () => undefined,
    status: () => undefined,
});

const mount = (): NotesController => {
    const stage = document.createElement('div');
    document.body.append(stage);
    return mountNotes(host(stage));
};

describe('notes', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    test('world notes stack above every terminal rank', () => {
        localStorage.setItem(
            'zoom-terminal:notes-v2',
            JSON.stringify([
                { n: 1, text: 'one', pinned: false, x: 0, y: 0, width: 200, height: 100 },
                { n: 2, text: 'two', pinned: false, x: 0, y: 200, width: 200, height: 100 },
            ]),
        );
        const notes = mount();
        expect(notes.nodes(4).map((node) => node.position[2])).toEqual([4.5, 5.5]);
    });
});
