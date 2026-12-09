// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fresh = async () => {
    vi.resetModules();
    return import('../src/settings');
};

beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
});

describe('settings', () => {
    it('reads the v2 layout and notes unchanged', async () => {
        const layout = [
            { key: 'shell', title: 'shell', columns: 64, rows: 18, scale: 1, offset: [0, 0] },
        ];
        const notes = [
            { n: 1, text: 'hello', pinned: false, x: 10, y: 20, width: 300, height: 160 },
        ];
        localStorage.setItem('zoom-terminal:layout-v2', JSON.stringify(layout));
        localStorage.setItem('zoom-terminal:notes-v2', JSON.stringify(notes));
        const { settings } = await fresh();
        expect(settings.load().layout).toEqual(layout);
        expect(settings.load().notes).toEqual(notes);
        // The migration writes the new key and leaves the old ones readable.
        expect(JSON.parse(localStorage.getItem('zoom-terminal:settings-v3')!)).toMatchObject({
            version: 3,
            layout,
            notes,
        });
        expect(localStorage.getItem('zoom-terminal:layout-v2')).not.toBeNull();
        expect(localStorage.getItem('zoom-terminal:notes-v2')).not.toBeNull();
    });

    it('migrates v1 notes as pinned with default geometry', async () => {
        localStorage.setItem('zoom-terminal:notes-v1', JSON.stringify([{ n: 2, text: 'legacy' }]));
        const { settings } = await fresh();
        expect(settings.load().notes).toEqual([
            { n: 2, text: 'legacy', pinned: true, x: 0, y: 0, width: 300, height: 160 },
        ]);
    });

    it('keeps an explicitly empty notes list distinct from no notes', async () => {
        localStorage.setItem('zoom-terminal:notes-v2', '[]');
        expect((await fresh()).settings.load().notes).toEqual([]);
        localStorage.clear();
        expect((await fresh()).settings.load().notes).toBeUndefined();
    });

    it('merges saves into one versioned key', async () => {
        const { settings } = await fresh();
        settings.save({ layout: [] });
        settings.save({ notes: [] });
        const stored: unknown = JSON.parse(localStorage.getItem('zoom-terminal:settings-v3')!);
        expect(stored).toEqual({ version: 3, layout: [], notes: [] });
    });

    it('resolves the wall presets with minimal as the default', async () => {
        const { wallOf } = await fresh();
        expect(wallOf(undefined)).toEqual({
            pip: true,
            edge: false,
            flash: true,
            summary: true,
            minimap: false,
            floor: false,
            guides: false,
        });
        expect(wallOf('full')).toEqual({
            pip: true,
            edge: true,
            flash: true,
            summary: true,
            minimap: true,
            floor: true,
            guides: true,
        });
        expect(wallOf('off').pip).toBe(false);
        // A partial list keeps the minimal defaults it does not mention.
        expect(wallOf({ edge: true, pip: false })).toMatchObject({
            edge: true,
            pip: false,
            summary: true,
            minimap: false,
        });
    });
});
