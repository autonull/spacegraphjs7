// @vitest-environment jsdom
import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { setupHotkeys } from '../src/core/SpaceGraphAppInteraction';
import { setupSearchHUD } from '../src/core/SpaceGraphAppHUD';
import type { SpaceGraphApp } from '../src/core/SpaceGraphApp';

const disposers: Array<() => void> = [];
afterEach(() => {
    for (const dispose of disposers.splice(0)) dispose();
    document.getElementById('sg-app-search-input')?.remove();
});

function hotkeyHost() {
    const fits: number[] = [];
    const fitIds: Array<readonly string[] | undefined> = [];
    const zoomAts: Array<[number, { x: number; y: number }]> = [];
    let zoom = 0.5;
    let selected: Array<{ id: string; position?: THREE.Vector3 }> = [];
    const camera = new THREE.PerspectiveCamera(75, 4 / 3, 0.1, 10000);
    camera.position.set(0, 0, 500);
    camera.updateMatrixWorld(true);
    const removed: string[] = [];
    const hotkeys: Record<string, () => void> = {};
    const app = {
        sg: {
            camera,
            fitView: (padding: number, _duration?: unknown, ids?: readonly string[]) => {
                fits.push(padding);
                fitIds.push(ids);
            },
            get zoom() {
                return zoom;
            },
            setZoom: (next: number) => (zoom = next),
            // The stepped zoom the hotkeys now call: one normalized step either way on the fake.
            zoomBy: (factor: number) =>
                (zoom = Math.min(1, Math.max(0, zoom + (factor > 1 ? 0.1 : -0.1)))),
            zoomByAt: (factor: number, ndc: { x: number; y: number }) => {
                zoomAts.push([factor, ndc]);
            },
        },
        options: { hotkeys },
        hud: { hideContextMenu: () => undefined },
        getSelectedNodes: () => selected,
        currentSelected: new Set([{ id: 'n1' }]),
        currentSelectedEdges: new Set([{ id: 'e1' }]),
        removeNode: (id: string) => removed.push(id),
        removeEdge: (id: string) => removed.push(id),
        hideModal: () => undefined,
        clearSelection: () => undefined,
        setMode: () => undefined,
    } as unknown as SpaceGraphApp;
    disposers.push(setupHotkeys(app));
    const press = (key: string, init?: KeyboardEventInit) =>
        document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...init }));
    return {
        app,
        fits,
        fitIds,
        zoomAts,
        removed,
        hotkeys,
        press,
        zoom: () => zoom,
        selectNodes: (nodes: Array<{ id: string; position?: THREE.Vector3 }>) => {
            selected = nodes;
        },
    };
}

function searchHost() {
    const nodes = new Map([
        ['n1', { id: 'n1', data: { label: 'Alpha' } }],
        ['n2', { id: 'n2', data: { label: 'Beta' } }],
        ['n3', { id: 'n3', label: 'Gamma' }],
    ]);
    const selected: string[][] = [];
    let container: HTMLElement | undefined;
    const app = {
        sg: {
            graph: { nodes },
            select: (ids: string[]) => selected.push(ids),
            clearSelection: () => selected.push([]),
        },
        hud: {
            removeElement: () => undefined,
            addElement: (options: { element: HTMLElement }) => (container = options.element),
        },
    } as unknown as SpaceGraphApp;
    setupSearchHUD(app);
    const input = container!.querySelector<HTMLInputElement>('#sg-app-search-input')!;
    const status = container!.querySelector<HTMLElement>('#sg-app-search-status')!;
    return { input, selected, status };
}

describe('SpaceGraphApp keyboard ergonomics', () => {
    it('fits, zooms and focuses search without a mouse', () => {
        const { fits, press, zoom } = hotkeyHost();
        const search = document.createElement('input');
        search.id = 'sg-app-search-input';
        document.body.append(search);

        press('f');
        expect(fits).toEqual([200]);
        press('+');
        expect(zoom()).toBeCloseTo(0.6);
        press('-');
        expect(zoom()).toBeCloseTo(0.5);
        press('0');
        expect(fits).toEqual([200, 200]);
        press('/');
        expect(document.activeElement).toBe(search);
    });

    it('zooms about the selection and fits it with Shift+F', () => {
        const { press, zoom, zoomAts, fitIds, selectNodes } = hotkeyHost();

        // No selection: the step is about the centre, as before.
        press('+');
        expect(zoom()).toBeCloseTo(0.6);
        expect(zoomAts).toEqual([]);

        selectNodes([{ id: 'n1', position: new THREE.Vector3(0, 0, 0) }]);
        press('+');
        expect(zoomAts).toHaveLength(1);
        expect(zoomAts[0]![0]).toBeCloseTo(1.25);
        expect(zoomAts[0]![1].x).toBeCloseTo(0);
        expect(zoomAts[0]![1].y).toBeCloseTo(0);

        press('F');
        expect(fitIds.at(-1)).toEqual(['n1']);

        selectNodes([]);
        press('F');
        expect(fitIds.at(-1)).toBeUndefined();
    });

    it('lets the host override built-in keys and leaves deletion to the interaction plugin', () => {
        const { fits, hotkeys, press, removed } = hotkeyHost();
        let called = 0;
        hotkeys['f'] = () => called++;

        press('f');
        expect(called).toBe(1);
        expect(fits).toEqual([]);
        press('Delete');
        press('Backspace');
        expect(removed).toEqual([]);
    });

    it('ignores shortcuts with modifiers and inside editable fields', () => {
        const { fits, press } = hotkeyHost();
        press('f', { ctrlKey: true });
        const input = document.createElement('input');
        document.body.append(input);
        input.focus();
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true }));
        expect(fits).toEqual([]);
    });
});

describe('SpaceGraphApp search feedback', () => {
    it('announces match counts and clears on Escape', () => {
        const { input, selected, status } = searchHost();
        expect(input.type).toBe('search');

        input.value = 'alph';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        expect(selected.at(-1)).toEqual(['n1']);
        expect(status.textContent).toBe('1 match');

        input.value = 'a';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        expect(status.textContent).toBe('3 matches');

        input.value = 'gamma';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        expect(selected.at(-1)).toEqual(['n3']);
        expect(status.textContent).toBe('1 match');

        input.value = '';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        expect(status.textContent).toBe('');

        input.value = 'beta';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(input.value).toBe('');
        expect(selected.at(-1)).toEqual([]);
        expect(status.textContent).toBe('');
    });
});
