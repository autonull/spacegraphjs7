/**
 * Tests for @spacegraphjs/spacegraph-a11y
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
    createAccessibilityManager,
    createI18nManager,
    generateAriaLabel,
    generateRovingTabindex,
    type DocumentLike,
    type ElementLike,
    type RenderNode,
    type RenderEdge,
    type RenderModel,
} from './index.js';

// ============================================================================
// Test Helpers
// ============================================================================

function createMockDocument(): DocumentLike {
    const createElement = (tag: string): ElementLike => {
        const attributes = new Map<string, string>();
        const children: ElementLike[] = [];
        return {
            tagName: tag.toUpperCase(),
            setAttribute: (name, value) => { attributes.set(name, value); },
            getAttribute: (name) => attributes.get(name) ?? null,
            removeAttribute: (name) => { attributes.delete(name); },
            appendChild: (child) => { children.push(child); return child; },
            removeChild: (child) => {
                const i = children.indexOf(child);
                if (i >= 0) children.splice(i, 1);
                return child;
            },
            focus: vi.fn(),
            style: {},
            textContent: '',
            parentNode: null,
            children,
        };
    };

    const body = createElement('body');
    return {
        createElement,
        body,
        activeElement: null,
        querySelectorAll: () => [],
    };
}

function createTestNode(id = 'node-1', overrides: Partial<RenderNode> = {}): RenderNode {
    return {
        id: id as any,
        label: 'Test Node',
        kind: 'process',
        data: { description: 'A test node' },
        position: [100, 200, 0],
        size: [50, 50, 50],
        visible: true,
        interactive: true,
        shape: 'card',
        emphasis: 0,
        widgets: [],
        widgetSlots: [],
        status: 'neutral',
        ...overrides,
    };
}

function createTestEdge(id = 'edge-1'): RenderEdge {
    return {
        id: id as any,
        source: 'node-1' as any,
        target: 'node-2' as any,
        kind: 'data-flow',
        data: { description: 'A test edge' },
        visible: true,
        directed: true,
        style: 'solid',
        emphasis: 0,
        label: 'Test Edge',
        confidence: 'explicit',
    };
}

function createTestGraph(): RenderModel {
    return {
        nodes: [createTestNode('node-1'), createTestNode('node-2')],
        edges: [createTestEdge()],
    };
}

// ============================================================================
// Accessibility Manager Tests
// ============================================================================

describe('AccessibilityManager', () => {
    let a11y: ReturnType<typeof createAccessibilityManager>;
    let doc: DocumentLike;

    beforeEach(() => {
        doc = createMockDocument();
        a11y = createAccessibilityManager({ document: doc, announceDelay: 0 });
    });

    it('should announce messages', async () => {
        a11y.announce('Test message', 'polite');
        await new Promise(r => setTimeout(r, 10));

        const region = a11y.createLiveRegion('polite');
        expect(region.textContent).toBe('Test message');
        expect(region.getAttribute?.('aria-live')).toBe('polite');
    });

    it('should create assertive live region', () => {
        const region = a11y.createLiveRegion('assertive');
        expect(region.getAttribute?.('role')).toBe('alert');
        expect(region.getAttribute?.('aria-live')).toBe('assertive');
    });

    it('should remove live region', () => {
        const region = a11y.createLiveRegion('polite');
        a11y.removeLiveRegion(region);

        // Creating a new one should produce a fresh region
        const newRegion = a11y.createLiveRegion('polite');
        expect(newRegion).not.toBe(region);
    });

    it('should trap focus', () => {
        const element = createMockDocument().createElement('div');
        const trap = a11y.trapFocus(element as unknown as HTMLElement);

        expect(trap.active).toBe(false);
        trap.activate();
        expect(trap.active).toBe(true);
        expect(element.getAttribute?.('aria-modal')).toBe('true');

        trap.deactivate();
        expect(trap.active).toBe(false);
        expect(element.getAttribute?.('aria-modal')).toBeNull();
    });

    it('should restore focus', () => {
        const element = createMockDocument().createElement('div');
        const trap = a11y.trapFocus(element as unknown as HTMLElement);
        trap.activate();
        trap.deactivate();

        expect(() => a11y.restoreFocus()).not.toThrow();
    });

    it('should register and unregister keyboard nav', () => {
        const config = {
            id: 'nav-1',
            selector: '[role="graph-node"]',
            keys: ['ArrowRight', 'ArrowLeft'],
            orientation: 'horizontal' as const,
            loop: true,
        };

        a11y.registerKeyboardNav(config);
        expect(a11y.getKeyboardNav('nav-1')).toBe(config);

        a11y.unregisterKeyboardNav('nav-1');
        expect(a11y.getKeyboardNav('nav-1')).toBeUndefined();
    });

    it('should describe nodes', () => {
        const node = createTestNode();
        const desc = a11y.describeNode(node);

        expect(desc.role).toBe('graph-node');
        expect(desc.name).toBe('Test Node');
        expect(desc.description).toBe('A test node');
        expect(desc.position).toContain('100');
    });

    it('should describe node with selected state', () => {
        const node = createTestNode('node-1', { selected: true } as any);
        const desc = a11y.describeNode(node);

        expect(desc.state).toContain('selected');
    });

    it('should describe edges', () => {
        const edge = createTestEdge();
        const desc = a11y.describeEdge(edge);

        expect(desc.role).toBe('graph-edge');
        expect(desc.name).toBe('Test Edge');
        expect(desc.source).toBe('node-1');
        expect(desc.target).toBe('node-2');
    });

    it('should describe graph', () => {
        const graph = createTestGraph();
        const desc = a11y.describeGraph(graph);

        expect(desc.role).toBe('graph');
        expect(desc.nodeCount).toBe(2);
        expect(desc.edgeCount).toBe(1);
        expect(desc.summary).toContain('2 nodes');
    });

    it('should manage roving tabindex', () => {
        expect(a11y.getRovingIndex('nav-1')).toBe(0);

        a11y.setRovingIndex('nav-1', 3);
        expect(a11y.getRovingIndex('nav-1')).toBe(3);

        a11y.setRovingIndex('nav-1', -1);
        expect(a11y.getRovingIndex('nav-1')).toBe(0);
    });
});

// ============================================================================
// i18n Manager Tests
// ============================================================================

describe('I18nManager', () => {
    let i18n: ReturnType<typeof createI18nManager>;

    beforeEach(() => {
        i18n = createI18nManager({
            locale: 'en',
            fallback: 'en',
            messages: {
                en: {
                    hello: 'Hello',
                    greeting: 'Hello, {{name}}!',
                    'item.one': '{{count}} item',
                    'item.other': '{{count}} items',
                },
                es: {
                    hello: 'Hola',
                    greeting: '¡Hola, {{name}}!',
                },
            },
        });
    });

    it('should have correct initial state', () => {
        expect(i18n.locale).toBe('en');
        expect(i18n.fallback).toBe('en');
    });

    it('should translate simple messages', () => {
        expect(i18n.t('hello')).toBe('Hello');
    });

    it('should interpolate parameters', () => {
        expect(i18n.t('greeting', { name: 'World' })).toBe('Hello, World!');
    });

    it('should return key for missing message', () => {
        expect(i18n.t('missing')).toBe('missing');
    });

    it('should change locale', async () => {
        await i18n.setLocale('es');
        expect(i18n.locale).toBe('es');
        expect(i18n.t('hello')).toBe('Hola');
    });

    it('should fall back to default locale', () => {
        expect(i18n.t('item.one', { count: 1 })).toBe('1 item');
    });

    it('should handle plural forms', () => {
        expect(i18n.tPlural('item', 1)).toBe('1 item');
        expect(i18n.tPlural('item', 5)).toBe('5 items');
    });

    it('should add messages', () => {
        i18n.addMessages('fr', { hello: 'Bonjour' });
        expect(i18n.getMessage('fr', 'hello')).toBe('Bonjour');
    });

    it('should check message existence', () => {
        expect(i18n.hasMessage('en', 'hello')).toBe(true);
        expect(i18n.hasMessage('en', 'missing')).toBe(false);
    });

    it('should get message', () => {
        expect(i18n.getMessage('en', 'hello')).toBe('Hello');
        expect(i18n.getMessage('en', 'missing')).toBeUndefined();
    });

    it('should format numbers', () => {
        const formatted = i18n.formatNumber(1234.56);
        expect(formatted).toContain('1');
    });

    it('should format dates', () => {
        const date = new Date('2024-01-15T12:00:00Z');
        const formatted = i18n.formatDate(date);
        expect(formatted).toContain('2024');
    });

    it('should format relative times', () => {
        const formatted = i18n.formatRelative(-1, 'day');
        expect(formatted).toContain('yesterday');
    });

    it('should handle missing interpolation params', () => {
        // With no params, template is returned unchanged
        expect(i18n.t('greeting')).toBe('Hello, {{name}}!');
        // With params object missing the key, it is replaced with empty string
        expect(i18n.t('greeting', {})).toBe('Hello, !');
    });
});

// ============================================================================
// Utility Tests
// ============================================================================

describe('Utilities', () => {
    describe('generateAriaLabel', () => {
        it('should generate label from node', () => {
            const node = createTestNode();
            const label = generateAriaLabel(node);

            expect(label).toContain('Test Node');
            expect(label).toContain('process');
        });

        it('should include state', () => {
            const node = createTestNode('node-1', { selected: true } as any);
            const label = generateAriaLabel(node);

            expect(label).toContain('selected');
        });

        it('should fall back to ID', () => {
            const node = createTestNode('node-1', { label: '' } as any);
            const label = generateAriaLabel(node);

            expect(label).toContain('node-1');
        });
    });

    describe('generateRovingTabindex', () => {
        it('should set active element to tabindex 0', () => {
            const attrs = generateRovingTabindex(2, 2);
            expect(attrs.tabindex).toBe('0');
            expect(attrs['aria-selected']).toBe('true');
        });

        it('should set inactive elements to tabindex -1', () => {
            const attrs = generateRovingTabindex(1, 2);
            expect(attrs.tabindex).toBe('-1');
            expect(attrs['aria-selected']).toBe('false');
        });
    });
});