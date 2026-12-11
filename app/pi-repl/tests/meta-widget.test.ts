// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { mountMetaWidget, type MetaWidgetState } from '@spacegraphjs/renderer';

const mount = (): { stage: HTMLElement; root: HTMLElement } => {
    document.body.innerHTML =
        '<div id="stage"><div id="widget"><button data-meta-font-up></button></div></div>';
    return {
        stage: document.getElementById('stage')!,
        root: document.getElementById('widget')!,
    };
};

beforeEach(() => localStorage.clear());

describe('mountMetaWidget', () => {
    it('uses caller-owned state and persists through onChange, not storage', () => {
        const { stage, root } = mount();
        const state: MetaWidgetState = { left: 5, top: 7, width: 300, height: 140, font: 13 };
        const changes: MetaWidgetState[] = [];
        const handle = mountMetaWidget(root, {
            key: 'injected',
            stage,
            state,
            onChange: (value) => changes.push({ ...value }),
        });
        expect(handle.state).toBe(state);
        expect(root.style.width).toBe('300px');
        expect(root.style.left).toBe('5px');
        handle.setFont(16);
        expect(state.font).toBe(16);
        expect(changes.at(-1)?.font).toBe(16);
        expect(localStorage.length).toBe(0);
    });

    it('reports its rect in stage space', () => {
        const { stage, root } = mount();
        stage.getBoundingClientRect = () => new DOMRect(100, 50, 800, 600);
        root.getBoundingClientRect = () => new DOMRect(130, 80, 300, 140);
        const handle = mountMetaWidget(root, {
            key: 'rect',
            stage,
            defaultWidth: 300,
            defaultHeight: 140,
        });
        expect(handle.rect()).toEqual({ left: 30, top: 30, width: 300, height: 140 });
    });

    it('keeps its own localStorage behavior when no state is injected', () => {
        const { stage, root } = mount();
        const handle = mountMetaWidget(root, {
            key: 'standalone',
            stage,
            defaultWidth: 320,
            defaultHeight: 150,
        });
        handle.setFont(15);
        const stored: unknown = JSON.parse(localStorage.getItem('pi-repl:metawidget:standalone')!);
        expect(stored).toMatchObject({ font: 15, width: 320, height: 150 });
    });
});
