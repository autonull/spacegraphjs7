import type { Edge } from '../../edges/Edge';
import type { Node } from '../../nodes/Node';
import type { SpaceGraph } from '../../SpaceGraph';

/** The pointer a hover change belongs to. `event` is the originating DOM
 * pointer event when the caller has one (mouse/touch/pen alike). */
export type HoverPointer = {
    pointerId: number;
    event?: unknown;
    /** The hit area under the pointer on the hovered node, when the pick resolved one. */
    areaId?: string;
};

type HoverTarget = {
    node: Node | null;
    edge: Edge | null;
    areaId?: string | undefined;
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
        if (entry.node === node) {
            // Same node, new part: report the area change without refiring the
            // refcounted enter/leave side effects (scale, control state, callbacks).
            if (node && entry.areaId !== pointer?.areaId) {
                entry.areaId = pointer?.areaId;
                if (node.object)
                    this.sg.events.emit('node:pointerenter', {
                        node,
                        ...this.hoverEvent(pointerId, pointer),
                    });
            }
            return;
        }

        if (entry.node) this.leaveNode(entry.node, pointerId, pointer, entry.areaId);
        entry.node = node;
        entry.areaId = pointer?.areaId;
        if (node) this.enterNode(node, pointerId, pointer);
    }

    private hoverEvent(pointerId: number, pointer?: HoverPointer, areaId?: string) {
        const resolved = areaId ?? pointer?.areaId;
        return {
            event: pointer?.event as MouseEvent,
            pointerId,
            ...(resolved !== undefined ? { areaId: resolved } : {}),
            timestamp: Date.now(),
        };
    }

    private enterNode(node: Node, pointerId: number, pointer?: HoverPointer): void {
        const refs = (this.nodeRefs.get(node) ?? 0) + 1;
        this.nodeRefs.set(node, refs);
        if (node.object) {
            this.sg.events.emit('node:pointerenter', {
                node,
                ...this.hoverEvent(pointerId, pointer),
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

    private leaveNode(
        node: Node,
        pointerId: number,
        pointer?: HoverPointer,
        areaId?: string,
    ): void {
        const refs = (this.nodeRefs.get(node) ?? 1) - 1;
        if (refs <= 0) this.nodeRefs.delete(node);
        else this.nodeRefs.set(node, refs);
        if (node.object) {
            this.sg.events.emit('node:pointerleave', {
                node,
                ...this.hoverEvent(pointerId, pointer, areaId),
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
        return this.#hovered('node');
    }

    /** The hit area under a pointer's hover (last pointer by default), when the pick resolved one. */
    getHoveredAreaId(pointerId?: number): string | undefined {
        if (pointerId !== undefined) return this.byPointer.get(pointerId)?.areaId;
        return this.byPointer.get(this.lastPointerId)?.areaId;
    }

    getHoveredEdge(): Edge | null {
        return this.#hovered('edge');
    }

    #hovered<K extends 'node' | 'edge'>(key: K): HoverTarget[K] {
        const last = this.byPointer.get(this.lastPointerId)?.[key];
        if (last) return last;
        for (const entry of this.byPointer.values()) if (entry[key]) return entry[key];
        return null;
    }

    /** Forget one pointer's hover (e.g. a touch finger lifting). */
    clearPointer(pointerId: number): void {
        const entry = this.byPointer.get(pointerId);
        if (!entry) return;
        const pointer: HoverPointer = { pointerId };
        if (entry.node) {
            this.leaveNode(entry.node, pointerId, pointer, entry.areaId);
            entry.node = null;
            entry.areaId = undefined;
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
            ...this.hoverEvent(pointerId, pointer),
        });
    }

    private leaveEdge(edge: Edge, pointerId: number, pointer?: HoverPointer): void {
        const refs = (this.edgeRefs.get(edge) ?? 1) - 1;
        if (refs <= 0) this.edgeRefs.delete(edge);
        else this.edgeRefs.set(edge, refs);
        this.sg.events.emit('edge:pointerleave', {
            edge,
            ...this.hoverEvent(pointerId, pointer),
        });
    }
}
