import { Vector3 } from 'three';
import type { Edge } from '../edges/Edge';
import type { Node } from '../nodes/Node';
import { focusNodeCamera } from '../utils/CameraUtils';
import { isEditableTarget } from '../utils/DOMUtils';
import { clamp01 } from '../utils/math';
import { projectToNdc } from '../utils/projection';
import type { SpaceGraphEvents } from '../types';
import type { SpaceGraphApp } from './SpaceGraphApp';

/** The app mirrors the engine's one selection store; it never owns a second one. */
function applySelection(
    app: SpaceGraphApp,
    nodes: Iterable<string>,
    edges: Iterable<string>,
): void {
    app.clearSelectionStyles();
    app.currentSelected = new Set(
        [...nodes].map((id) => app.sg.getNode(id)).filter((node): node is Node => Boolean(node)),
    );
    app.currentSelectedEdges = new Set(
        [...edges].map((id) => app.sg.getEdge(id)).filter((edge): edge is Edge => Boolean(edge)),
    );
    app.applySelectionStyles();
    app.updateStatsHUD();
    app.options.onNodeSelect?.([...app.currentSelected]);
    app.options.onEdgeSelect?.([...app.currentSelectedEdges]);
}
export function setupInteractionHandlers(app: SpaceGraphApp): () => void {
    const subscriptions: { dispose(): void }[] = [];
    const on = <K extends keyof SpaceGraphEvents>(
        event: K,
        handler: (data: SpaceGraphEvents[K]) => void,
    ) => subscriptions.push(app.sg.events.on(event, handler));
    const selectIfNeeded = (id?: string): void => {
        if (id && !app.sg.selection.has(id)) app.sg.select(id);
    };
    const hideTooltip = (): void => app.hud.hideTooltip();

    on('selection:changed', ({ nodes, edges }) => applySelection(app, nodes, edges));

    on('interaction:edgecreate', ({ source, target }) => {
        if (app.options.onEdgeCreate) {
            const sourceNode = app.sg.getNode(source);
            const targetNode = app.sg.getNode(target);
            if (sourceNode && targetNode) {
                app.options.onEdgeCreate(sourceNode, targetNode);
            }
        } else {
            const edgeId = `edge-${Date.now()}`;
            app.addEdge({
                id: edgeId,
                source,
                target,
                type: 'FlowEdge',
            });
        }
    });

    on('background:click', () => app.sg.clearSelection());
    on('node:click', (data) => selectIfNeeded('node' in data ? data.node.id : data.id));
    on('edge:click', (data) => selectIfNeeded('id' in data ? data.id : undefined));

    on('node:dblclick', ({ node }) => {
        if (app.options.onNodeDblClick) {
            app.options.onNodeDblClick(node);
        } else if (app.sg.cameraControls) {
            focusNodeCamera(app.sg, node);
        }
    });

    on('edge:dblclick', ({ edge }) => {
        if (app.options.onEdgeDblClick) {
            app.options.onEdgeDblClick(edge);
        }
    });

    on('node:contextmenu', ({ node, event }) => {
        if (app.options.nodeContextMenu) {
            showContextMenu(app, event, app.options.nodeContextMenu(node));
        }
    });

    on('edge:contextmenu', ({ edge, event }) => {
        if (app.options.edgeContextMenu) {
            showContextMenu(app, event, app.options.edgeContextMenu(edge));
        }
    });

    on('graph:contextmenu', ({ event }) => {
        if (app.options.graphContextMenu) {
            showContextMenu(app, event, app.options.graphContextMenu());
        }
    });

    on('node:pointerenter', ({ node, event }) => {
        if (app.options.nodeTooltip) {
            showTooltip(app, app.options.nodeTooltip(node), event);
        }
    });

    on('node:pointerleave', hideTooltip);

    on('edge:pointerenter', ({ edge, event }) => {
        if (app.options.edgeTooltip) {
            showTooltip(app, app.options.edgeTooltip(edge), event);
        }
    });

    on('edge:pointerleave', hideTooltip);
    return () => {
        for (const subscription of subscriptions) subscription.dispose();
    };
}

/** Show the host's context menu at the pointer, when the host offered one. */
function showContextMenu(
    app: SpaceGraphApp,
    event: { clientX: number; clientY: number },
    items: Array<{ label: string; action: () => void }> | undefined,
): void {
    if (!items || items.length === 0) return;
    app.hud.showContextMenu(event.clientX, event.clientY, items);
}

/** Show the host's tooltip over the canvas, when the host offered one. */
function showTooltip(
    app: SpaceGraphApp,
    content: string | HTMLElement | undefined,
    event?: { clientX: number; clientY: number },
): void {
    if (!content) return;
    app.hud.showTooltip(app.sg.renderer.renderer.domElement, content, event);
}

const selectedNodes = (app: SpaceGraphApp): Node[] =>
    typeof app.getSelectedNodes === 'function' ? app.getSelectedNodes() : [...app.currentSelected];

/** The selection's centre in NDC, when a selection on screen (or off it) can anchor a zoom. */
const selectionCenterNdc = (app: SpaceGraphApp): { x: number; y: number } | undefined => {
    const nodes = selectedNodes(app);
    const camera = app.sg.camera;
    if (!camera || nodes.length === 0) return undefined;
    const center = new Vector3();
    for (const node of nodes) {
        if (!node.position) return undefined;
        center.add(node.position);
    }
    center.divideScalar(nodes.length);
    const ndc = projectToNdc(center, camera);
    return { x: ndc.x, y: ndc.y };
};

// A stepped zoom glides by a magnification factor about the selection when there is one (so the
// keys travel to what the reader selected, even off-screen), else about the view centre; a host
// graph without the gliding forms steps directly.
const zoomStep = (app: SpaceGraphApp, factor: number) => {
    const anchor = selectionCenterNdc(app);
    if (anchor && typeof app.sg.zoomByAt === 'function') {
        app.sg.zoomByAt(factor, anchor);
        return;
    }
    if (typeof app.sg.zoomBy === 'function') {
        app.sg.zoomBy(factor);
        return;
    }
    app.sg.setZoom(clamp01(app.sg.zoom + (factor > 1 ? 0.1 : -0.1)));
};

/** Shift+F: frame the selection when there is one, otherwise everything, like F. */
const fitSelectionOrAll = (app: SpaceGraphApp) => {
    const ids = selectedNodes(app).map((node) => node.id);
    if (ids.length > 0) app.sg.fitView(200, undefined, ids);
    else app.sg.fitView(200);
};

const BUILTIN_HOTKEYS: Record<string, (app: SpaceGraphApp) => void> = {
    f: (app) => app.sg.fitView(200),
    F: fitSelectionOrAll,
    0: (app) => app.sg.fitView(200),
    '/': () => {
        const input = document.getElementById('sg-app-search-input');
        if (input instanceof HTMLInputElement) {
            input.focus();
            input.select();
        }
    },
    '+': (app) => zoomStep(app, 1.25),
    '=': (app) => zoomStep(app, 1.25),
    '-': (app) => zoomStep(app, 1 / 1.25),
};

export function setupHotkeys(app: SpaceGraphApp): () => void {
    if (typeof document === 'undefined') return () => undefined;

    const onKeyDown = (e: KeyboardEvent) => {
        if (isEditableTarget(e.target)) return;

        if (e.key === 'Escape') {
            app.hideModal();
            app.hud.hideContextMenu();
            app.clearSelection();
            app.setMode('default');
            return;
        }

        if (e.ctrlKey || e.metaKey || e.altKey) return;

        const hostHotkey = app.options.hotkeys?.[e.key];
        if (hostHotkey) {
            hostHotkey();
            return;
        }

        const builtin = BUILTIN_HOTKEYS[e.key];
        if (!builtin) return;
        e.preventDefault();
        builtin(app);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
}
