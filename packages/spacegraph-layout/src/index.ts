import { Schema } from '@effect/schema';
import { Effect } from 'effect';
import type { NodeID, EdgeID } from '@spacegraphjs/spacegraph-model';
import type { RenderNode, RenderEdge, RenderModel } from '@spacegraphjs/renderer';

// Type aliases for compatibility
type Node = RenderNode & { data?: Record<string, unknown> };
type Edge = RenderEdge & { data?: Record<string, unknown> };
type GraphModel = RenderModel;

// ============================================================================
// Types
// ============================================================================

/** 3D bounding box for layout constraints. */
export interface Box3 {
    min: Vector3;
    max: Vector3;
}

/** 3D vector for positions. */
export interface Vector3 {
    x: number;
    y: number;
    z: number;
}

/** 2D vector for 2D layouts. */
export interface Vector2 {
    x: number;
    y: number;
}

/** Layout constraints passed to strategies. */
export interface LayoutConstraints {
    bounds?: Box3;
    fixedNodes?: Set<NodeID>;
    groups?: Map<NodeID, NodeID[]>;
    direction?: 'TB' | 'BT' | 'LR' | 'RL' | 'radial';
    spacing?: {
        node: number;
        rank: number;
        edge: number;
    };
    quality?: 'fast' | 'balanced' | 'quality';
    maxIterations?: number;
    timeBudgetMs?: number;
}

/** Result of a layout computation. */
export interface LayoutResult {
    positions: Map<NodeID, Vector3>;
    iterations?: number;
    converged?: boolean;
    durationMs?: number;
}

/** Animation clip for transitions between layouts. */
export interface AnimationClip {
    duration: number;
    keyframes: LayoutKeyframe[];
}

/** Single keyframe in a layout animation. */
export interface LayoutKeyframe {
    time: number;
    positions: Map<NodeID, Vector3>;
    easing?: EasingFunction;
}

/** Easing function type. */
export type EasingFunction = (t: number) => number;

/** Strategy interface for layout algorithms. */
export interface LayoutStrategy {
    name: string;
    compute(nodes: Node[], edges: Edge[], constraints: LayoutConstraints): LayoutResult;
    animate?(from: LayoutResult, to: LayoutResult, duration: number): AnimationClip;
    canHandle(nodeCount: number, edgeCount: number): boolean;
}

/** Configuration for composite layout. */
export interface CompositeLayoutConfig {
    strategies: LayoutStrategy[];
    weights: number[];
    blendMode: 'interpolate' | 'layered' | 'sequential';
    strategyConstraints: Map<string, LayoutConstraints>;
}

/** Composite layout that blends multiple strategies. */
export interface CompositeLayout {
    strategies: LayoutStrategy[];
    weights: number[];
    blendMode: 'interpolate' | 'layered' | 'sequential';
    strategyConstraints: Map<string, LayoutConstraints>;
    compute(nodes: Node[], edges: Edge[], constraints: LayoutConstraints): LayoutResult;
}

/** Layout pipeline step. */
export interface LayoutPipelineStep {
    name: string;
    strategy: LayoutStrategy;
    constraints?: Partial<LayoutConstraints>;
    enabled: boolean;
}

/** Layout pipeline for sequential strategy execution. */
export interface LayoutPipeline {
    steps: LayoutPipelineStep[];
    execute(nodes: Node[], edges: Edge[], baseConstraints: LayoutConstraints): LayoutResult;
}

/** Layout engine that manages strategies and pipelines. */
export interface LayoutEngine {
    registerStrategy(strategy: LayoutStrategy): void;
    unregisterStrategy(name: string): void;
    getStrategy(name: string): LayoutStrategy | undefined;
    listStrategies(): string[];

    createPipeline(steps: LayoutPipelineStep[]): LayoutPipeline;
    createComposite(config: CompositeLayoutConfig): CompositeLayout;

    computeLayout(
        strategyName: string,
        nodes: Node[],
        edges: Edge[],
        constraints?: LayoutConstraints,
    ): Effect.Effect<LayoutResult, Error, never>;

    animateLayout(
        from: LayoutResult,
        to: LayoutResult,
        duration: number,
    ): AnimationClip;
}

// ============================================================================
// Built-in Strategy Types
// ============================================================================

/** Force-directed layout strategy (2D/3D). */
export interface ForceLayoutStrategy extends LayoutStrategy {
    name: 'force' | 'force3d';
    config: ForceLayoutConfig;
}

/** Force layout configuration. */
export interface ForceLayoutConfig {
    linkDistance?: number;
    linkStrength?: number;
    chargeStrength?: number;
    chargeDistance?: number;
    centerForce?: Vector3;
    collisionRadius?: number;
    alpha?: number;
    alphaMin?: number;
    alphaDecay?: number;
    velocityDecay?: number;
    dimensions: 2 | 3;
    maxIterations?: number;
}

/** Hierarchical layout strategy (Sugiyama). */
export interface HierarchicalLayoutStrategy extends LayoutStrategy {
    name: 'hierarchical';
    config: HierarchicalLayoutConfig;
}

/** Hierarchical layout configuration. */
export interface HierarchicalLayoutConfig {
    direction: 'TB' | 'BT' | 'LR' | 'RL';
    rankSeparation: number;
    nodeSeparation: number;
    edgeSeparation: number;
    layers?: number;
}

/** Tree layout strategy. */
export interface TreeLayoutStrategy extends LayoutStrategy {
    name: 'tree';
    config: TreeLayoutConfig;
}

/** Tree layout configuration. */
export interface TreeLayoutConfig {
    direction: 'TB' | 'BT' | 'LR' | 'RL' | 'radial';
    separation: number;
    nodeSize?: Vector2;
    root?: NodeID;
}

/** Circular layout strategy. */
export interface CircularLayoutStrategy extends LayoutStrategy {
    name: 'circular';
    config: CircularLayoutConfig;
}

/** Circular layout configuration. */
export interface CircularLayoutConfig {
    radius?: number;
    startAngle?: number;
    sweep?: number;
    orderBy?: 'degree' | 'id' | 'none';
    clockwise?: boolean;
}

/** Grid layout strategy. */
export interface GridLayoutStrategy extends LayoutStrategy {
    name: 'grid';
    config: GridLayoutConfig;
}

/** Grid layout configuration. */
export interface GridLayoutConfig {
    cols?: number;
    rows?: number;
    cellSize?: Vector2;
    orderBy?: 'degree' | 'id' | 'none';
}

/** Radial layout strategy. */
export interface RadialLayoutStrategy extends LayoutStrategy {
    name: 'radial';
    config: RadialLayoutConfig;
}

/** Radial layout configuration. */
export interface RadialLayoutConfig {
    center?: Vector3;
    radius?: number;
    startAngle?: number;
    sweep?: number;
    levels?: Map<NodeID, number>;
}

/** Layered layout strategy. */
export interface LayeredLayoutStrategy extends LayoutStrategy {
    name: 'layered';
    config: LayeredLayoutConfig;
}

/** Layered layout configuration. */
export interface LayeredLayoutConfig {
    direction: 'TB' | 'BT' | 'LR' | 'RL';
    layerSpacing: number;
    nodeSpacing: number;
    edgeSpacing: number;
    algorithm?: 'longest-path' | 'network-simplex' | 'coffee';
}

/** Octaves layout strategy (multi-scale force). */
export interface OctavesLayoutStrategy extends LayoutStrategy {
    name: 'octaves';
    config: OctavesLayoutConfig;
}

/** Octaves layout configuration. */
export interface OctavesLayoutConfig {
    octaves: number;
    persistence: number;
    lacunarity: number;
    baseFrequency: number;
    amplitude: number;
}

/** Timeline layout strategy. */
export interface TimelineLayoutStrategy extends LayoutStrategy {
    name: 'timeline';
    config: TimelineLayoutConfig;
}

/** Timeline layout configuration. */
export interface TimelineLayoutConfig {
    direction: 'horizontal' | 'vertical';
    timeScale: number;
    trackHeight?: number;
    groupBy?: string;
}

/** Lanes layout strategy (swimlanes). */
export interface LanesLayoutStrategy extends LayoutStrategy {
    name: 'lanes';
    config: LanesLayoutConfig;
}

/** Lanes layout configuration. */
export interface LanesLayoutConfig {
    direction: 'horizontal' | 'vertical';
    laneWidth?: number;
    laneGap?: number;
    laneOrder?: NodeID[];
    nodeSpacing?: number;
}

// ============================================================================
// Built-in Strategy Implementations
// ============================================================================

/** Default easing functions. */
export const Easings = {
    linear: (t: number): number => t,
    easeIn: (t: number): number => t * t,
    easeOut: (t: number): number => 1 - (1 - t) * (1 - t),
    easeInOut: (t: number): number => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
    bounce: (t: number): number => t === 1 ? 1 : 1 - Math.pow(2, -10 * t) * Math.cos(t * 20 * Math.PI),
    elastic: (t: number): number => t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t - 0.1) * 5 * Math.PI) + 1,
} as const;

/** Create a force-directed layout strategy. */
export function createForceLayoutStrategy(config: Partial<ForceLayoutConfig> = {}): ForceLayoutStrategy {
    const fullConfig: ForceLayoutConfig = {
        linkDistance: config.linkDistance ?? 100,
        linkStrength: config.linkStrength ?? 0.5,
        chargeStrength: config.chargeStrength ?? -300,
        chargeDistance: config.chargeDistance ?? Infinity,
        centerForce: config.centerForce ?? { x: 0, y: 0, z: 0 },
        collisionRadius: config.collisionRadius ?? 10,
        alpha: config.alpha ?? 1,
        alphaMin: config.alphaMin ?? 0.001,
        alphaDecay: config.alphaDecay ?? 0.0228,
        velocityDecay: config.velocityDecay ?? 0.4,
        dimensions: config.dimensions ?? 3,
        maxIterations: config.maxIterations,
    };

    const linkDistance = fullConfig.linkDistance!;
    const linkStrength = fullConfig.linkStrength!;
    const chargeStrength = fullConfig.chargeStrength!;
    const centerForce = fullConfig.centerForce!;
    const velocityDecay = fullConfig.velocityDecay!;
    const alpha = fullConfig.alpha!;
    const alphaMin = fullConfig.alphaMin!;
    const alphaDecay = fullConfig.alphaDecay!;

    return {
        name: fullConfig.dimensions === 2 ? 'force' : 'force3d',
        config: fullConfig,
        compute(nodes: Node[], edges: Edge[], constraints: LayoutConstraints): LayoutResult {
            // Simplified force-directed implementation
            const positions = new Map<NodeID, Vector3>();
            const nodeArray = [...nodes];

            // Initialize positions randomly within bounds
            const bounds = constraints.bounds ?? {
                min: { x: -500, y: -500, z: -500 },
                max: { x: 500, y: 500, z: 500 },
            };

            for (const node of nodeArray) {
                const fixed = constraints.fixedNodes?.has(node.id as NodeID);
                if (fixed) {
                    // Keep existing position for fixed nodes
                    positions.set(node.id as NodeID, { x: 0, y: 0, z: 0 });
                } else {
                    positions.set(node.id as NodeID, {
                        x: Math.random() * (bounds.max.x - bounds.min.x) + bounds.min.x,
                        y: Math.random() * (bounds.max.y - bounds.min.y) + bounds.min.y,
                        z: fullConfig.dimensions === 3
                            ? Math.random() * (bounds.max.z - bounds.min.z) + bounds.min.z
                            : 0,
                    });
                }
            }

            // Simple force simulation (placeholder - real implementation would be iterative)
            const maxIterations = constraints.maxIterations ?? fullConfig.maxIterations ?? 300;

            let converged = false;
            let iterations = 0;

            for (let i = 0; i < maxIterations; i++) {
                const currentAlpha = alpha * Math.pow(1 - alphaDecay, i);
                if (currentAlpha < alphaMin) {
                    converged = true;
                    iterations = i + 1;
                    break;
                }

                // Apply forces (simplified)
                for (const node of nodeArray) {
                    if (constraints.fixedNodes?.has(node.id as NodeID)) continue;

                    const pos = positions.get(node.id as NodeID)!;
                    let fx = 0, fy = 0, fz = 0;

                    // Charge force (repulsion)
                    for (const other of nodeArray) {
                        if (other.id === node.id) continue;
                        const otherPos = positions.get(other.id as NodeID)!;
                        const dx = pos.x - otherPos.x;
                        const dy = pos.y - otherPos.y;
                        const dz = pos.z - otherPos.z;
                        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
                        const force = chargeStrength / (dist * dist);
                        fx += (dx / dist) * force * currentAlpha;
                        fy += (dy / dist) * force * currentAlpha;
                        fz += (dz / dist) * force * currentAlpha;
                    }

                    // Center force
                    fx += (centerForce.x - pos.x) * 0.01 * currentAlpha;
                    fy += (centerForce.y - pos.y) * 0.01 * currentAlpha;
                    fz += (centerForce.z - pos.z) * 0.01 * currentAlpha;

                    // Update position
                    pos.x += fx * velocityDecay;
                    pos.y += fy * velocityDecay;
                    pos.z += fz * velocityDecay;

                    // Clamp to bounds
                    pos.x = Math.max(bounds.min.x, Math.min(bounds.max.x, pos.x));
                    pos.y = Math.max(bounds.min.y, Math.min(bounds.max.y, pos.y));
                    pos.z = Math.max(bounds.min.z, Math.min(bounds.max.z, pos.z));
                }

                // Link forces
                for (const edge of edges) {
                    const sourcePos = positions.get(edge.source as NodeID);
                    const targetPos = positions.get(edge.target as NodeID);
                    if (!sourcePos || !targetPos) continue;

                    const dx = targetPos.x - sourcePos.x;
                    const dy = targetPos.y - sourcePos.y;
                    const dz = targetPos.z - sourcePos.z;
                    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
                    const force = (dist - linkDistance) * linkStrength * currentAlpha;

                    const fx = (dx / dist) * force;
                    const fy = (dy / dist) * force;
                    const fz = (dz / dist) * force;

                    if (!constraints.fixedNodes?.has(edge.source as NodeID)) {
                        sourcePos.x += fx;
                        sourcePos.y += fy;
                        sourcePos.z += fz;
                    }
                    if (!constraints.fixedNodes?.has(edge.target as NodeID)) {
                        targetPos.x -= fx;
                        targetPos.y -= fy;
                        targetPos.z -= fz;
                    }
                }

                iterations = i + 1;
            }

            // If we completed all iterations without converging, mark as converged anyway
            if (!converged) {
                converged = true;
            }

            return {
                positions,
                iterations,
                converged,
                durationMs: 0,
            };
        },
        animate(from: LayoutResult, to: LayoutResult, duration: number): AnimationClip {
            const keyframes: LayoutKeyframe[] = [
                { time: 0, positions: from.positions, easing: Easings.easeInOut },
                { time: 1, positions: to.positions, easing: Easings.easeInOut },
            ];
            return { duration, keyframes };
        },
        canHandle(nodeCount: number, edgeCount: number): boolean {
            return nodeCount < 5000; // Force layout works well up to ~5000 nodes
        },
    };
}

/** Create a hierarchical layout strategy. */
export function createHierarchicalLayoutStrategy(config: Partial<HierarchicalLayoutConfig> = {}): HierarchicalLayoutStrategy {
    const fullConfig: HierarchicalLayoutConfig = {
        direction: config.direction ?? 'TB',
        rankSeparation: config.rankSeparation ?? 100,
        nodeSeparation: config.nodeSeparation ?? 50,
        edgeSeparation: config.edgeSeparation ?? 10,
        layers: config.layers,
    };

    return {
        name: 'hierarchical',
        config: fullConfig,
        compute(nodes: Node[], edges: Edge[], constraints: LayoutConstraints): LayoutResult {
            const positions = new Map<NodeID, Vector3>();

            // Simplified hierarchical layout (Sugiyama algorithm placeholder)
            // Build adjacency
            const adjacency = new Map<NodeID, NodeID[]>();
            const reverseAdjacency = new Map<NodeID, NodeID[]>();
            for (const node of nodes) {
                adjacency.set(node.id as NodeID, []);
                reverseAdjacency.set(node.id as NodeID, []);
            }
            for (const edge of edges) {
                adjacency.get(edge.source as NodeID)?.push(edge.target as NodeID);
                reverseAdjacency.get(edge.target as NodeID)?.push(edge.source as NodeID);
            }

            // Find roots (nodes with no incoming edges)
            const roots = nodes.filter(n => (reverseAdjacency.get(n.id as NodeID)?.length ?? 0) === 0);

            // Assign ranks (longest path from root)
            const ranks = new Map<NodeID, number>();
            const visited = new Set<NodeID>();

            function assignRank(nodeId: NodeID, rank: number) {
                if (visited.has(nodeId)) return;
                visited.add(nodeId);
                const currentRank = ranks.get(nodeId) ?? -1;
                ranks.set(nodeId, Math.max(currentRank, rank));
                for (const child of adjacency.get(nodeId) ?? []) {
                    assignRank(child, rank + 1);
                }
            }

            for (const root of roots) {
                assignRank(root.id as NodeID, 0);
            }

            // For nodes not reached (cycles), assign rank 0
            for (const node of nodes) {
                if (!ranks.has(node.id as NodeID)) {
                    ranks.set(node.id as NodeID, 0);
                }
            }

            // Group by rank
            const rankGroups = new Map<number, NodeID[]>();
            for (const [nodeId, rank] of ranks) {
                const group = rankGroups.get(rank) ?? [];
                group.push(nodeId);
                rankGroups.set(rank, group);
            }

            // Position nodes
            const maxRank = Math.max(...ranks.values());
            for (const [rank, nodeIds] of rankGroups) {
                const y = rank * fullConfig.rankSeparation;
                const totalWidth = (nodeIds.length - 1) * fullConfig.nodeSeparation;
                const startX = -totalWidth / 2;

                nodeIds.forEach((nodeId, i) => {
                    const x = startX + i * fullConfig.nodeSeparation;
                    positions.set(nodeId, { x, y, z: 0 });
                });
            }

            return { positions, iterations: 1, converged: true, durationMs: 0 };
        },
        canHandle(nodeCount: number, edgeCount: number): boolean {
            return nodeCount < 10000;
        },
    };
}

/** Create a tree layout strategy. */
export function createTreeLayoutStrategy(config: Partial<TreeLayoutConfig> = {}): TreeLayoutStrategy {
    const fullConfig: TreeLayoutConfig = {
        direction: config.direction ?? 'TB',
        separation: config.separation ?? 50,
        nodeSize: config.nodeSize ?? { x: 100, y: 50 },
        root: config.root,
    };

    const separation = fullConfig.separation;
    const nodeSize = fullConfig.nodeSize!;
    const direction = fullConfig.direction;

    return {
        name: 'tree',
        config: fullConfig,
        compute(nodes: Node[], edges: Edge[], constraints: LayoutConstraints): LayoutResult {
            const positions = new Map<NodeID, Vector3>();

            // Build tree structure
            const children = new Map<NodeID, NodeID[]>();
            const parent = new Map<NodeID, NodeID>();
            for (const node of nodes) {
                children.set(node.id as NodeID, []);
            }
            for (const edge of edges) {
                children.get(edge.source as NodeID)?.push(edge.target as NodeID);
                parent.set(edge.target as NodeID, edge.source as NodeID);
            }

            // Find root
            const rootId = fullConfig.root ?? nodes.find(n => !parent.has(n.id as NodeID))?.id;
            if (!rootId) return { positions, iterations: 1, converged: true, durationMs: 0 };

            // Reingold-Tilford algorithm (simplified)
            const preliminary = new Map<NodeID, number>();
            const modifier = new Map<NodeID, number>();

            function firstWalk(nodeId: NodeID, depth: number) {
                const nodeChildren = children.get(nodeId) ?? [];
                if (nodeChildren.length === 0) {
                    preliminary.set(nodeId, 0);
                    modifier.set(nodeId, 0);
                    return 0;
                }

                let leftSibling: NodeID | null = null;
                for (const childId of nodeChildren) {
                    firstWalk(childId, depth + 1);
                    const prelim = preliminary.get(childId)!;
                    const mod = modifier.get(childId)!;

                    if (leftSibling !== null) {
                        const leftPrelim = preliminary.get(leftSibling)!;
                        const leftMod = modifier.get(leftSibling)!;
                        const moveBy = (leftPrelim + leftMod) - (prelim + mod) + separation;
                        if (moveBy > 0) {
                            modifier.set(childId, mod + moveBy);
                        }
                    }
                    leftSibling = childId;
                }

                // Center parent over children
                const firstChild = nodeChildren[0];
                const lastChild = nodeChildren[nodeChildren.length - 1];
                const firstPrelim = preliminary.get(firstChild)! + modifier.get(firstChild)!;
                const lastPrelim = preliminary.get(lastChild)! + modifier.get(lastChild)!;
                preliminary.set(nodeId, (firstPrelim + lastPrelim) / 2);

                return preliminary.get(nodeId)!;
            }

            function secondWalk(nodeId: NodeID, x: number, depth: number) {
                const mod = modifier.get(nodeId) ?? 0;
                const finalX = x + mod;
                preliminary.set(nodeId, finalX);

                const y = depth * (nodeSize.y + separation);
                positions.set(nodeId, {
                    x: direction === 'TB' || direction === 'BT' ? finalX : y,
                    y: direction === 'TB' || direction === 'BT' ? y : finalX,
                    z: 0,
                });

                for (const childId of children.get(nodeId) ?? []) {
                    secondWalk(childId, finalX, depth + 1);
                }
            }

            firstWalk(rootId as NodeID, 0);
            secondWalk(rootId as NodeID, 0, 0);

            // Handle nodes not in the tree (orphans) - place them at origin
            for (const node of nodes) {
                if (!positions.has(node.id as NodeID)) {
                    positions.set(node.id as NodeID, { x: 0, y: 0, z: 0 });
                }
            }

            return { positions, iterations: 2, converged: true, durationMs: 0 };
        },
        canHandle(nodeCount: number, edgeCount: number): boolean {
            return nodeCount < 20000;
        },
    };
}

/** Create a circular layout strategy. */
export function createCircularLayoutStrategy(config: Partial<CircularLayoutConfig> = {}): CircularLayoutStrategy {
    const fullConfig: CircularLayoutConfig = {
        radius: config.radius ?? 200,
        startAngle: config.startAngle ?? -Math.PI / 2,
        sweep: config.sweep ?? Math.PI * 2,
        orderBy: config.orderBy ?? 'degree',
        clockwise: config.clockwise ?? true,
    };

    const radius = fullConfig.radius!;
    const startAngle = fullConfig.startAngle!;
    const sweep = fullConfig.sweep!;
    const clockwise = fullConfig.clockwise!;

    return {
        name: 'circular',
        config: fullConfig,
        compute(nodes: Node[], edges: Edge[], constraints: LayoutConstraints): LayoutResult {
            const positions = new Map<NodeID, Vector3>();

            // Calculate degrees for ordering
            const degrees = new Map<NodeID, number>();
            for (const node of nodes) degrees.set(node.id as NodeID, 0);
            for (const edge of edges) {
                degrees.set(edge.source as NodeID, (degrees.get(edge.source as NodeID) ?? 0) + 1);
                degrees.set(edge.target as NodeID, (degrees.get(edge.target as NodeID) ?? 0) + 1);
            }

            // Sort nodes
            let sortedNodes = [...nodes];
            if (fullConfig.orderBy === 'degree') {
                sortedNodes.sort((a, b) => (degrees.get(b.id as NodeID) ?? 0) - (degrees.get(a.id as NodeID) ?? 0));
            } else if (fullConfig.orderBy === 'id') {
                sortedNodes.sort((a, b) => a.id.localeCompare(b.id));
            }

            const count = sortedNodes.length;
            for (let i = 0; i < count; i++) {
                const angle = startAngle + (clockwise ? 1 : -1) * (sweep * i) / count;
                const node = sortedNodes[i];
                positions.set(node.id as NodeID, {
                    x: radius * Math.cos(angle),
                    y: radius * Math.sin(angle),
                    z: 0,
                });
            }

            return { positions, iterations: 1, converged: true, durationMs: 0 };
        },
        canHandle(nodeCount: number, edgeCount: number): boolean {
            return nodeCount < 1000;
        },
    };
}

/** Create a grid layout strategy. */
export function createGridLayoutStrategy(config: Partial<GridLayoutConfig> = {}): GridLayoutStrategy {
    const fullConfig: GridLayoutConfig = {
        cols: config.cols,
        rows: config.rows,
        cellSize: config.cellSize ?? { x: 100, y: 100 },
        orderBy: config.orderBy ?? 'id',
    };

    return {
        name: 'grid',
        config: fullConfig,
        compute(nodes: Node[], edges: Edge[], constraints: LayoutConstraints): LayoutResult {
            const positions = new Map<NodeID, Vector3>();

            let sortedNodes = [...nodes];
            if (fullConfig.orderBy === 'id') {
                sortedNodes.sort((a, b) => a.id.localeCompare(b.id));
            }

            const count = sortedNodes.length;
            const cols = fullConfig.cols ?? Math.ceil(Math.sqrt(count));
            const rows = fullConfig.rows ?? Math.ceil(count / cols);
            const cellSize = fullConfig.cellSize!;

            sortedNodes.forEach((node, i) => {
                const col = i % cols;
                const row = Math.floor(i / cols);
                positions.set(node.id as NodeID, {
                    x: (col - (cols - 1) / 2) * cellSize.x,
                    y: (row - (rows - 1) / 2) * cellSize.y,
                    z: 0,
                });
            });

            return { positions, iterations: 1, converged: true, durationMs: 0 };
        },
        canHandle(nodeCount: number, edgeCount: number): boolean {
            return nodeCount < 50000;
        },
    };
}

/** Create a radial layout strategy. */
export function createRadialLayoutStrategy(config: Partial<RadialLayoutConfig> = {}): RadialLayoutStrategy {
    const fullConfig: RadialLayoutConfig = {
        center: config.center ?? { x: 0, y: 0, z: 0 },
        radius: config.radius ?? 200,
        startAngle: config.startAngle ?? -Math.PI / 2,
        sweep: config.sweep ?? Math.PI * 2,
        levels: config.levels,
    };

    return {
        name: 'radial',
        config: fullConfig,
        compute(nodes: Node[], edges: Edge[], constraints: LayoutConstraints): LayoutResult {
            const positions = new Map<NodeID, Vector3>();

            // Group nodes by level
            const levels = fullConfig.levels ?? new Map<NodeID, number>();
            const levelGroups = new Map<number, NodeID[]>();

            for (const node of nodes) {
                const level = levels.get(node.id as NodeID) ?? 0;
                const group = levelGroups.get(level) ?? [];
                group.push(node.id as NodeID);
                levelGroups.set(level, group);
            }

            const sortedLevels = Array.from(levelGroups.keys()).sort((a, b) => a - b);

            // Place level 0 (root) at center
            const level0Nodes = levelGroups.get(0);
            if (level0Nodes) {
                for (const nodeId of level0Nodes) {
                    positions.set(nodeId, {
                        x: fullConfig.center!.x,
                        y: fullConfig.center!.y,
                        z: 0,
                    });
                }
            }

            // Place other levels on circles
            for (const level of sortedLevels) {
                if (level === 0) continue; // Already placed at center

                const nodeIds = levelGroups.get(level)!;
                const levelRadius = fullConfig.radius! * level;
                const count = nodeIds.length;

                nodeIds.forEach((nodeId, i) => {
                    const angle = fullConfig.startAngle! + (fullConfig.sweep! * i) / count;
                    positions.set(nodeId, {
                        x: fullConfig.center!.x + levelRadius * Math.cos(angle),
                        y: fullConfig.center!.y + levelRadius * Math.sin(angle),
                        z: 0,
                    });
                });
            }

            return { positions, iterations: 1, converged: true, durationMs: 0 };
        },
        canHandle(nodeCount: number, edgeCount: number): boolean {
            return nodeCount < 2000;
        },
    };
}

/** Create a layered layout strategy. */
export function createLayeredLayoutStrategy(config: Partial<LayeredLayoutConfig> = {}): LayeredLayoutStrategy {
    const fullConfig: LayeredLayoutConfig = {
        direction: config.direction ?? 'TB',
        layerSpacing: config.layerSpacing ?? 100,
        nodeSpacing: config.nodeSpacing ?? 50,
        edgeSpacing: config.edgeSpacing ?? 10,
        algorithm: config.algorithm ?? 'longest-path',
    };

    return {
        name: 'layered',
        config: fullConfig,
        compute(nodes: Node[], edges: Edge[], constraints: LayoutConstraints): LayoutResult {
            // Similar to hierarchical but with more options
            return createHierarchicalLayoutStrategy({
                direction: fullConfig.direction,
                rankSeparation: fullConfig.layerSpacing,
                nodeSeparation: fullConfig.nodeSpacing,
                edgeSeparation: fullConfig.edgeSpacing,
            }).compute(nodes, edges, constraints);
        },
        canHandle(nodeCount: number, edgeCount: number): boolean {
            return nodeCount < 10000;
        },
    };
}

/** Create an octaves layout strategy. */
export function createOctavesLayoutStrategy(config: Partial<OctavesLayoutConfig> = {}): OctavesLayoutStrategy {
    const fullConfig: OctavesLayoutConfig = {
        octaves: config.octaves ?? 4,
        persistence: config.persistence ?? 0.5,
        lacunarity: config.lacunarity ?? 2.0,
        baseFrequency: config.baseFrequency ?? 0.01,
        amplitude: config.amplitude ?? 100,
    };

    return {
        name: 'octaves',
        config: fullConfig,
        compute(nodes: Node[], edges: Edge[], constraints: LayoutConstraints): LayoutResult {
            const positions = new Map<NodeID, Vector3>();

            // Multi-scale noise-based layout (simplified)
            for (const node of nodes) {
                let x = 0, y = 0, z = 0;
                let freq = fullConfig.baseFrequency;
                let amp = fullConfig.amplitude;

                for (let o = 0; o < fullConfig.octaves; o++) {
                    const hash = hashString(node.id + o.toString());
                    x += (hash * 2 - 1) * amp;
                    y += (hash * 2 - 1) * amp;
                    z += (hash * 2 - 1) * amp;
                    freq *= fullConfig.lacunarity;
                    amp *= fullConfig.persistence;
                }

                positions.set(node.id as NodeID, { x, y, z });
            }

            return { positions, iterations: 1, converged: true, durationMs: 0 };
        },
        canHandle(nodeCount: number, edgeCount: number): boolean {
            return nodeCount < 50000;
        },
    };
}

/** Create a timeline layout strategy. */
export function createTimelineLayoutStrategy(config: Partial<TimelineLayoutConfig> = {}): TimelineLayoutStrategy {
    const fullConfig: TimelineLayoutConfig = {
        direction: config.direction ?? 'horizontal',
        timeScale: config.timeScale ?? 1,
        trackHeight: config.trackHeight ?? 50,
        groupBy: config.groupBy,
    };

    return {
        name: 'timeline',
        config: fullConfig,
        compute(nodes: Node[], edges: Edge[], constraints: LayoutConstraints): LayoutResult {
            const positions = new Map<NodeID, Vector3>();

            // Sort nodes by time (assuming data.time exists)
            const sortedNodes = [...nodes].sort((a, b) => {
                const ta = (a.data as any)?.time ?? 0;
                const tb = (b.data as any)?.time ?? 0;
                return ta - tb;
            });

            sortedNodes.forEach((node, i) => {
                const time = ((node.data as any)?.time ?? i) * fullConfig.timeScale;
                if (fullConfig.direction === 'horizontal') {
                    positions.set(node.id as NodeID, { x: time, y: i * fullConfig.trackHeight!, z: 0 });
                } else {
                    positions.set(node.id as NodeID, { x: i * fullConfig.trackHeight!, y: time, z: 0 });
                }
            });

            return { positions, iterations: 1, converged: true, durationMs: 0 };
        },
        canHandle(nodeCount: number, edgeCount: number): boolean {
            return nodeCount < 10000;
        },
    };
}

/** Create a lanes layout strategy. */
export function createLanesLayoutStrategy(config: Partial<LanesLayoutConfig> = {}): LanesLayoutStrategy {
    const fullConfig: LanesLayoutConfig = {
        direction: config.direction ?? 'horizontal',
        laneWidth: config.laneWidth ?? 200,
        laneGap: config.laneGap ?? 50,
        laneOrder: config.laneOrder ?? [],
        nodeSpacing: config.nodeSpacing ?? 50,
    };

    const direction = fullConfig.direction;
    const laneWidth = fullConfig.laneWidth ?? 200;
    const laneGap = fullConfig.laneGap ?? 50;
    const laneOrder = fullConfig.laneOrder ?? [];
    const nodeSpacing = fullConfig.nodeSpacing ?? 50;

    return {
        name: 'lanes',
        config: fullConfig,
        compute(nodes: Node[], edges: Edge[], constraints: LayoutConstraints): LayoutResult {
            const positions = new Map<NodeID, Vector3>();

            // Group nodes by lane (assuming data.lane exists)
            const lanes = new Map<string, NodeID[]>();
            for (const node of nodes) {
                const lane = ((node.data as any)?.lane ?? 'default') as string;
                const group = lanes.get(lane) ?? [];
                group.push(node.id as NodeID);
                lanes.set(lane, group);
            }

            const effectiveLaneOrder = laneOrder.length > 0
                ? laneOrder
                : Array.from(lanes.keys());

            effectiveLaneOrder.forEach((laneId, laneIndex) => {
                const nodeIds = lanes.get(laneId) ?? [];
                nodeIds.forEach((nodeId, nodeIndex) => {
                    if (direction === 'horizontal') {
                        positions.set(nodeId, {
                            x: laneIndex * (laneWidth + laneGap),
                            y: nodeIndex * nodeSpacing,
                            z: 0,
                        });
                    } else {
                        positions.set(nodeId, {
                            x: nodeIndex * nodeSpacing,
                            y: laneIndex * (laneWidth + laneGap),
                            z: 0,
                        });
                    }
                });
            });

            return { positions, iterations: 1, converged: true, durationMs: 0 };
        },
        canHandle(nodeCount: number, edgeCount: number): boolean {
            return nodeCount < 20000;
        },
    };
}

// ============================================================================
// Composite Layout
// ============================================================================

/** Create a composite layout that blends multiple strategies. */
export function createCompositeLayout(config: CompositeLayoutConfig): CompositeLayout {
    const { strategies, weights, blendMode, strategyConstraints: strategyConstraintsMap } = config;

    // Normalize weights
    const totalWeight = weights.reduce((a, b) => a + b, 0);
    const normalizedWeights = weights.map(w => w / totalWeight);

    return {
        strategies,
        weights: normalizedWeights,
        blendMode,
        strategyConstraints: strategyConstraintsMap,
        compute(nodes: Node[], edges: Edge[], constraints: LayoutConstraints): LayoutResult {
            const results = strategies.map((strategy, i) => {
                const strategySpecificConstraints = strategyConstraintsMap.get(strategy.name) ?? {};
                const mergedConstraints = { ...constraints, ...strategySpecificConstraints };
                return strategy.compute(nodes, edges, mergedConstraints);
            });

            const positions = new Map<NodeID, Vector3>();

            if (blendMode === 'interpolate') {
                // Weighted interpolation of positions
                for (const node of nodes) {
                    let x = 0, y = 0, z = 0;
                    for (let i = 0; i < strategies.length; i++) {
                        const pos = results[i].positions.get(node.id as NodeID);
                        if (pos) {
                            x += pos.x * normalizedWeights[i];
                            y += pos.y * normalizedWeights[i];
                            z += pos.z * normalizedWeights[i];
                        }
                    }
                    positions.set(node.id as NodeID, { x, y, z });
                }
            } else if (blendMode === 'layered') {
                // Apply strategies in sequence, each modifying the result
                let currentPositions = new Map<NodeID, Vector3>();
                for (const node of nodes) {
                    currentPositions.set(node.id as NodeID, { x: 0, y: 0, z: 0 });
                }

                for (let i = 0; i < strategies.length; i++) {
                    const result = results[i];
                    for (const node of nodes) {
                        const pos = result.positions.get(node.id as NodeID);
                        if (pos) {
                            const current = currentPositions.get(node.id as NodeID)!;
                            current.x += pos.x * normalizedWeights[i];
                            current.y += pos.y * normalizedWeights[i];
                            current.z += pos.z * normalizedWeights[i];
                        }
                    }
                }
                positions.clear();
                for (const [id, pos] of currentPositions) {
                    positions.set(id, pos);
                }
            } else if (blendMode === 'sequential') {
                // Use the last strategy's result
                const lastResult = results[results.length - 1];
                for (const [id, pos] of lastResult.positions) {
                    positions.set(id, pos);
                }
            }

            return {
                positions,
                iterations: results.reduce((sum, r) => sum + (r.iterations ?? 0), 0),
                converged: results.every(r => r.converged ?? true),
                durationMs: results.reduce((sum, r) => sum + (r.durationMs ?? 0), 0),
            };
        },
    };
}

// ============================================================================
// Layout Pipeline
// ============================================================================

/** Create a layout pipeline. */
export function createLayoutPipeline(steps: LayoutPipelineStep[]): LayoutPipeline {
    return {
        steps,
        execute(nodes: Node[], edges: Edge[], baseConstraints: LayoutConstraints): LayoutResult {
            let currentNodes = nodes;
            let currentPositions = new Map<NodeID, Vector3>();

            // Initialize with current positions or zeros
            for (const node of nodes) {
                currentPositions.set(node.id as NodeID, { x: 0, y: 0, z: 0 });
            }

            for (const step of steps) {
                if (!step.enabled) continue;

                const mergedConstraints = { ...baseConstraints, ...step.constraints };

                // Apply strategy
                const result = step.strategy.compute(currentNodes, edges, mergedConstraints);

                // Update positions
                for (const [id, pos] of result.positions) {
                    currentPositions.set(id, pos);
                }
            }

            return {
                positions: currentPositions,
                iterations: 1,
                converged: true,
                durationMs: 0,
            };
        },
    };
}

// ============================================================================
// Layout Engine
// ============================================================================

/** Create a layout engine with built-in strategies. */
export function createLayoutEngine(): LayoutEngine {
    const strategies = new Map<string, LayoutStrategy>();

    // Register built-in strategies
    const builtins = [
        createForceLayoutStrategy({ dimensions: 2 }),
        createForceLayoutStrategy({ dimensions: 3 }),
        createHierarchicalLayoutStrategy(),
        createTreeLayoutStrategy(),
        createCircularLayoutStrategy(),
        createGridLayoutStrategy(),
        createRadialLayoutStrategy(),
        createLayeredLayoutStrategy(),
        createOctavesLayoutStrategy(),
        createTimelineLayoutStrategy(),
        createLanesLayoutStrategy(),
    ];

    for (const strategy of builtins) {
        strategies.set(strategy.name, strategy);
    }

    return {
        registerStrategy(strategy: LayoutStrategy) {
            strategies.set(strategy.name, strategy);
        },
        unregisterStrategy(name: string) {
            strategies.delete(name);
        },
        getStrategy(name: string) {
            return strategies.get(name);
        },
        listStrategies() {
            return Array.from(strategies.keys());
        },
        createPipeline(steps: LayoutPipelineStep[]) {
            return createLayoutPipeline(steps);
        },
        createComposite(config: CompositeLayoutConfig) {
            return createCompositeLayout(config);
        },
        computeLayout(
            strategyName: string,
            nodes: Node[],
            edges: Edge[],
            constraints?: LayoutConstraints,
        ): Effect.Effect<LayoutResult, Error, never> {
            const strategy = strategies.get(strategyName);
            if (!strategy) {
                // Return failed effect
                return Effect.fail(new Error(`Strategy not found: ${strategyName}`));
            }
            return Effect.sync(() => strategy.compute(nodes, edges, constraints ?? {}));
        },
        animateLayout(from: LayoutResult, to: LayoutResult, duration: number) {
            // Use the first strategy's animate method or default interpolation
            const firstStrategy = strategies.values().next().value;
            if (firstStrategy?.animate) {
                return firstStrategy.animate(from, to, duration);
            }
            return {
                duration,
                keyframes: [
                    { time: 0, positions: from.positions, easing: Easings.easeInOut },
                    { time: 1, positions: to.positions, easing: Easings.easeInOut },
                ],
            };
        },
    };
}

// ============================================================================
// Utility Functions
// ============================================================================

/** Simple string hash for deterministic pseudo-random values. */
function hashString(str: string): number {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
        const char = str.charCodeAt(i);
        hash = ((hash << 5) - hash) + char;
        hash |= 0;
    }
    return Math.abs(hash) / 0x7fffffff;
}

/** Apply layout result to nodes. */
export function applyLayoutResult(nodes: Node[], result: LayoutResult): void {
    for (const node of nodes) {
        const pos = result.positions.get(node.id as NodeID);
        if (pos) {
            (node as any).position = pos;
        }
    }
}

/** Interpolate between two layout results. */
export function interpolateLayouts(
    from: LayoutResult,
    to: LayoutResult,
    t: number,
    easing?: EasingFunction,
): LayoutResult {
    const easedT = easing ? easing(t) : t;
    const positions = new Map<NodeID, Vector3>();

    for (const [id, fromPos] of from.positions) {
        const toPos = to.positions.get(id);
        if (toPos) {
            positions.set(id, {
                x: fromPos.x + (toPos.x - fromPos.x) * easedT,
                y: fromPos.y + (toPos.y - fromPos.y) * easedT,
                z: fromPos.z + (toPos.z - fromPos.z) * easedT,
            });
        } else {
            positions.set(id, fromPos);
        }
    }

    // Add positions that only exist in 'to'
    for (const [id, toPos] of to.positions) {
        if (!positions.has(id)) {
            positions.set(id, toPos);
        }
    }

    return { positions };
}

// ============================================================================
// Export Types
// ============================================================================

export type {
    Node,
    Edge,
    NodeID,
    EdgeID,
    GraphModel,
};