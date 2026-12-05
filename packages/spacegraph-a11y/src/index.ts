import type { NodeID, EdgeID } from '@spacegraphjs/spacegraph-model';
import type { RenderNode, RenderEdge, RenderModel } from '@spacegraphjs/renderer';

/** Render node with optional interaction state from the host. */
type A11yNode = RenderNode & { selected?: boolean; focused?: boolean };

// ============================================================================
// Accessibility Types
// ============================================================================

/** Announcement priority. */
export type AnnouncePriority = 'polite' | 'assertive';

/** Focus trap interface. */
export interface FocusTrap {
    activate(): void;
    deactivate(): void;
    readonly active: boolean;
}

/** Keyboard navigation config. */
export interface KeyboardNavConfig {
    id: string;
    selector: string;
    keys?: string[];
    orientation?: 'horizontal' | 'vertical' | 'both';
    loop?: boolean;
    onFocus?: (element: HTMLElement) => void;
    onActivate?: (element: HTMLElement) => void;
}

/** Node description for screen readers. */
export interface NodeDescription {
    role: string;
    name: string;
    description: string;
    position?: string;
    state?: string[];
    related?: string[];
}

/** Edge description for screen readers. */
export interface EdgeDescription {
    role: string;
    name: string;
    description: string;
    source: string;
    target: string;
}

/** Graph description for screen readers. */
export interface GraphDescription {
    role: string;
    name: string;
    description: string;
    nodeCount: number;
    edgeCount: number;
    summary: string;
}

/** Accessibility manager interface. */
export interface AccessibilityManager {
    announce(msg: string, priority?: AnnouncePriority): void;
    trapFocus(el: HTMLElement): FocusTrap;
    restoreFocus(): void;

    registerKeyboardNav(cfg: KeyboardNavConfig): void;
    unregisterKeyboardNav(id: string): void;
    getKeyboardNav(id: string): KeyboardNavConfig | undefined;

    describeNode(node: A11yNode): NodeDescription;
    describeEdge(edge: RenderEdge): EdgeDescription;
    describeGraph(graph: RenderModel): GraphDescription;

    // Live regions
    createLiveRegion(priority: AnnouncePriority): HTMLElement;
    removeLiveRegion(region: HTMLElement): void;

    // Roving tabindex
    setRovingIndex(id: string, index: number): void;
    getRovingIndex(id: string): number;
}

/** Accessibility configuration. */
export interface A11yConfig {
    document?: DocumentLike;
    locale?: string;
    announceDelay?: number;
}

/** Minimal document-like interface. */
export interface DocumentLike {
    createElement(tag: string): ElementLike;
    body: ElementLike;
    activeElement: ElementLike | null;
    querySelectorAll?(selector: string): ElementLike[];
}

/** Minimal element-like interface. */
export interface ElementLike {
    setAttribute(name: string, value: string): void;
    getAttribute(name: string): string | null;
    removeAttribute(name: string): void;
    appendChild(child: ElementLike): ElementLike;
    removeChild(child: ElementLike): ElementLike;
    focus?(): void;
    style?: Record<string, string>;
    textContent?: string;
    parentNode?: ElementLike | null;
    children?: ElementLike[];
    tagName?: string;
}

// ============================================================================
// Accessibility Manager Implementation
// ============================================================================

/** Create an accessibility manager. */
export function createAccessibilityManager(config: A11yConfig = {}): AccessibilityManager {
    const doc = config.document;
    const announceDelay = config.announceDelay ?? 100;

    const keyboardNav = new Map<string, KeyboardNavConfig>();
    const liveRegions = new Map<AnnouncePriority, ElementLike>();
    const rovingIndices = new Map<string, number>();
    let savedFocus: ElementLike | null = null;
    let activeTrap: FocusTrap | null = null;

    const createElement = (tag: string): ElementLike => {
        if (doc) return doc.createElement(tag);
        return createMockElement(tag);
    };

    const getOrCreateLiveRegion = (priority: AnnouncePriority): ElementLike => {
        const existing = liveRegions.get(priority);
        if (existing) return existing;

        const region = createElement('div');
        region.setAttribute?.('role', priority === 'assertive' ? 'alert' : 'status');
        region.setAttribute?.('aria-live', priority);
        region.setAttribute?.('aria-atomic', 'true');
        region.style = { position: 'absolute', left: '-10000px', ...region.style };
        liveRegions.set(priority, region);

        if (doc?.body) {
            doc.body.appendChild(region);
        }

        return region;
    };

    return {
        announce(msg: string, priority: AnnouncePriority = 'polite') {
            const region = getOrCreateLiveRegion(priority);
            // Clear first to ensure repeated messages are announced
            region.textContent = '';
            setTimeout(() => {
                region.textContent = msg;
            }, announceDelay);
        },

        trapFocus(el: HTMLElement): FocusTrap {
            const element = el as unknown as ElementLike;
            const trap: FocusTrap = {
                get active() { return activeTrap === trap; },
                activate() {
                    savedFocus = doc?.activeElement ?? null;
                    activeTrap = trap;
                    element.setAttribute?.('aria-modal', 'true');
                    element.focus?.();
                },
                deactivate() {
                    if (activeTrap === trap) {
                        activeTrap = null;
                        element.removeAttribute?.('aria-modal');
                        if (savedFocus) savedFocus.focus?.();
                        savedFocus = null;
                    }
                },
            };
            return trap;
        },

        restoreFocus() {
            if (savedFocus) {
                savedFocus.focus?.();
                savedFocus = null;
            }
        },

        registerKeyboardNav(cfg: KeyboardNavConfig) {
            keyboardNav.set(cfg.id, cfg);
            rovingIndices.set(cfg.id, 0);
        },

        unregisterKeyboardNav(id: string) {
            keyboardNav.delete(id);
            rovingIndices.delete(id);
        },

        getKeyboardNav(id: string) {
            return keyboardNav.get(id);
        },

        describeNode(node: A11yNode): NodeDescription {
            const data = node.data as Record<string, unknown> | undefined;
            const state: string[] = [];

            if (node.selected) state.push('selected');
            if (node.focused) state.push('focused');
            if (node.visible === false) state.push('hidden');
            if (node.status && node.status !== 'neutral') state.push(node.status);

            const pos = Array.isArray(node.position) ? node.position : [0, 0, 0];

            return {
                role: 'graph-node',
                name: node.label || String(data?.name ?? node.id),
                description: String(data?.description ?? `${node.kind} node`),
                position: `x ${Math.round(pos[0])}, y ${Math.round(pos[1])}, z ${Math.round(pos[2])}`,
                state,
            };
        },

        describeEdge(edge: RenderEdge): EdgeDescription {
            const data = edge.data as Record<string, unknown> | undefined;

            return {
                role: 'graph-edge',
                name: edge.label || String(data?.name ?? edge.id),
                description: String(data?.description ?? `${edge.kind} connection`),
                source: edge.source,
                target: edge.target,
            };
        },

        describeGraph(graph: RenderModel): GraphDescription {
            const nodeCount = graph.nodes.length;
            const edgeCount = graph.edges.length;

            return {
                role: 'graph',
                name: 'Graph',
                description: 'Interactive graph visualization',
                nodeCount,
                edgeCount,
                summary: `Graph with ${nodeCount} nodes and ${edgeCount} edges`,
            };
        },

        createLiveRegion(priority: AnnouncePriority): HTMLElement {
            return getOrCreateLiveRegion(priority) as unknown as HTMLElement;
        },

        removeLiveRegion(region: HTMLElement) {
            const element = region as unknown as ElementLike;
            for (const [priority, existing] of liveRegions) {
                if (existing === element) {
                    liveRegions.delete(priority);
                    if (doc?.body) {
                        try { doc.body.removeChild(element); } catch { /* ignore */ }
                    }
                }
            }
        },

        setRovingIndex(id: string, index: number) {
            rovingIndices.set(id, Math.max(0, index));
        },

        getRovingIndex(id: string) {
            return rovingIndices.get(id) ?? 0;
        },
    };
}

/** Create a mock element for environments without DOM. */
function createMockElement(tag: string): ElementLike {
    const attributes = new Map<string, string>();
    const children: ElementLike[] = [];
    return {
        tagName: tag.toUpperCase(),
        setAttribute: (name, value) => { attributes.set(name, value); },
        getAttribute: (name) => attributes.get(name) ?? null,
        removeAttribute: (name) => { attributes.delete(name); },
        appendChild: (child) => { children.push(child); child.parentNode = undefined; return child; },
        removeChild: (child) => {
            const i = children.indexOf(child);
            if (i >= 0) children.splice(i, 1);
            return child;
        },
        focus: () => {},
        style: {},
        textContent: '',
        parentNode: null,
        children,
    };
}

// ============================================================================
// i18n Manager
// ============================================================================

/** I18n manager interface. */
export interface I18nManager {
    locale: string;
    fallback: string;

    setLocale(locale: string): Promise<void>;
    t(key: string, params?: Record<string, unknown>): string;
    tPlural(key: string, count: number, params?: Record<string, unknown>): string;
    formatNumber(n: number, opts?: Intl.NumberFormatOptions): string;
    formatDate(d: Date, opts?: Intl.DateTimeFormatOptions): string;
    formatRelative(n: number, unit: Intl.RelativeTimeFormatUnit): string;

    // Message management
    addMessages(locale: string, messages: Record<string, string>): void;
    hasMessage(locale: string, key: string): boolean;
    getMessage(locale: string, key: string): string | undefined;
}

/** I18n configuration. */
export interface I18nConfig {
    locale?: string;
    fallback?: string;
    messages?: Record<string, Record<string, string>>;
}

/** Create an i18n manager. */
export function createI18nManager(config: I18nConfig = {}): I18nManager {
    let locale = config.locale ?? 'en';
    const fallback = config.fallback ?? 'en';
    const messages = new Map<string, Map<string, string>>();

    for (const [loc, msgs] of Object.entries(config.messages ?? {})) {
        messages.set(loc, new Map(Object.entries(msgs)));
    }

    const interpolate = (template: string, params?: Record<string, unknown>): string => {
        if (!params) return template;
        return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => String(params[key] ?? ''));
    };

    return {
        get locale() { return locale; },
        set locale(value: string) { locale = value; },
        get fallback() { return fallback; },

        async setLocale(newLocale: string) {
            locale = newLocale;
        },

        t(key: string, params?: Record<string, unknown>) {
            const msgs = messages.get(locale);
            let template = msgs?.get(key);
            if (template === undefined) {
                template = messages.get(fallback)?.get(key) ?? key;
            }
            return interpolate(template, params);
        },

        tPlural(key: string, count: number, params?: Record<string, unknown>) {
            const pluralKey = count === 1 ? `${key}.one` : `${key}.other`;
            return this.t(pluralKey, { ...params, count });
        },

        formatNumber(n: number, opts?: Intl.NumberFormatOptions) {
            return new Intl.NumberFormat(locale, opts).format(n);
        },

        formatDate(d: Date, opts?: Intl.DateTimeFormatOptions) {
            return new Intl.DateTimeFormat(locale, opts).format(d);
        },

        formatRelative(n: number, unit: Intl.RelativeTimeFormatUnit) {
            return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(n, unit);
        },

        addMessages(newLocale: string, msgs: Record<string, string>) {
            const existing = messages.get(newLocale) ?? new Map<string, string>();
            for (const [key, value] of Object.entries(msgs)) {
                existing.set(key, value);
            }
            messages.set(newLocale, existing);
        },

        hasMessage(loc: string, key: string) {
            return messages.get(loc)?.has(key) ?? false;
        },

        getMessage(loc: string, key: string) {
            return messages.get(loc)?.get(key);
        },
    };
}

// ============================================================================
// Accessibility Utilities
// ============================================================================

/** Generate ARIA label for a node. */
export function generateAriaLabel(node: A11yNode): string {
    const data = node.data as Record<string, unknown> | undefined;
    const label = node.label || String(data?.name ?? node.id);
    const kind = node.kind;
    const state: string[] = [];

    if (node.selected) state.push('selected');
    if (node.visible === false) state.push('hidden');

    return `${label}, ${kind}${state.length > 0 ? `, ${state.join(', ')}` : ''}`;
}

/** Generate roving tabindex attributes. */
export function generateRovingTabindex(index: number, activeIndex: number): Record<string, string> {
    return {
        tabindex: index === activeIndex ? '0' : '-1',
        'aria-selected': index === activeIndex ? 'true' : 'false',
    };
}

// ============================================================================
// Export Types
// ============================================================================

export type {
    NodeID,
    EdgeID,
    RenderNode,
    RenderEdge,
    RenderModel,
};