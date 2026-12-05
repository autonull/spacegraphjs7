import type { NodeID } from '@spacegraphjs/spacegraph-model';
import type { CameraController, CameraState } from '@spacegraphjs/spacegraph-camera';
import type { RenderNode, RenderEdge } from '@spacegraphjs/renderer';

// ============================================================================
// Types
// ============================================================================

/** Node representation types at different LOD levels. */
export type NodeRep =
    | { type: 'full'; detail: number }
    | { type: 'billboard'; texture: string }
    | { type: 'point'; size: number }
    | { type: 'cluster'; radius: number }
    | { type: 'hidden' };

/** Edge representation types at different LOD levels. */
export type EdgeRep =
    | { type: 'full'; detail: number }
    | { type: 'straight'; thickness: number }
    | { type: 'bundled'; threshold: number }
    | { type: 'hidden' };

/** LOD level definition. */
export interface LODLevel {
    index: number;
    name: string;
    minDistance: number;
    maxDistance: number;
    minScreenSize: number;
    maxScreenSize: number;
    nodeRepresentation: NodeRep;
    edgeRepresentation: EdgeRep;
    maxNodes: number;
    useInstancing: boolean;
    cullFrustum: boolean;
}

/** LOD system interface. */
export interface LODSystem {
    levels: LODLevel[];
    currentLevel: number;
    autoSwitch: boolean;

    setLevel(level: number): void;
    setLevelByDistance(dist: number): void;
    setLevelByScreenSize(px: number): void;
    setNodeLOD(nodeId: NodeID, level: number): void;
    getNodeLOD(nodeId: NodeID): number;
    getLevel(index: number): LODLevel | undefined;
    addLevel(level: LODLevel): void;
    removeLevel(index: number): void;

    // Events
    onChange: (callback: (oldLevel: number, newLevel: number) => void) => () => void;
}

/** LOD system configuration. */
export interface LODConfig {
    levels?: LODLevel[];
    autoSwitch?: boolean;
}

/** Auto-LOD interface. */
export interface AutoLOD {
    camera: CameraController;
    lod: LODSystem;
    interval: number;

    calculateScreenSize(node: RenderNode): number;
    shouldUpdate(): boolean;
    update(): void;
    start(): void;
    stop(): void;
    onLevelChange: (callback: (old: number, next: number) => void) => () => void;
}

/** Auto-LOD configuration. */
export interface AutoLODConfig {
    camera: CameraController;
    lod: LODSystem;
    nodes: () => RenderNode[];
    interval?: number;
    viewportWidth?: number;
    viewportHeight?: number;
}

// ============================================================================
// Default LOD Levels
// ============================================================================

/** Create default LOD levels (5 levels from full detail to hidden). */
export function createDefaultLODLevels(): LODLevel[] {
    return [
        {
            index: 0,
            name: 'full',
            minDistance: 0,
            maxDistance: 50,
            minScreenSize: 100,
            maxScreenSize: Infinity,
            nodeRepresentation: { type: 'full', detail: 1 },
            edgeRepresentation: { type: 'full', detail: 1 },
            maxNodes: 100,
            useInstancing: false,
            cullFrustum: true,
        },
        {
            index: 1,
            name: 'reduced',
            minDistance: 50,
            maxDistance: 150,
            minScreenSize: 40,
            maxScreenSize: 100,
            nodeRepresentation: { type: 'full', detail: 0.5 },
            edgeRepresentation: { type: 'straight', thickness: 1 },
            maxNodes: 1000,
            useInstancing: true,
            cullFrustum: true,
        },
        {
            index: 2,
            name: 'billboard',
            minDistance: 150,
            maxDistance: 400,
            minScreenSize: 10,
            maxScreenSize: 40,
            nodeRepresentation: { type: 'billboard', texture: 'default' },
            edgeRepresentation: { type: 'straight', thickness: 0.5 },
            maxNodes: 5000,
            useInstancing: true,
            cullFrustum: true,
        },
        {
            index: 3,
            name: 'point',
            minDistance: 400,
            maxDistance: 1000,
            minScreenSize: 2,
            maxScreenSize: 10,
            nodeRepresentation: { type: 'point', size: 2 },
            edgeRepresentation: { type: 'bundled', threshold: 100 },
            maxNodes: 20000,
            useInstancing: true,
            cullFrustum: false,
        },
        {
            index: 4,
            name: 'hidden',
            minDistance: 1000,
            maxDistance: Infinity,
            minScreenSize: 0,
            maxScreenSize: 2,
            nodeRepresentation: { type: 'hidden' },
            edgeRepresentation: { type: 'hidden' },
            maxNodes: 100000,
            useInstancing: true,
            cullFrustum: false,
        },
    ];
}

// ============================================================================
// LOD System Implementation
// ============================================================================

/** Create an LOD system. */
export function createLODSystem(config: LODConfig = {}): LODSystem {
    let levels = [...(config.levels ?? createDefaultLODLevels())];
    let currentLevel = 0;
    const autoSwitch = config.autoSwitch ?? true;
    const nodeLevels = new Map<NodeID, number>();
    const listeners = new Set<(oldLevel: number, newLevel: number) => void>();

    const setLevel = (level: number) => {
        const clamped = Math.max(0, Math.min(levels.length - 1, Math.floor(level)));
        if (clamped !== currentLevel) {
            const oldLevel = currentLevel;
            currentLevel = clamped;
            for (const listener of listeners) {
                try {
                    listener(oldLevel, currentLevel);
                } catch {
                    // Ignore listener errors
                }
            }
        }
    };

    return {
        get levels() { return [...levels]; },
        set levels(newLevels: LODLevel[]) { levels = [...newLevels]; },

        get currentLevel() { return currentLevel; },
        set currentLevel(level: number) { setLevel(level); },

        get autoSwitch() { return autoSwitch; },

        setLevel,

        setLevelByDistance(dist: number) {
            for (const level of levels) {
                if (dist >= level.minDistance && dist < level.maxDistance) {
                    setLevel(level.index);
                    return;
                }
            }
            // Clamp to nearest
            setLevel(dist < levels[0].minDistance ? levels[0].index : levels[levels.length - 1].index);
        },

        setLevelByScreenSize(px: number) {
            for (const level of levels) {
                if (px >= level.minScreenSize && px < level.maxScreenSize) {
                    setLevel(level.index);
                    return;
                }
            }
            setLevel(px < levels[0].minScreenSize ? levels[0].index : levels[levels.length - 1].index);
        },

        setNodeLOD(nodeId: NodeID, level: number) {
            nodeLevels.set(nodeId, level);
        },

        getNodeLOD(nodeId: NodeID) {
            return nodeLevels.get(nodeId) ?? currentLevel;
        },

        getLevel(index: number) {
            return levels.find(l => l.index === index);
        },

        addLevel(level: LODLevel) {
            levels.push(level);
            levels.sort((a, b) => a.index - b.index);
        },

        removeLevel(index: number) {
            levels = levels.filter(l => l.index !== index);
        },

        onChange(callback: (oldLevel: number, newLevel: number) => void) {
            listeners.add(callback);
            return () => listeners.delete(callback);
        },
    };
}

// ============================================================================
// Auto-LOD Implementation
// ============================================================================

/** Create an auto-LOD controller. */
export function createAutoLOD(config: AutoLODConfig): AutoLOD {
    const { camera, lod, nodes, viewportWidth = 800, viewportHeight = 600 } = config;
    let interval = config.interval ?? 100;
    let lastUpdateTime = 0;
    let running = false;
    let timer: ReturnType<typeof setInterval> | null = null;

    const listeners = new Set<(old: number, next: number) => void>();

    const notifyLevelChange = (oldLevel: number, newLevel: number) => {
        for (const listener of listeners) {
            try {
                listener(oldLevel, newLevel);
            } catch {
                // Ignore listener errors
            }
        }
    };

    // Listen to LOD changes
    lod.onChange((oldLevel, newLevel) => notifyLevelChange(oldLevel, newLevel));

    const autoLOD: AutoLOD = {
        camera,
        lod,
        get interval() { return interval; },
        set interval(value: number) { interval = Math.max(0, value); },

        calculateScreenSize(node: RenderNode): number {
            const state = camera.getState();
            const pos = Array.isArray(node.position) ? node.position : [0, 0, 0];
            const dx = pos[0] - state.position.x;
            const dy = pos[1] - state.position.y;
            const dz = pos[2] - state.position.z;
            const distance = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;

            // Approximate screen size: size / distance * focal length
            const nodeSize = Array.isArray(node.size) ? node.size[0] : 1;
            const focalLength = viewportHeight / (2 * Math.tan(state.fov / 2));
            return (nodeSize / distance) * focalLength;
        },

        shouldUpdate(): boolean {
            if (!lod.autoSwitch) return false;
            return Date.now() - lastUpdateTime >= interval;
        },

        update() {
            if (!lod.autoSwitch) return;
            lastUpdateTime = Date.now();

            const nodeList = nodes();
            if (nodeList.length === 0) return;

            // Calculate average distance to camera
            const state: CameraState = camera.getState();
            let totalDistance = 0;
            for (const node of nodeList) {
                const pos = Array.isArray(node.position) ? node.position : [0, 0, 0];
                const dx = pos[0] - state.position.x;
                const dy = pos[1] - state.position.y;
                const dz = pos[2] - state.position.z;
                totalDistance += Math.sqrt(dx * dx + dy * dy + dz * dz);
            }
            const avgDistance = totalDistance / nodeList.length;

            // Choose level based on node count and average distance
            const level = lod.currentLevel;
            const currentLevelDef = lod.getLevel(level);
            if (currentLevelDef && nodeList.length > currentLevelDef.maxNodes) {
                lod.setLevel(level + 1);
            } else {
                lod.setLevelByDistance(avgDistance);
            }
        },

        start() {
            if (running) return;
            running = true;
            timer = setInterval(() => autoLOD.update(), interval);
        },

        stop() {
            if (!running) return;
            running = false;
            if (timer !== null) {
                clearInterval(timer);
                timer = null;
            }
        },

        onLevelChange(callback: (old: number, next: number) => void) {
            listeners.add(callback);
            return () => listeners.delete(callback);
        },
    };

    return autoLOD;
}

// ============================================================================
// LOD Utilities
// ============================================================================

/** Select representation for a level. */
export function getNodeRepresentation(level: LODLevel): NodeRep {
    return level.nodeRepresentation;
}

/** Select edge representation for a level. */
export function getEdgeRepresentation(level: LODLevel): EdgeRep {
    return level.edgeRepresentation;
}

/** Check if a level should use instancing. */
export function shouldUseInstancing(level: LODLevel): boolean {
    return level.useInstancing;
}

/** Check if a level should cull frustum. */
export function shouldCullFrustum(level: LODLevel): boolean {
    return level.cullFrustum;
}

/** Compute LOD level from distance using custom levels. */
export function computeLODFromDistance(
    distance: number,
    levels: LODLevel[],
): number {
    for (const level of levels) {
        if (distance >= level.minDistance && distance < level.maxDistance) {
            return level.index;
        }
    }
    return distance < levels[0].minDistance ? levels[0].index : levels[levels.length - 1].index;
}

/** Compute LOD level from screen size using custom levels. */
export function computeLODFromScreenSize(
    screenSize: number,
    levels: LODLevel[],
): number {
    for (const level of levels) {
        if (screenSize >= level.minScreenSize && screenSize < level.maxScreenSize) {
            return level.index;
        }
    }
    return screenSize < levels[0].minScreenSize ? levels[0].index : levels[levels.length - 1].index;
}

// ============================================================================
// Export Types
// ============================================================================

export type {
    NodeID,
    RenderNode,
    RenderEdge,
};