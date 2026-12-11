// SpaceGraphJS - FocusManager traversal and activation
// Tab order honours data.tabIndex (negative excluded from traversal) and
// disabled nodes; a focused widget activates/adjusts through its pointer
// lifecycle methods.

import { describe, expect, it, vi } from 'vitest';
import { FocusManager } from '../src/plugins/interaction/FocusManager';

function fakeNode(id: string, data: Record<string, unknown> = {}, extra: object = {}) {
    return {
        id,
        focusable: true,
        focused: false,
        data,
        focus: vi.fn(function (this: any) {
            this.focused = true;
        }),
        blur: vi.fn(function (this: any) {
            this.focused = false;
        }),
        ...extra,
    } as any;
}

function createManager(nodes: any[]) {
    const sg = {
        graph: { nodes: new Map(nodes.map((n) => [n.id, n])) },
        events: { emit: vi.fn() },
    } as any;
    return { sg, manager: new FocusManager(sg) };
}

describe('FocusManager traversal', () => {
    it('orders by tabIndex, then graph order', () => {
        const c = fakeNode('c', { tabIndex: 2 });
        const a = fakeNode('a', { tabIndex: 1 });
        const b = fakeNode('b');
        const d = fakeNode('d', { tabIndex: 1 });
        const { manager } = createManager([c, a, b, d]);

        expect(manager.getFocusableNodes().map((n) => n.id)).toEqual(['b', 'a', 'd', 'c']);

        manager.focusNext();
        expect(manager.getFocusedNode()?.id).toBe('b');
        manager.focusNext();
        expect(manager.getFocusedNode()?.id).toBe('a');
        manager.focusPrevious();
        expect(manager.getFocusedNode()?.id).toBe('b');
    });

    it('excludes disabled and negative-tabIndex nodes from traversal but allows programmatic focus of the latter', () => {
        const off = fakeNode('off', { disabled: true });
        const neg = fakeNode('neg', { tabIndex: -1 });
        const on = fakeNode('on');
        const { manager } = createManager([off, neg, on]);

        expect(manager.getFocusableNodes().map((n) => n.id)).toEqual(['on']);

        manager.focus(off as never);
        expect(manager.getFocusedNode()).toBeNull();
        expect(off.focus).not.toHaveBeenCalled();

        manager.focus(neg as never);
        expect(manager.getFocusedNode()?.id).toBe('neg');
    });

    it('wraps around at both ends', () => {
        const a = fakeNode('a');
        const b = fakeNode('b');
        const { manager } = createManager([a, b]);

        manager.focusPrevious();
        expect(manager.getFocusedNode()?.id).toBe('b');
        manager.focusNext();
        expect(manager.getFocusedNode()?.id).toBe('a');
    });
});

describe('FocusManager activation', () => {
    it('presses and releases the focused widget through its pointer lifecycle', () => {
        const widget = fakeNode('w', {}, { onPointerDown: vi.fn(), onPointerUp: vi.fn() });
        const { manager } = createManager([widget]);

        expect(manager.activateFocused()).toBe(false);
        manager.focus(widget as never);
        expect(manager.activateFocused()).toBe(true);
        expect(widget.onPointerDown).toHaveBeenCalledTimes(1);
        expect(widget.onPointerUp).toHaveBeenCalledTimes(1);
    });

    it('adjusts a focused slider and declines when nothing handles it', () => {
        const slider = fakeNode('s', {}, { onKeyboardAdjust: vi.fn() });
        const plain = fakeNode('p');
        const { manager } = createManager([slider, plain]);

        manager.focus(plain as never);
        expect(manager.adjustFocused(1)).toBe(false);

        manager.focus(slider as never);
        expect(manager.adjustFocused(-1)).toBe(true);
        expect(slider.onKeyboardAdjust).toHaveBeenCalledWith(-1);
    });

    it('does not activate a widget disabled after focus', () => {
        const widget = fakeNode('w', {}, { onPointerDown: vi.fn() });
        const { manager } = createManager([widget]);
        manager.focus(widget as never);
        widget.data.disabled = true;

        expect(manager.activateFocused()).toBe(false);
        expect(widget.onPointerDown).not.toHaveBeenCalled();
    });
});
