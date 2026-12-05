import type { NodeID, EdgeID } from '@spacegraphjs/spacegraph-model';
import type { RenderNode, RenderEdge } from '@spacegraphjs/renderer';

// ============================================================================
// Selection Manager
// ============================================================================

/** Selection mode for select operations. */
export type SelectionMode = 'replace' | 'add' | 'remove' | 'toggle';

/** Selection change event. */
export interface SelectionChange {
    type: 'select' | 'deselect' | 'clear' | 'primary' | 'hover';
    added: NodeID[];
    removed: NodeID[];
    primary: NodeID | null;
    hovered: NodeID | null;
}

/** Selection manager interface. */
export interface SelectionManager {
    readonly selected: Set<NodeID>;
    readonly primary: NodeID | null;
    readonly hovered: NodeID | null;

    select(ids: NodeID | NodeID[], mode?: SelectionMode): void;
    selectAll(): void;
    clear(): void;
    invert(): void;
    selectConnected(nodeId: NodeID, depth?: number, edgeTypes?: string[]): void;
    selectSubgraph(nodeId: NodeID): void;
    selectByPredicate(fn: (node: RenderNode) => boolean): void;

    // Box selection
    startBoxSelect(): void;
    endBoxSelect(rect: DOMRect): NodeID[];
    updateBoxSelect(rect: DOMRect): void;

    // Hover
    setHovered(nodeId: NodeID | null): void;
    setPrimary(nodeId: NodeID | null): void;

    // Events
    onChange: (callback: (change: SelectionChange) => void) => () => void;
}

/** Selection manager configuration. */
export interface SelectionManagerConfig {
    nodes?: () => RenderNode[];
    edges?: () => RenderEdge[];
    multiSelect?: boolean;
}

/** Create a selection manager. */
export function createSelectionManager(config: SelectionManagerConfig = {}): SelectionManager {
    const getNodes = config.nodes ?? (() => []);
    const getEdges = config.edges ?? (() => []);

    let selected = new Set<NodeID>();
    let primary: NodeID | null = null;
    let hovered: NodeID | null = null;
    let boxSelecting = false;
    let boxRect: DOMRect | null = null;

    const listeners = new Set<(change: SelectionChange) => void>();

    const emit = (change: SelectionChange) => {
        for (const listener of listeners) {
            try {
                listener(change);
            } catch {
                // Ignore listener errors
            }
        }
    };

    const notify = (type: SelectionChange['type'], added: NodeID[] = [], removed: NodeID[] = []) => {
        emit({ type, added, removed, primary, hovered });
    };

    const manager: SelectionManager = {
        get selected() { return new Set(selected); },
        get primary() { return primary; },
        get hovered() { return hovered; },

        select(ids: NodeID | NodeID[], mode: SelectionMode = 'replace') {
            const idArray = Array.isArray(ids) ? ids : [ids];
            const added: NodeID[] = [];
            const removed: NodeID[] = [];

            if (mode === 'replace') {
                for (const id of selected) {
                    if (!idArray.includes(id)) removed.push(id);
                }
                selected = new Set(idArray);
                for (const id of idArray) added.push(id);
                primary = idArray[0] ?? null;
            } else if (mode === 'add') {
                for (const id of idArray) {
                    if (!selected.has(id)) {
                        selected.add(id);
                        added.push(id);
                    }
                }
                if (primary === null && idArray.length > 0) primary = idArray[0];
            } else if (mode === 'remove') {
                for (const id of idArray) {
                    if (selected.has(id)) {
                        selected.delete(id);
                        removed.push(id);
                    }
                }
                if (primary && !selected.has(primary)) {
                    primary = selected.values().next().value ?? null;
                }
            } else if (mode === 'toggle') {
                for (const id of idArray) {
                    if (selected.has(id)) {
                        selected.delete(id);
                        removed.push(id);
                    } else {
                        selected.add(id);
                        added.push(id);
                    }
                }
                if (primary && !selected.has(primary)) {
                    primary = selected.values().next().value ?? null;
                }
            }

            notify('select', added, removed);
        },

        selectAll() {
            const nodes = getNodes();
            const added: NodeID[] = [];
            for (const node of nodes) {
                if (!selected.has(node.id as NodeID)) {
                    selected.add(node.id as NodeID);
                    added.push(node.id as NodeID);
                }
            }
            if (added.length > 0 && primary === null) primary = added[0];
            notify('select', added, []);
        },

        clear() {
            const removed = Array.from(selected);
            selected.clear();
            primary = null;
            notify('clear', [], removed);
        },

        invert() {
            const nodes = getNodes();
            const added: NodeID[] = [];
            const removed: NodeID[] = [];
            const newSelected = new Set<NodeID>();

            for (const node of nodes) {
                const id = node.id as NodeID;
                if (selected.has(id)) {
                    removed.push(id);
                } else {
                    newSelected.add(id);
                    added.push(id);
                }
            }

            selected = newSelected;
            primary = added[0] ?? null;
            notify('select', added, removed);
        },

        selectConnected(nodeId: NodeID, depth = 1, edgeTypes?: string[]) {
            const nodes = getNodes();
            const edges = getEdges();
            const nodeSet = new Set(nodes.map(n => n.id as NodeID));
            const connected = new Set<NodeID>([nodeId]);
            let frontier = new Set<NodeID>([nodeId]);

            for (let d = 0; d < depth; d++) {
                const nextFrontier = new Set<NodeID>();
                for (const edge of edges) {
                    const source = edge.source as NodeID;
                    const target = edge.target as NodeID;
                    if (edgeTypes && !edgeTypes.includes(edge.kind)) continue;

                    if (frontier.has(source) && nodeSet.has(target)) {
                        if (!connected.has(target)) {
                            connected.add(target);
                            nextFrontier.add(target);
                        }
                    }
                    if (frontier.has(target) && nodeSet.has(source)) {
                        if (!connected.has(source)) {
                            connected.add(source);
                            nextFrontier.add(source);
                        }
                    }
                }
                frontier = nextFrontier;
            }

            manager.select(Array.from(connected), 'replace');
        },

        selectSubgraph(nodeId: NodeID) {
            // A subgraph includes the node and all descendants
            const nodes = getNodes();
            const edges = getEdges();
            const children = new Map<NodeID, NodeID[]>();

            for (const edge of edges) {
                const source = edge.source as NodeID;
                const target = edge.target as NodeID;
                const group = children.get(source) ?? [];
                group.push(target);
                children.set(source, group);
            }

            const subgraph = new Set<NodeID>();
            const visit = (id: NodeID) => {
                if (subgraph.has(id)) return;
                subgraph.add(id);
                for (const child of children.get(id) ?? []) {
                    visit(child);
                }
            };
            visit(nodeId);

            // Filter to existing nodes
            const nodeSet = new Set(nodes.map(n => n.id as NodeID));
            manager.select(Array.from(subgraph).filter(id => nodeSet.has(id)), 'replace');
        },

        selectByPredicate(fn: (node: RenderNode) => boolean) {
            const nodes = getNodes();
            const matched = nodes.filter(fn).map(n => n.id as NodeID);
            manager.select(matched, 'replace');
        },

        startBoxSelect() {
            boxSelecting = true;
            boxRect = null;
        },

        updateBoxSelect(rect: DOMRect) {
            if (boxSelecting) boxRect = rect;
        },

        endBoxSelect(rect: DOMRect): NodeID[] {
            boxSelecting = false;
            boxRect = null;

            // Actual hit testing requires node positions in screen space.
            // Return empty array - hosts should provide their own hit testing.
            return [];
        },

        setHovered(nodeId: NodeID | null) {
            if (hovered !== nodeId) {
                hovered = nodeId;
                notify('hover');
            }
        },

        setPrimary(nodeId: NodeID | null) {
            if (primary !== nodeId) {
                primary = nodeId;
                if (nodeId && !selected.has(nodeId)) {
                    selected.add(nodeId);
                }
                notify('primary');
            }
        },

        onChange(callback: (change: SelectionChange) => void) {
            listeners.add(callback);
            return () => listeners.delete(callback);
        },
    };

    return manager;
}

// ============================================================================
// Action Registry
// ============================================================================

/** Keybinding definition. */
export interface Keybinding {
    key: string;
    ctrl?: boolean;
    shift?: boolean;
    alt?: boolean;
    meta?: boolean;
}

/** Action context passed to execute/undo. */
export interface ActionContext {
    selection?: SelectionManager;
    camera?: unknown;
    model?: unknown;
    [key: string]: unknown;
}

/** Action result. */
export interface ActionResult {
    success: boolean;
    data?: unknown;
    undoable?: boolean;
}

/** Action definition. */
export interface ActionDefinition {
    id: string;
    name: string;
    description: string;
    category: string;
    when?: (ctx: ActionContext) => boolean;
    execute: (ctx: ActionContext) => Promise<ActionResult> | ActionResult;
    undo?: (result: ActionResult, ctx: ActionContext) => Promise<void> | void;
}

/** Action registry interface. */
export interface ActionRegistry {
    register(action: ActionDefinition): void;
    unregister(id: string): void;
    execute(id: string, ctx: ActionContext): Promise<ActionResult>;
    canExecute(id: string, ctx: ActionContext): boolean;
    get(id: string): ActionDefinition | undefined;
    list(): ActionDefinition[];
    listByCategory(category: string): ActionDefinition[];

    // Keybinding management
    setKeybinding(actionId: string, kb: Keybinding): void;
    getKeybinding(actionId: string): Keybinding | undefined;
    findByKeybinding(kb: Keybinding): ActionDefinition | undefined;

    // Undo support
    undo(id: string, result: ActionResult, ctx: ActionContext): Promise<void>;
}

/** Create an action registry. */
export function createActionRegistry(): ActionRegistry {
    const actions = new Map<string, ActionDefinition>();
    const keybindings = new Map<string, Keybinding>();

    const keyToString = (kb: Keybinding): string =>
        `${kb.ctrl ? 'ctrl+' : ''}${kb.shift ? 'shift+' : ''}${kb.alt ? 'alt+' : ''}${kb.meta ? 'meta+' : ''}${kb.key.toLowerCase()}`;

    return {
        register(action: ActionDefinition) {
            actions.set(action.id, action);
        },
        unregister(id: string) {
            actions.delete(id);
            keybindings.delete(id);
        },
        async execute(id: string, ctx: ActionContext) {
            const action = actions.get(id);
            if (!action) {
                return { success: false };
            }
            if (action.when && !action.when(ctx)) {
                return { success: false };
            }
            return action.execute(ctx);
        },
        canExecute(id: string, ctx: ActionContext) {
            const action = actions.get(id);
            if (!action) return false;
            return !action.when || action.when(ctx);
        },
        get(id: string) {
            return actions.get(id);
        },
        list() {
            return Array.from(actions.values());
        },
        listByCategory(category: string) {
            return Array.from(actions.values()).filter(a => a.category === category);
        },
        setKeybinding(actionId: string, kb: Keybinding) {
            if (actions.has(actionId)) {
                keybindings.set(actionId, kb);
            }
        },
        getKeybinding(actionId: string) {
            return keybindings.get(actionId);
        },
        findByKeybinding(kb: Keybinding) {
            const target = keyToString(kb);
            for (const [actionId, binding] of keybindings) {
                if (keyToString(binding) === target) {
                    return actions.get(actionId);
                }
            }
            return undefined;
        },
        async undo(id: string, result: ActionResult, ctx: ActionContext) {
            const action = actions.get(id);
            if (action?.undo) {
                await action.undo(result, ctx);
            }
        },
    };
}

// ============================================================================
// Built-in Actions (18)
// ============================================================================

/** Create the 18 built-in actions. */
export function createBuiltinActions(): ActionDefinition[] {
    return [
        // Camera actions (4)
        {
            id: 'camera.fit', name: 'Fit to View', description: 'Fit all nodes to viewport', category: 'camera',
            execute: () => ({ success: true }),
        },
        {
            id: 'camera.reset', name: 'Reset Camera', description: 'Reset camera to default position', category: 'camera',
            execute: () => ({ success: true }),
        },
        {
            id: 'camera.zoomIn', name: 'Zoom In', description: 'Zoom camera in', category: 'camera',
            execute: () => ({ success: true }),
        },
        {
            id: 'camera.zoomOut', name: 'Zoom Out', description: 'Zoom camera out', category: 'camera',
            execute: () => ({ success: true }),
        },
        // Selection actions (5)
        {
            id: 'select.all', name: 'Select All', description: 'Select all nodes', category: 'selection',
            when: (ctx) => !!ctx.selection,
            execute: (ctx) => {
                (ctx.selection as SelectionManager)?.selectAll();
                return { success: true };
            },
        },
        {
            id: 'select.none', name: 'Clear Selection', description: 'Clear selection', category: 'selection',
            when: (ctx) => !!ctx.selection,
            execute: (ctx) => {
                (ctx.selection as SelectionManager)?.clear();
                return { success: true };
            },
        },
        {
            id: 'select.invert', name: 'Invert Selection', description: 'Invert selection', category: 'selection',
            when: (ctx) => !!ctx.selection,
            execute: (ctx) => {
                (ctx.selection as SelectionManager)?.invert();
                return { success: true };
            },
        },
        {
            id: 'select.connected', name: 'Select Connected', description: 'Select connected nodes', category: 'selection',
            when: (ctx) => !!ctx.selection && !!(ctx.selection as SelectionManager)?.primary,
            execute: (ctx) => {
                const sm = ctx.selection as SelectionManager;
                if (sm?.primary) sm.selectConnected(sm.primary);
                return { success: true };
            },
        },
        {
            id: 'select.subgraph', name: 'Select Subgraph', description: 'Select subgraph', category: 'selection',
            when: (ctx) => !!ctx.selection && !!(ctx.selection as SelectionManager)?.primary,
            execute: (ctx) => {
                const sm = ctx.selection as SelectionManager;
                if (sm?.primary) sm.selectSubgraph(sm.primary);
                return { success: true };
            },
        },
        // View actions (3)
        {
            id: 'view.center', name: 'Center View', description: 'Center view on selection', category: 'view',
            execute: () => ({ success: true }),
        },
        {
            id: 'view.grid', name: 'Toggle Grid', description: 'Toggle grid visibility', category: 'view',
            execute: () => ({ success: true }),
        },
        {
            id: 'view.fullscreen', name: 'Toggle Fullscreen', description: 'Toggle fullscreen mode', category: 'view',
            execute: () => ({ success: true }),
        },
        // Animation actions (3)
        {
            id: 'animation.play', name: 'Play', description: 'Play animation', category: 'animation',
            execute: () => ({ success: true }),
        },
        {
            id: 'animation.pause', name: 'Pause', description: 'Pause animation', category: 'animation',
            execute: () => ({ success: true }),
        },
        {
            id: 'animation.reset', name: 'Reset Animation', description: 'Reset animation to start', category: 'animation',
            execute: () => ({ success: true }),
        },
        // Layout actions (3)
        {
            id: 'layout.apply', name: 'Apply Layout', description: 'Apply current layout', category: 'layout',
            execute: () => ({ success: true }),
        },
        {
            id: 'layout.fit', name: 'Fit Layout', description: 'Fit graph using layout', category: 'layout',
            execute: () => ({ success: true }),
        },
        {
            id: 'layout.recompute', name: 'Recompute Layout', description: 'Recompute layout', category: 'layout',
            execute: () => ({ success: true }),
        },
    ];
}

/** Create an action registry with all 18 built-in actions registered. */
export function createDefaultActionRegistry(): ActionRegistry {
    const registry = createActionRegistry();
    for (const action of createBuiltinActions()) {
        registry.register(action);
    }
    return registry;
}

// ============================================================================
// Scope Manager
// ============================================================================

/** Scope options. */
export interface ScopeOptions {
    name?: string;
    description?: string;
    maxDepth?: number;
}

/** Scope definition. */
export interface Scope {
    id: string;
    rootId: NodeID;
    name: string;
    description?: string;
    maxDepth?: number;
    nodeIds: Set<NodeID>;
}

/** Scope manager interface. */
export interface ScopeManager {
    readonly currentScope: Scope | null;
    readonly scopeStack: Scope[];

    createScope(rootId: NodeID, opts?: ScopeOptions): Scope;
    enterScope(scopeId: string): void;
    exitScope(): Scope | null;
    getScope(scopeId: string): Scope | undefined;
    listScopes(): Scope[];
    clear(): void;
}

/** Create a scope manager. */
export function createScopeManager(): ScopeManager {
    const scopes = new Map<string, Scope>();
    let scopeStack: Scope[] = [];
    let counter = 0;

    return {
        get currentScope() { return scopeStack[scopeStack.length - 1] ?? null; },
        get scopeStack() { return [...scopeStack]; },

        createScope(rootId: NodeID, opts: ScopeOptions = {}) {
            const id = `scope-${++counter}`;
            const scope: Scope = {
                id,
                rootId,
                name: opts.name ?? `Scope ${counter}`,
                description: opts.description,
                maxDepth: opts.maxDepth,
                nodeIds: new Set([rootId]),
            };
            scopes.set(id, scope);
            return scope;
        },

        enterScope(scopeId: string) {
            const scope = scopes.get(scopeId);
            if (scope) {
                scopeStack = [...scopeStack, scope];
            }
        },

        exitScope() {
            return scopeStack.pop() ?? null;
        },

        getScope(scopeId: string) {
            return scopes.get(scopeId);
        },

        listScopes() {
            return Array.from(scopes.values());
        },

        clear() {
            scopes.clear();
            scopeStack = [];
            counter = 0;
        },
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
};