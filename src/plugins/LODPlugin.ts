import type * as THREE from 'three';
import { depthFade, depthTreatment, sceneFadeDensity } from '../depth/DepthCues';
import type { Node } from '../nodes/Node';
import { visibleWorldExtent } from '../utils/CameraUtils';
import { clamp01 } from '../utils/math';
import { parentIdOf } from '../utils/nodeParent';
import { BaseSystemPlugin } from './BaseSystemPlugin';

/** The DOM-card surface the visibility pass drives directly; every DOM node provides it. */
interface DomSurface extends Node {
    readonly isDOMNode: true;
    readonly cssObject?: { visible: boolean };
    readonly domElement?: HTMLElement;
    setVisibility(visible: boolean): void;
}

const isDomSurface = (node: Node | undefined): node is DomSurface => node?.isDOMNode === true;

const isHiddenEdgeEnd = (node: Node | undefined): boolean =>
    node?.object?.visible === false || (isDomSurface(node) && !node.cssObject?.visible);

export interface LODPluginOptions {
    /** Max world distance for perspective cameras. Default: 3000 */
    maxDistance?: number;
    /** Distance transition range for fade-out (world units). Default: 500 */
    transitionRange?: number;
    /** For orthographic cameras: max visible world extent (frustum height). Default: 5000 */
    maxVisibleExtent?: number;
    /** For orthographic cameras: extent transition range for fade-out. Default: 1000 */
    extentTransitionRange?: number;
}

export class LODPlugin extends BaseSystemPlugin {
    readonly id = 'lod';
    readonly name = 'Level of Detail';

    private readonly maxDistance: number;
    private readonly transitionRange: number;
    private readonly maxVisibleExtent: number;
    private readonly extentTransitionRange: number;
    private detailThreshold = 0.5;

    constructor(options: LODPluginOptions = {}) {
        super();
        this.maxDistance = options.maxDistance ?? 3000;
        this.transitionRange = options.transitionRange ?? 500;
        this.maxVisibleExtent = options.maxVisibleExtent ?? 5000;
        this.extentTransitionRange = options.extentTransitionRange ?? 1000;
    }

    onPreRender(_delta: number): void {
        if (!this.sg?.renderer?.camera) return;

        const camera = this.sg.renderer.camera;
        const isOrtho = 'isOrthographicCamera' in camera;
        const extentHeight = isOrtho ? visibleWorldExtent(camera, 0).height : 0;
        const graphNodes = this.sg.graph.nodes;

        const hiddenParentIds = this._updateGroupsAndFindHidden(
            graphNodes.values(),
            camera,
            isOrtho,
            extentHeight,
        );
        const fogDensity = this._fogDensity(graphNodes.values(), camera);
        this._updateNodeVisibility(
            graphNodes.values(),
            camera,
            isOrtho,
            extentHeight,
            hiddenParentIds,
            fogDensity,
        );
        this._updateEdgeVisibility();
    }

    setZoomLevel(_level: number, threshold?: number): void {
        if (threshold !== undefined) this.detailThreshold = threshold;
        this.onPreRender(0);
    }

    getCurrentDetailThreshold(): number {
        return this.detailThreshold;
    }

    private _updateGroupsAndFindHidden(
        nodes: Iterable<Node>,
        camera: THREE.Camera,
        isOrtho: boolean,
        extentHeight: number,
    ): Set<string> {
        const hiddenParentIds = new Set<string>();
        for (const node of nodes) {
            if (node.isGroupNode) {
                node.updateLod(isOrtho ? extentHeight : camera.position.distanceTo(node.position));
                if (node.data._lastLodVisible === false) hiddenParentIds.add(node.id);
            }
        }
        return hiddenParentIds;
    }

    private _fogDensity(nodes: Iterable<Node>, camera: THREE.Camera): number {
        const strength = depthTreatment(this.sg.depth ?? 'flat').fade;
        if (strength <= 0) return 0;
        const cameraDistance = this.sg.cameraControls?.spherical.radius ?? camera.position.length();
        let minZ = Infinity;
        let maxZ = -Infinity;
        for (const node of nodes) {
            minZ = Math.min(minZ, node.position.z);
            maxZ = Math.max(maxZ, node.position.z);
        }
        return sceneFadeDensity(strength, cameraDistance, maxZ - minZ);
    }

    private _updateNodeVisibility(
        nodes: Iterable<Node>,
        camera: THREE.Camera,
        isOrtho: boolean,
        extentHeight: number,
        hiddenParentIds: Set<string>,
        fogDensity: number,
    ): void {
        for (const node of nodes) {
            const isHiddenByParent = this._isNodeHiddenByParent(node, hiddenParentIds);
            const distanceOrExtent = isOrtho
                ? extentHeight
                : camera.position.distanceTo(node.position);
            const maxDistOrExtent = isOrtho ? this.maxVisibleExtent : this.maxDistance;
            const transitionRange = isOrtho ? this.extentTransitionRange : this.transitionRange;

            const visible = !isHiddenByParent && distanceOrExtent <= maxDistOrExtent;
            const opacity = this._opacityForDistance(
                distanceOrExtent,
                maxDistOrExtent,
                transitionRange,
            );

            if (isDomSurface(node)) {
                if (node.cssObject?.visible !== visible) node.setVisibility(visible);
                if (visible) {
                    const fogOpacity = depthFade(
                        isOrtho ? camera.position.distanceTo(node.position) : distanceOrExtent,
                        fogDensity,
                    );
                    const nextOpacity = opacity * fogOpacity;
                    if (node.domElement?.style.opacity !== String(nextOpacity))
                        node.setOpacity(nextOpacity);
                    node.updateLod(distanceOrExtent);
                }
            } else if (!node.isGroupNode) {
                node.object.visible = visible;
                if (visible) node.setOpacity(opacity);
            }
        }
    }

    private _opacityForDistance(
        distanceOrExtent: number,
        maxDistOrExtent: number,
        transitionRange: number,
    ): number {
        return clamp01(
            1 -
                Math.max(0, distanceOrExtent - (maxDistOrExtent - transitionRange)) /
                    transitionRange,
        );
    }

    private _isNodeHiddenByParent(node: Node, hiddenParentIds: Set<string>): boolean {
        let currentParent = parentIdOf(node);
        while (currentParent) {
            if (hiddenParentIds.has(currentParent)) return true;
            const parentNode = this.sg?.graph.nodes.get(currentParent);
            currentParent = parentIdOf(parentNode);
        }
        return false;
    }

    private _updateEdgeVisibility(): void {
        for (const [, edge] of this.sg!.graph.edges) {
            if (!edge.object) continue;
            edge.object.visible =
                !edge.suppressLine &&
                !isHiddenEdgeEnd(edge.source) &&
                !isHiddenEdgeEnd(edge.target);
        }
    }
}
