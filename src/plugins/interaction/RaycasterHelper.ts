import { Plane, Raycaster, Vector2, Vector3 } from 'three';
import type { Edge } from '../../edges/Edge';
import type { Node } from '../../nodes/Node';
import type { SpaceGraph } from '../../SpaceGraph';
import type { HitArea } from '../../types';
import { clientToNdc } from '../../utils/projection';

/**
 * Raycasting helper for InteractionPlugin
 * Consolidates all raycasting logic into a single reusable class
 */
/** How far behind the closest hit an area may sit and still claim the point. */
const AREA_CLAIM_EPSILON = 1;

export class InteractionRaycaster {
    readonly raycaster = new Raycaster();
    readonly mouse = new Vector2();
    readonly sg: SpaceGraph;

    constructor(sg: SpaceGraph) {
        this.sg = sg;
    }

    /**
     * Point the ray at a client position. The ray follows the pointer, so a drag that asks where the
     * pointer is gets the pointer's own ray and not the one left over from the last pick.
     */
    updateMousePosition(x: number, y: number): void {
        const canvas = this.sg.renderer.renderer.domElement;
        const ndc = clientToNdc(x, y, canvas.getBoundingClientRect());
        this.mouse.set(ndc.x, ndc.y);
        this.raycaster.setFromCamera(this.mouse, this.sg.renderer.camera);
    }

    getMouseNDC(): Vector2 {
        return this.mouse.clone();
    }

    /** The closest surface that answers the ray, using each surface's own hit rule. */
    private closestHit<T>(
        surfaces: Iterable<T>,
        hitTest: (surface: T) => { point: Vector3; localPoint?: Vector3; distance: number } | null,
    ): { surface: T; point: Vector3; localPoint?: Vector3 } | null {
        this.raycaster.setFromCamera(this.mouse, this.sg.renderer.camera);
        let closest: {
            surface: T;
            point: Vector3;
            localPoint?: Vector3 | undefined;
            distance: number;
        } | null = null;
        for (const surface of surfaces) {
            const hit = hitTest(surface);
            if (!hit || (closest && hit.distance >= closest.distance)) continue;
            closest = {
                surface,
                point: hit.point,
                localPoint: hit.localPoint,
                distance: hit.distance,
            };
        }
        return (
            closest && {
                surface: closest.surface,
                point: closest.point,
                ...(closest.localPoint !== undefined ? { localPoint: closest.localPoint } : {}),
            }
        );
    }

    /**
     * The node under the pointer, with its winning hit area when the node declares areas.
     * An area claims its point: a hit carrying an area at the point outranks a nearer
     * hit without one when both are within this distance (coplanar stacking offsets
     * like a screen plane over its frame plate, plus float noise) — a grip corner
     * overlapping a screen belongs to the frame, while the screen body in front
     * keeps its picks. A deliberate stack farther apart than this still picks front.
     */
    raycastNode(): { node: Node; point: Vector3; areaId?: string; area?: HitArea } | null {
        this.raycaster.setFromCamera(this.mouse, this.sg.renderer.camera);
        const hits: { node: Node; point: Vector3; distance: number; area?: HitArea }[] = [];
        for (const node of this.sg.graph.nodes.values()) {
            const hit = node.hitTest(this.raycaster);
            if (!hit) continue;
            const area = hit.localPoint
                ? node.hitAreaAt({ x: hit.localPoint.x, y: hit.localPoint.y })
                : undefined;
            hits.push({
                node,
                point: hit.point,
                distance: hit.distance,
                ...(area ? { area } : {}),
            });
        }
        if (!hits.length) return null;
        hits.sort((a, b) => a.distance - b.distance);
        const closest = hits[0]!;
        const winner =
            hits.find((hit) => hit.area && hit.distance <= closest.distance + AREA_CLAIM_EPSILON) ??
            closest;
        return {
            node: winner.node,
            point: winner.point,
            ...(winner.area !== undefined ? { areaId: winner.area.id, area: winner.area } : {}),
        };
    }

    /** The edge under the pointer, by the same rule the nodes answer with. */
    raycastEdge(): { edge: Edge; point: Vector3 } | null {
        const hit = this.closestHit(this.sg.graph.edges.values(), (edge) =>
            edge.hitTest(this.raycaster),
        );
        return hit && { edge: hit.surface, point: hit.point };
    }

    raycastPlane(plane: Plane): Vector3 | null {
        const intersection = new Vector3();
        return this.raycaster.ray.intersectPlane(plane, intersection) ? intersection : null;
    }

    getRaycaster(): Raycaster {
        return this.raycaster;
    }
}
