/** Centralized, keybindable actions — a capability absent from kernel/shared/core. */

import type { CameraAdapter } from 'spacegraphjs/motion';

export type ActionResult = { success: boolean; data?: unknown; undoable?: boolean };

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

export interface ViewCommands {
    center(ids?: readonly string[]): void;
    toggleGrid?(): boolean;
    toggleFullscreen?(): boolean;
}

export interface PlaybackControls {
    play(): void;
    pause(): void;
    reset(): void;
}

export interface LayoutCommands {
    apply(name?: string): void;
    fit(): void;
    recompute(): void;
}

export interface ActionContext {
    selection?: SelectionLike;
    camera?: CameraAdapter;
    view?: ViewCommands;
    animation?: PlaybackControls;
    layout?: LayoutCommands;
    [key: string]: unknown;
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
        register(action) {
            actions.set(action.id, action);
        },
        unregister(id) {
            actions.delete(id);
            bindings.delete(id);
        },
        get: (id) => actions.get(id),
        list: () => [...actions.values()],
        listByCategory: (category) =>
            [...actions.values()].filter((action) => action.category === category),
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

const done = (data?: unknown): ActionResult => ({ success: true, data });

const withSelection = (
    ctx: ActionContext,
    fn: (selection: SelectionLike) => void,
): ActionResult => {
    if (!ctx.selection) return { success: false };
    fn(ctx.selection);
    return done();
};

const withPrimary = (
    ctx: ActionContext,
    fn: (selection: SelectionLike, id: string) => void,
): ActionResult => {
    const selection = ctx.selection;
    if (!selection?.primary) return { success: false };
    fn(selection, selection.primary);
    return done();
};

const CAMERA_DURATION = 300;

/** The 18 built-in actions from the consolidation plan. Each delegates to a host capability. */
export function createBuiltinActions(): ActionDefinition[] {
    return [
        {
            id: 'camera.fit',
            name: 'Fit to View',
            description: 'Fit all nodes to the viewport',
            category: 'camera',
            when: (ctx) => !!ctx.camera,
            execute: (ctx) => {
                ctx.camera!.fit(undefined, CAMERA_DURATION);
                return done();
            },
        },
        {
            id: 'camera.reset',
            name: 'Reset Camera',
            description: 'Reset camera to its default position',
            category: 'camera',
            when: (ctx) => !!ctx.camera,
            execute: (ctx) => {
                ctx.camera!.reset();
                return done();
            },
        },
        {
            id: 'camera.zoomIn',
            name: 'Zoom In',
            description: 'Zoom the camera in',
            category: 'camera',
            when: (ctx) => !!ctx.camera,
            execute: (ctx) => {
                ctx.camera!.zoom(1, CAMERA_DURATION);
                return done();
            },
        },
        {
            id: 'camera.zoomOut',
            name: 'Zoom Out',
            description: 'Zoom the camera out',
            category: 'camera',
            when: (ctx) => !!ctx.camera,
            execute: (ctx) => {
                ctx.camera!.zoom(-1, CAMERA_DURATION);
                return done();
            },
        },
        {
            id: 'select.all',
            name: 'Select All',
            description: 'Select every node',
            category: 'selection',
            when: (ctx) => !!ctx.selection,
            execute: (ctx) => withSelection(ctx, (selection) => selection.selectAll()),
        },
        {
            id: 'select.none',
            name: 'Clear Selection',
            description: 'Clear the selection',
            category: 'selection',
            when: (ctx) => !!ctx.selection,
            execute: (ctx) => withSelection(ctx, (selection) => selection.clear()),
        },
        {
            id: 'select.invert',
            name: 'Invert Selection',
            description: 'Invert the selection',
            category: 'selection',
            when: (ctx) => !!ctx.selection,
            execute: (ctx) => withSelection(ctx, (selection) => selection.invert()),
        },
        {
            id: 'select.connected',
            name: 'Select Connected',
            description: 'Select nodes adjacent to the primary node',
            category: 'selection',
            when: (ctx) => !!ctx.selection?.primary,
            execute: (ctx) => withPrimary(ctx, (selection, id) => selection.selectConnected(id)),
        },
        {
            id: 'select.subgraph',
            name: 'Select Subgraph',
            description: 'Select the primary node and its descendants',
            category: 'selection',
            when: (ctx) => !!ctx.selection?.primary,
            execute: (ctx) => withPrimary(ctx, (selection, id) => selection.selectSubgraph(id)),
        },
        {
            id: 'view.center',
            name: 'Center View',
            description: 'Center the view on the selection',
            category: 'view',
            when: (ctx) => !!ctx.view,
            execute: (ctx) => {
                ctx.view!.center(ctx.selection ? [...ctx.selection.selected] : undefined);
                return done();
            },
        },
        {
            id: 'view.grid',
            name: 'Toggle Grid',
            description: 'Toggle grid visibility',
            category: 'view',
            when: (ctx) => !!ctx.view?.toggleGrid,
            execute: (ctx) => done({ visible: ctx.view!.toggleGrid!() }),
        },
        {
            id: 'view.fullscreen',
            name: 'Toggle Fullscreen',
            description: 'Toggle fullscreen mode',
            category: 'view',
            when: (ctx) => !!ctx.view?.toggleFullscreen,
            execute: (ctx) => done({ fullscreen: ctx.view!.toggleFullscreen!() }),
        },
        {
            id: 'animation.play',
            name: 'Play',
            description: 'Play the animation',
            category: 'animation',
            when: (ctx) => !!ctx.animation,
            execute: (ctx) => {
                ctx.animation!.play();
                return done();
            },
        },
        {
            id: 'animation.pause',
            name: 'Pause',
            description: 'Pause the animation',
            category: 'animation',
            when: (ctx) => !!ctx.animation,
            execute: (ctx) => {
                ctx.animation!.pause();
                return done();
            },
        },
        {
            id: 'animation.reset',
            name: 'Reset Animation',
            description: 'Reset the animation to its start',
            category: 'animation',
            when: (ctx) => !!ctx.animation,
            execute: (ctx) => {
                ctx.animation!.reset();
                return done();
            },
        },
        {
            id: 'layout.apply',
            name: 'Apply Layout',
            description: 'Apply the current layout',
            category: 'layout',
            when: (ctx) => !!ctx.layout,
            execute: (ctx) => {
                ctx.layout!.apply();
                return done();
            },
        },
        {
            id: 'layout.fit',
            name: 'Fit Layout',
            description: 'Fit the graph using the current layout',
            category: 'layout',
            when: (ctx) => !!ctx.layout,
            execute: (ctx) => {
                ctx.layout!.fit();
                return done();
            },
        },
        {
            id: 'layout.recompute',
            name: 'Recompute Layout',
            description: 'Recompute the layout',
            category: 'layout',
            when: (ctx) => !!ctx.layout,
            execute: (ctx) => {
                ctx.layout!.recompute();
                return done();
            },
        },
    ];
}

export function createDefaultActionRegistry(): ActionRegistry {
    const registry = createActionRegistry();
    for (const action of createBuiltinActions()) registry.register(action);
    return registry;
}
