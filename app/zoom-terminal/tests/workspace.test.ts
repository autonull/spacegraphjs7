import { beforeEach, describe, expect, test, vi } from 'vitest';
import { createWorkspace, type SavedTerm } from '../src/workspace';

const term: SavedTerm = {
    key: 'shell',
    title: 'shell',
    columns: 60,
    rows: 15,
    scale: 1,
    offset: [0, 0],
};

const UUID = '3f2c9a1e-8b7d-4c6a-9f00-1a2b3c4d5e6f';

describe('workspace document', () => {
    beforeEach(() => {
        localStorage.clear();
        sessionStorage.clear();
        history.replaceState(null, '', '/');
    });

    test('the first run seeds the Welcome wall', () => {
        const wall = createWorkspace();
        expect(wall.doc()).toMatchObject({ name: 'Welcome', theme: 'minimal' });
        expect(wall.terms()).toBeUndefined();
        expect(wall.index()).toEqual({ current: 'welcome', slugs: ['welcome'] });
    });

    test("another build's keys are ignored: there is no migration", () => {
        localStorage.setItem('zoom-terminal:layout-v2', JSON.stringify([term]));
        localStorage.setItem(
            'zoom-terminal:notes-v2',
            JSON.stringify([
                { n: 3, text: 'kept', pinned: false, x: 5, y: 6, width: 200, height: 100 },
            ]),
        );
        localStorage.setItem('zoom-terminal:theme-v1', 'friendly');
        const wall = createWorkspace();
        expect(wall.doc()).toMatchObject({ name: 'Welcome', theme: 'minimal' });
        expect(wall.terms()).toBeUndefined();
        expect(wall.notes()).toEqual([
            expect.objectContaining({
                id: 'welcome',
                data: expect.objectContaining({ pinned: true }),
            }),
        ]);
    });

    test('a window pins its wall and a reload keeps it', () => {
        const wall = createWorkspace();
        wall.saveAs('Two');
        // Another window pinned Welcome: a reload boots it there and leaves
        // the index's last used wall on Two.
        sessionStorage.setItem('zoom-terminal:wall', 'welcome');
        const reloaded = createWorkspace();
        expect(reloaded.slug).toBe('welcome');
        expect(reloaded.index()).toEqual({ current: 'two', slugs: ['welcome', 'two'] });
    });

    test('a switch pins its target for the reload and a stale pin falls back', () => {
        const wall = createWorkspace();
        wall.saveAs('Two');
        const switched = createWorkspace();
        expect(switched.slug).toBe('two');
        expect(switched.switchTo('Welcome')).toBe(true);
        expect(sessionStorage.getItem('zoom-terminal:wall')).toBe('welcome');
        expect(createWorkspace().slug).toBe('welcome');

        sessionStorage.setItem('zoom-terminal:wall', 'gone');
        expect(createWorkspace().slug).toBe('welcome');
    });

    test('a URL selection overrides the pinned wall', () => {
        createWorkspace().saveAs('Two');
        sessionStorage.setItem('zoom-terminal:wall', 'welcome');
        history.replaceState(null, '', '/?workspace=Two');
        const wall = createWorkspace();
        expect(wall.slug).toBe('two');
        expect(location.search).toBe('');
        expect(sessionStorage.getItem('zoom-terminal:wall')).toBe('two');
    });

    test('a first run seeds one welcome note and writes it once', () => {
        const wall = createWorkspace();
        const notes = wall.notes();
        expect(notes).toHaveLength(1);
        expect(notes[0]?.data.pinned).toBe(true);
        // A second read answers the saved note, not another seed.
        expect(createWorkspace().notes()).toEqual(notes);
    });

    test('save-as copies the wall under a free slug and drops the sessions', () => {
        const wall = createWorkspace();
        wall.setTerms([term]);
        wall.rememberSession('shell', UUID);
        expect(wall.saveAs('Build wall')).toBe('build-wall');
        const copy = createWorkspace();
        expect(copy.index()).toEqual({ current: 'build-wall', slugs: ['welcome', 'build-wall'] });
        expect(copy.doc().name).toBe('Build wall');
        expect(copy.terms()).toEqual([term]);
        expect(copy.doc().sessions).toEqual({});

        // The same name again takes the next free slug.
        const again = createWorkspace();
        expect(again.saveAs('Build wall')).toBe('build-wall-2');
    });

    test('switch selects a wall by name or slug and refuses an unknown one', () => {
        createWorkspace().saveAs('Two');
        const wall = createWorkspace();
        expect(wall.switchTo('nope')).toBe(false);
        expect(wall.switchTo('Two')).toBe(true);
        expect(createWorkspace().index().current).toBe('two');
    });

    test('the URL picks a workspace, and an unknown one keeps the current', () => {
        createWorkspace().saveAs('Two');
        history.replaceState(null, '', '/?workspace=Two');
        const wall = createWorkspace();
        expect(wall.index().current).toBe('two');
        expect(wall.doc().name).toBe('Two');
        // The selection persists, so the address drops the param.
        expect(location.search).toBe('');

        history.replaceState(null, '', '/?workspace=missing');
        const fallback = createWorkspace();
        expect(fallback.index().current).toBe('two');
        expect(fallback.notice()).toBe('no workspace missing — two');
        expect(fallback.notice()).toBeUndefined();
    });

    test('an export carries no session id and an import adopts a new wall', () => {
        const wall = createWorkspace();
        wall.setTerms([term]);
        wall.rememberSession('shell', UUID);
        const text = wall.exportJson();
        expect(text).not.toContain(UUID);
        expect(JSON.parse(text)).toMatchObject({ name: 'Welcome', sessions: {} });
        expect(JSON.parse(text)).not.toHaveProperty('v');

        expect(wall.importJson('not json')).toBe(false);
        expect(wall.importJson(JSON.stringify({ theme: 'friendly' }))).toBe(false);
        expect(wall.importJson(text)).toBe(true);
        const imported = createWorkspace();
        expect(imported.index().current).toBe('welcome-2');
        expect(imported.terms()).toEqual([term]);
        expect(imported.doc().sessions).toEqual({});
    });

    test('a camera write debounces, then reads back on the next boot', () => {
        vi.useFakeTimers();
        const wall = createWorkspace();
        wall.rememberCamera({ zoom: 1.5, center: [10, 20, 0] });
        expect(wall.camera()).toBeUndefined();
        vi.runAllTimers();
        expect(wall.camera()).toEqual({ zoom: 1.5, center: [10, 20, 0] });
        expect(createWorkspace().camera()).toEqual({ zoom: 1.5, center: [10, 20, 0] });
        vi.useRealTimers();
    });

    test('reset replaces Welcome with the seed wall and selects it', () => {
        const wall = createWorkspace();
        wall.saveAs('Two');
        wall.reset();
        const reset = createWorkspace();
        expect(reset.index().current).toBe('welcome');
        expect(reset.terms()).toBeUndefined();
        expect(reset.doc().theme).toBe('minimal');
        expect(reset.index().slugs).toContain('two');
    });
});
