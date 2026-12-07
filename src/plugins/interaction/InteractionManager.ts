// InteractionManager.ts - Unified interaction management
//
// A façade over the two managers that own the state: hover lives in HoverManager, focus lives in
// FocusManager. The façade keeps one place to read the whole interaction state from, without a
// second copy of the rules.

import type { Edge } from '../../edges/Edge';
import type { Node } from '../../nodes/Node';
import type { SpaceGraph } from '../../SpaceGraph';
import { hasMethod } from '../../utils/record';
import { FocusManager, type FocusableNode } from './FocusManager';
import { HoverManager, type HoverPointer } from './HoverManager';

interface Focusable {
    focusable: boolean;
    focused: boolean;

    focus(): void;

    blur(): void;
}

const isFocusable = (node: Node): node is Node & Focusable =>
    hasMethod(node, 'focus') && hasMethod(node, 'blur');

export interface InteractionState {
    focused: Focusable | null;
    hoveredNode: Node | null;
    hoveredEdge: Edge | null;
    pressed: Node | null;
}

export class InteractionManager {
    private readonly hoverManager: HoverManager;
    private readonly focusManager: FocusManager;
    private _pressed: Node | null = null;

    constructor(readonly sg: SpaceGraph) {
        this.hoverManager = new HoverManager(sg);
        this.focusManager = new FocusManager(sg);
    }

    get focused(): Focusable | null {
        return this.focusManager.getFocusedNode();
    }

    get hoveredNode(): Node | null {
        return this.hoverManager.getHoveredNode();
    }

    get hoveredEdge(): Edge | null {
        return this.hoverManager.getHoveredEdge();
    }

    get pressed(): Node | null {
        return this._pressed;
    }

    // ============= State Access =============
    get state(): InteractionState {
        return {
            focused: this.focused,
            hoveredNode: this.hoveredNode,
            hoveredEdge: this.hoveredEdge,
            pressed: this.pressed,
        };
    }

    // ============= Hover Management =============
    hover(node: Node | null, edge: Edge | null, pointer?: HoverPointer): void {
        this.hoverManager.updateHover(node, edge, pointer);
    }

    hoverNode(node: Node | null, pointer?: HoverPointer): void {
        this.hoverManager.updateNodeHover(node, pointer);
    }

    hoverEdge(edge: Edge | null, pointer?: HoverPointer): void {
        this.hoverManager.updateEdgeHover(edge, pointer);
    }

    clearHover(pointerId?: number): void {
        this.hoverManager.clear(pointerId);
    }

    // ============= Focus Management =============
    focus(node: Focusable): void {
        this.focusManager.focus(node as FocusableNode);
    }

    blur(): void {
        this.focusManager.blur();
    }

    focusNext(): void {
        this.focusManager.focusNext();
    }

    focusPrevious(): void {
        this.focusManager.focusPrevious();
    }

    // ============= Press Management =============
    press(node: Node | null): void {
        if (this._pressed === node) return;
        this._pressed = node;
        if (node) this.sg.events.emit('node:pressed', { node });
    }

    release(): void {
        if (this._pressed) {
            this.sg.events.emit('node:released', { node: this._pressed });
            this._pressed = null;
        }
    }

    // ============= Selection =============
    select(node: Node): void {
        if (isFocusable(node)) this.focus(node);
    }

    deselect(node: Node): void {
        if (isFocusable(node) && node.focused) node.blur();
    }

    selectAll(): void {
        for (const node of this.sg.graph.nodes.values()) {
            if (isFocusable(node)) node.focus();
        }
    }

    deselectAll(): void {
        for (const node of this.sg.graph.nodes.values()) {
            if (isFocusable(node) && node.focused) node.blur();
        }
    }

    // ============= Utility =============
    getFocusableNodes(): Focusable[] {
        return this.focusManager.getFocusableNodes();
    }

    getHovered(): Node | Edge | null {
        return this.hoveredNode ?? this.hoveredEdge;
    }

    clear(): void {
        this.blur();
        this.clearHover();
        this.release();
    }
}

export type { Focusable as FocusableNode };
