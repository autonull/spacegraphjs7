// Base data interfaces - core shared data structures for nodes and edges

export interface BaseNodeData {
    pinned?: boolean;
    visible?: boolean;
    /** Per-node LOD override honoured by `Node.computeLOD` (and the normalised zoom band). */
    lod?: 'high' | 'medium' | 'low' | 'hidden';
    minZoom?: number;
    maxZoom?: number;

    [key: string]: unknown;
}

// Consolidated dimension properties shared by most node types
export interface NodeDimensions {
    width?: number;
    height?: number;
    depth?: number;
}

// Consolidated visual properties shared by most node types
export interface NodeVisual {
    color?: string | number;
    opacity?: number;
    transparent?: boolean;
    wireframe?: boolean;
}

/**
 * One hittable part of a node, in node-local world units: `x`/`y` are the
 * minimum corner in the node's own frame (the frame `HitResult.localPoint`
 * reports), `width`/`height` extend positive from it. Areas hit-test before
 * the node body; the last declared area at a point wins (later = on top).
 * An area may extend past the mesh: where the mesh misses, the node's
 * content plane (local z=0, front face) is tested instead, competing by
 * distance like any mesh hit. Mirrors the contract's `RenderHitArea`;
 * `act` is an opaque host verb.
 */
export interface HitArea {
    id: string;
    x: number;
    y: number;
    width: number;
    height: number;
    act?: string;
    /** Pointer affordance this area offers (`move`/`resize`/`activate`/…); the backend outlines the area (buttons) or node (gestures) in its colour. */
    affordance?: string;
    role?: string;
    ariaLabel?: string;
    tabIndex?: number;
}

// Consolidated interaction properties
export interface NodeInteraction {
    /** Whether the node answers the pointer at all. A backdrop (a band, a label) does not. */
    interactive?: boolean;
    draggable?: boolean;
    selectable?: boolean;
    focusable?: boolean;
    /** Hittable parts of the node; the winning area rides click/hover events as `areaId`. */
    hitAreas?: readonly HitArea[];
}

// All node data types share these core properties
export type CoreNodeData = BaseNodeData & NodeDimensions & NodeVisual & NodeInteraction;

export interface BaseEdgeData {
    [key: string]: unknown;
}

export interface LabelLodLevel {
    distance?: number;
    scale?: number;
    style?: string;
    min?: number;
    max?: number;
    label?: string;
}

// ============= Edge Data Types =============
export interface EdgeData extends BaseEdgeData {
    color?: number;
    gradientColors?: [string, string];
    thickness?: number;
    thicknessInstanced?: number;
    arrowhead?: boolean | 'source' | 'target' | 'both';
    arrowheadSize?: number;
    arrowheadColor?: number;
    /** World-space pullback from the endpoint so the arrow sits outside a card rather than at its centre. */
    arrowheadInset?: number;
    dashed?: boolean;
    dashScale?: number;
    dashSize?: number;
    gapSize?: number;
    label?: string;
    labelColor?: string;
    /** Background pill colour behind an edge label. */
    labelBackground?: string;
    fontSize?: number;
    /** Optional pick radius (px) for easier edge clicking. Defaults to the raycaster line threshold. */
    hitWidth?: number;
    labelLod?: LabelLodLevel[];
}
