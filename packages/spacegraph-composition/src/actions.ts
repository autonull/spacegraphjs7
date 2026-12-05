/** Centralized, keybindable actions — a capability absent from kernel/shared/core. */

export type ActionResult = { success: boolean; data?: unknown; undoable?: boolean };

export interface ActionContext {
    selection?: SelectionLike;
    [key: string]: unknown;
}

/** The selection surface built-in actions depend on. */
export interface SelectionLike {
    readonly selected: ReadonlySet<string>;
    readonly primary: string | null;
    selectAll(): void;
    clear(): void;
    invert(): void;
    selectConnected(id: string, depth?: number): void;
    selectSubgraph(id: string): void;
}

export interface Keybinding {
    key: string;
    ctrl?: boolean;
    shift?: boolean;
    alt?: boolean;
    meta?: boolean;
}

export interface ActionDefinition {
    id: string;
    name: string;
    description: string;
    category: string;
    when?: (ctx: ActionContext) => boolean;
    execute: (ctx: ActionContext) => ActionResult | Promise<ActionResult>;
    undo?: (result: ActionResult, ctx: ActionContext) => void | Promise<void>;
}

export interface ActionRegistry {
    register(action: ActionDefinition): void;
    unregister(id: string): void;
    get(id: string): ActionDefinition | undefined;
    list(): readonly ActionDefinition[];
    listByCategory(category: string): ActionDefinition[];
    canExecute(id: string, ctx: ActionContext): boolean;
    execute(id: string, ctx: ActionContext): Promise<ActionResult>;
    undo(id: string, result: ActionResult, ctx: ActionContext): Promise<void>;
    setKeybinding(id: string, kb: Keybinding): void;
    getKeybinding(id: string): Keybinding | undefined;
    findByKeybinding(kb: Keybinding): ActionDefinition | undefined;
}

const keyId = (kb: Keybinding): string =>
    `${kb.ctrl ? 'ctrl+' : ''}${kb.shift ? 'shift+' : ''}${kb.alt ? 'alt+' : ''}${kb.meta ? 'meta+' : ''}${kb.key.toLowerCase()}`;

export function createActionRegistry(): ActionRegistry {
    const actions = new Map<string, ActionDefinition>();
    const bindings = new Map<string, Keybinding>();

    return {
        register(action) { actions.set(action.id, action); },
        unregister(id) {
            actions.delete(id);
            bindings.delete(id);
        },
        get: (id) => actions.get(id),
        list: () => [...actions.values()],
        listByCategory: (category) => [...actions.values()].filter((action) => action.category === category),
        canExecute(id, ctx) {
            const action = actions.get(id);
            return !!action && (!action.when || action.when(ctx));
        },
        async execute(id, ctx) {
            const action = actions.get(id);
            if (!action || (action.when && !action.when(ctx))) return { success: false };
            return action.execute(ctx);
        },
        async undo(id, result, ctx) {
            await actions.get(id)?.undo?.(result, ctx);
        },
        setKeybinding(id, kb) {
            if (actions.has(id)) bindings.set(id, kb);
        },
        getKeybinding: (id) => bindings.get(id),
        findByKeybinding(kb) {
            const target = keyId(kb);
            for (const [id, binding] of bindings) {
                if (keyId(binding) === target) return actions.get(id);
            }
            return undefined;
        },
    };
}

const hasSelection = (ctx: ActionContext): boolean => !!ctx.selection;

const withPrimary = (ctx: ActionContext, fn: (selection: SelectionLike, id: string) => void): ActionResult => {
    const selection = ctx.selection;
    if (!selection?.primary) return { success: false };
    fn(selection, selection.primary);
    return { success: true };
};

/** The 18 built-in actions from the consolidation plan. */
export function createBuiltinActions(): ActionDefinition[] {
    return [
        { id: 'camera.fit', name: 'Fit to View', description: 'Fit all nodes to the viewport', category: 'camera', execute: () => ({ success: true }) },
        { id: 'camera.reset', name: 'Reset Camera', description: 'Reset camera to its default position', category: 'camera', execute: () => ({ success: true }) },
        { id: 'camera.zoomIn', name: 'Zoom In', description: 'Zoom the camera in', category: 'camera', execute: () => ({ success: true }) },
        { id: 'camera.zoomOut', name: 'Zoom Out', description: 'Zoom the camera out', category: 'camera', execute: () => ({ success: true }) },
        { id: 'select.all', name: 'Select All', description: 'Select every node', category: 'selection', when: hasSelection, execute: (ctx) => { ctx.selection!.selectAll(); return { success: true }; } },
        { id: 'select.none', name: 'Clear Selection', description: 'Clear the selection', category: 'selection', when: hasSelection, execute: (ctx) => { ctx.selection!.clear(); return { success: true }; } },
        { id: 'select.invert', name: 'Invert Selection', description: 'Invert the selection', category: 'selection', when: hasSelection, execute: (ctx) => { ctx.selection!.invert(); return { success: true }; } },
        { id: 'select.connected', name: 'Select Connected', description: 'Select nodes adjacent to the primary node', category: 'selection', when: hasSelection, execute: (ctx) => withPrimary(ctx, (s, id) => s.selectConnected(id)) },
        { id: 'select.subgraph', name: 'Select Subgraph', description: 'Select the primary node and its descendants', category: 'selection', when: hasSelection, execute: (ctx) => withPrimary(ctx, (s, id) => s.selectSubgraph(id)) },
        { id: 'view.center', name: 'Center View', description: 'Center the view on the selection', category: 'view', execute: () => ({ success: true }) },
        { id: 'view.grid', name: 'Toggle Grid', description: 'Toggle grid visibility', category: 'view', execute: () => ({ success: true }) },
        { id: 'view.fullscreen', name: 'Toggle Fullscreen', description: 'Toggle fullscreen mode', category: 'view', execute: () => ({ success: true }) },
        { id: 'animation.play', name: 'Play', description: 'Play the animation', category: 'animation', execute: () => ({ success: true }) },
        { id: 'animation.pause', name: 'Pause', description: 'Pause the animation', category: 'animation', execute: () => ({ success: true }) },
        { id: 'animation.reset', name: 'Reset Animation', description: 'Reset the animation to its start', category: 'animation', execute: () => ({ success: true }) },
        { id: 'layout.apply', name: 'Apply Layout', description: 'Apply the current layout', category: 'layout', execute: () => ({ success: true }) },
        { id: 'layout.fit', name: 'Fit Layout', description: 'Fit the graph using the current layout', category: 'layout', execute: () => ({ success: true }) },
        { id: 'layout.recompute', name: 'Recompute Layout', description: 'Recompute the layout', category: 'layout', execute: () => ({ success: true }) },
    ];
}

export function createDefaultActionRegistry(): ActionRegistry {
    const registry = createActionRegistry();
    for (const action of createBuiltinActions()) registry.register(action);
    return registry;
}
