import type { Edge } from '../../edges/Edge';
import type { Node } from '../../nodes/Node';
import type { SpaceGraph } from '../../SpaceGraph';

/** The pointer a hover change belongs to. `event` is the originating DOM
 * pointer event when the caller has one (mouse/touch/pen alike). */
export type HoverPointer = {
    pointerId: number;
    event?: unknown;
};

type HoverTarget = {
    node: Node | null;
    edge: Edge | null;
};

/**
 * Per-pointer hover tracking. Every active pointer (mouse, pen, each touch
 * finger) owns its hover target independently, so simultaneous cursors can
 * highlight different nodes at once — the foundation for multi-cursor
 * affordance frames. Node side effects that must happen once per node
 * (hover scale, control state, enter/leave callbacks) are refcounted
 * across pointers; `pointerenter`/`pointerleave` events fire per pointer
 * and carry `{ pointerId, event, timestamp }`.
 *
 * Legacy single-pointer behavior is preserved: callers that pass no
 * pointer land on pointerId 0, and `getHoveredNode/Edge` report the most
 * recently updated pointer's target.
 */
export class HoverManager {
    private byPointer = new Map<number, HoverTarget>();
    private nodeRefs = new Map<Node, number>();
    private edgeRefs = new Map<Edge, number>();
    private lastPointerId = 0;
    readonly HOVER_SCALE = 1.1;

    constructor(readonly sg: SpaceGraph) {}

    private entryFor(pointerId: number): HoverTarget {
        let entry = this.byPointer.get(pointerId);
        if (!entry) {
            entry = { node: null, edge: null };
            this.byPointer.set(pointerId, entry);
        }
        return entry;
    }

    updateHover(node: Node | null, edge: Edge | null, pointer?: HoverPointer): void {
        this.updateNodeHover(node, pointer);
        this.updateEdgeHover(edge, pointer);
    }

    public updateNodeHover(node: Node | null, pointer?: HoverPointer): void {
        const pointerId = pointer?.pointerId ?? 0;
        this.lastPointerId = pointerId;
        const entry = this.entryFor(pointerId);
        if (entry.node === node) return;

        if (entry.node) this.leaveNode(entry.node, pointerId, pointer);
        entry.node = node;
        if (node) this.enterNode(node, pointerId, pointer);
    }

    private enterNode(node: Node, pointerId: number, pointer?: HoverPointer): void {
        const refs = (this.nodeRefs.get(node) ?? 0) + 1;
        this.nodeRefs.set(node, refs);
        if (node.object) {
            this.sg.events.emit('node:pointerenter', {
                node,
                event: pointer?.event as MouseEvent,
                pointerId,
                timestamp: Date.now(),
            });
            if (refs === 1) {
                if (node.scalesOnHover) {
                    node.object.scale.multiplyScalar(this.HOVER_SCALE);
                }
                node.setControlState('hovered');
                node.callbacks?.onPointerEnter?.(node);
            }
        }
    }

    private leaveNode(node: Node, pointerId: number, pointer?: HoverPointer): void {
        const refs = (this.nodeRefs.get(node) ?? 1) - 1;
        if (refs <= 0) this.nodeRefs.delete(node);
        else this.nodeRefs.set(node, refs);
        if (node.object) {
            this.sg.events.emit('node:pointerleave', {
                node,
                event: pointer?.event as MouseEvent,
                pointerId,
                timestamp: Date.now(),
            });
            if (refs <= 0) {
                if (node.scalesOnHover) {
                    node.object.scale.divideScalar(this.HOVER_SCALE);
                }
                node.setControlState('normal');
                node.callbacks?.onPointerLeave?.(node);
            }
        }
    }

    getHoveredNode(): Node | null {
        return (
            this.byPointer.get(this.lastPointerId)?.node ??
            [...this.byPointer.values()].find((entry) => entry.node)?.node ??
            null
        );
    }

    getHoveredEdge(): Edge | null {
        return (
            this.byPointer.get(this.lastPointerId)?.edge ??
            [...this.byPointer.values()].find((entry) => entry.edge)?.edge ??
            null
        );
    }

    /** Forget one pointer's hover (e.g. a touch finger lifting). */
    clearPointer(pointerId: number): void {
        const entry = this.byPointer.get(pointerId);
        if (!entry) return;
        const pointer: HoverPointer = { pointerId };
        if (entry.node) {
            this.leaveNode(entry.node, pointerId, pointer);
            entry.node = null;
        }
        if (entry.edge) {
            this.leaveEdge(entry.edge, pointerId, pointer);
            entry.edge = null;
        }
        this.byPointer.delete(pointerId);
    }

    clear(pointerId?: number): void {
        if (pointerId !== undefined) {
            this.clearPointer(pointerId);
            return;
        }
        for (const id of [...this.byPointer.keys()]) this.clearPointer(id);
    }

    updateEdgeHover(edge: Edge | null, pointer?: HoverPointer): void {
        const pointerId = pointer?.pointerId ?? 0;
        this.lastPointerId = pointerId;
        const entry = this.entryFor(pointerId);
        if (entry.edge === edge) return;

        if (entry.edge) this.leaveEdge(entry.edge, pointerId, pointer);
        entry.edge = edge;
        if (edge) this.enterEdge(edge, pointerId, pointer);
    }

    private enterEdge(edge: Edge, pointerId: number, pointer?: HoverPointer): void {
        this.edgeRefs.set(edge, (this.edgeRefs.get(edge) ?? 0) + 1);
        this.sg.events.emit('edge:pointerenter', {
            edge,
            event: pointer?.event as MouseEvent,
            pointerId,
            timestamp: Date.now(),
        });
    }

    private leaveEdge(edge: Edge, pointerId: number, pointer?: HoverPointer): void {
        const refs = (this.edgeRefs.get(edge) ?? 1) - 1;
        if (refs <= 0) this.edgeRefs.delete(edge);
        else this.edgeRefs.set(edge, refs);
        this.sg.events.emit('edge:pointerleave', {
            edge,
            event: pointer?.event as MouseEvent,
            pointerId,
            timestamp: Date.now(),
        });
    }
}
