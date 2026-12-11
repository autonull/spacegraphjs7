/**
 * `@spacegraphjs/renderer` — the renderer contract.
 *
 * Types and tiny helpers only. Zero runtime dependencies, no `three`, no `cytoscape`, no core import.
 * A host builds a `RenderModel`, a renderer adapter renders it, and the two never share library objects.
 */

/**
 * The context passed to a surface's `render` function. A host that implements `SessionSurface`
 * provides the routed session, the owning screen, and the stable transcript element.
 * Plugins type their `render(input)` as `SurfaceContext` to avoid `any`.
 */
export type SurfaceContext = {
    /** The routed session. */
    readonly session: unknown;
    /** The session screen that owns the routed session. */
    readonly screen: unknown;
    /** The transcript element, constructed once per session and kept mounted across surface switches. */
    readonly transcript: unknown;
};

export type Projection = '2d' | '3d';

/** Canonical projection values for capability manifests and host choosers. */
export const PROJECTIONS: readonly Projection[] = ['2d', '3d'];

/**
 * LE.14 — depth is a spectrum, not a 2D/3D toggle. `flat` is the orthographic baseline; `layered` and
 * `depth-stack` add depth ordering under a shallow camera; `orbit` is the free-perspective experiment.
 */
export type DepthMode = 'flat' | 'layered' | 'depth-stack' | 'orbit';

/** Canonical depth order, shallowest first; hosts render choosers in this order. */
export const DEPTH_MODES: readonly DepthMode[] = ['flat', 'layered', 'depth-stack', 'orbit'];

const MARKUP_ESCAPES: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
};

/**
 * Escapes the five markup-special characters. `apostrophe` selects the entity a context expects:
 * HTML accepts `&#39;` and `&#039;`, while XML uses `&apos;`.
 */
export function escapeHtml(value: string, apostrophe = '&#39;'): string {
    return value.replace(/[&<>"']/g, (char) => (char === "'" ? apostrophe : MARKUP_ESCAPES[char]!));
}

/** Escapes markup text for XML/SVG, where the apostrophe entity is `&apos;`. */
export const escapeXml = (value: string): string => escapeHtml(value, '&apos;');

/** Narrows an unknown value to a non-null, non-array object. */
export const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

/** Constrains a value to the inclusive range between `min` and `max`. */
export const clamp = (value: number, min: number, max: number): number =>
    Math.max(min, Math.min(value, max));

/** Constrains a value to the inclusive range 0–1. */
export const clamp01 = (value: number): number => clamp(value, 0, 1);

/** Linear interpolation between two values by factor `t`. */
export const lerp = (from: number, to: number, t: number): number => from + (to - from) * t;

/** A world→screen projector over the z=0 plane (see `GraphRenderer.projectWorld`). */
export type ProjectWorld = (
    point: readonly [number, number, number],
) => { x: number; y: number } | undefined;

/** Screen pixels per world unit along each axis; `sy` is negative when world Y grows up. */
export type PixelsPerUnit = { readonly sx: number; readonly sy: number };

/**
 * Origin + pixels-per-unit of an affine projector, probed at the origin and
 * at 100 world units along each axis. Hosts that place screen-space chrome
 * over the space read their scale and inverse from this one probe instead
 * of owning a second camera.
 */
const probeProjectWorld = (
    projectWorld: ProjectWorld,
): { origin: { x: number; y: number }; sx: number; sy: number } | undefined => {
    const origin = projectWorld([0, 0, 0]);
    const unitX = projectWorld([100, 0, 0]);
    const unitY = projectWorld([0, 100, 0]);
    if (!origin || !unitX || !unitY) return undefined;
    const sx = (unitX.x - origin.x) / 100;
    const sy = (unitY.y - origin.y) / 100;
    return sx && sy ? { origin, sx, sy } : undefined;
};

/** Screen pixels per world unit under an affine projector; undefined when it cannot project. */
export const pixelsPerUnit = (projectWorld: ProjectWorld): PixelsPerUnit | undefined => {
    const probe = probeProjectWorld(projectWorld);
    return probe && { sx: probe.sx, sy: probe.sy };
};

/** The inverse of an affine projector: a screen point → its world point. */
export const invertProjectWorld =
    (projectWorld: ProjectWorld) =>
    (x: number, y: number): { x: number; y: number } | undefined => {
        const probe = probeProjectWorld(projectWorld);
        return probe
            ? { x: (x - probe.origin.x) / probe.sx, y: (y - probe.origin.y) / probe.sy }
            : undefined;
    };

/** Parse JSON text, answering `undefined` for anything unparseable. */
export const parseJson = (value: string | null | undefined): unknown => {
    try {
        return JSON.parse(value ?? 'null');
    } catch {
        return undefined;
    }
};

/** A saved JSON value from localStorage, answering `undefined` when absent, unreadable or corrupt. */
export const storedJson = (key: string): unknown => {
    try {
        return parseJson(localStorage.getItem(key));
    } catch {
        return undefined;
    }
};

/** Write a JSON value to localStorage; persistence is a convenience, so failures stay silent. */
export const storeJson = (key: string, value: unknown): void => {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // The host still works in-session.
    }
};

/**
 * The element with `id`, throwing when absent: hosts declare their DOM
 * skeleton in HTML and fail loud at boot instead of wiring a null.
 */
export const el = <T extends HTMLElement = HTMLElement>(id: string, label = 'app'): T => {
    const node = document.getElementById(id);
    if (!node) throw new Error(`missing element #${id} (${label})`);
    return node as T;
};

/** Write text to the clipboard, answering whether it landed. */
export const copyToClipboard = (text: string): Promise<boolean> =>
    navigator.clipboard?.writeText(text).then(
        () => true,
        () => false,
    ) ?? Promise.resolve(false);

/** A world rect (x/y origin, y up) on screen: CSS-style left/top/width/height. */
export const projectWorldRect = (
    projectWorld: ProjectWorld,
    rect: {
        readonly x: number;
        readonly y: number;
        readonly width: number;
        readonly height: number;
    },
): { left: number; top: number; width: number; height: number } | undefined => {
    const topLeft = projectWorld([rect.x, rect.y + rect.height, 0]);
    const bottomRight = projectWorld([rect.x + rect.width, rect.y, 0]);
    if (!topLeft || !bottomRight) return undefined;
    return {
        left: Math.min(topLeft.x, bottomRight.x),
        top: Math.min(topLeft.y, bottomRight.y),
        width: Math.abs(bottomRight.x - topLeft.x),
        height: Math.abs(bottomRight.y - topLeft.y),
    };
};

/**
 * How the DOM cards face the camera. `plane` lays every card in the content plane, so a tilted
 * camera shears them — that shear is the perspective working, not a defect. `camera` turns them to
 * face the reader, which is what a legible tilted view needs. `auto` follows the depth treatment.
 */
export type CardFacing = 'auto' | 'plane' | 'camera';

/** Canonical card-facing values. */
export const CARD_FACINGS: readonly CardFacing[] = ['auto', 'plane', 'camera'];

/**
 * A visual channel a backend can drive from an emphasis score. Hosts decide which channels carry
 * importance; none is mandatory and a backend declares the subset it honours.
 */
export type EmphasisChannel =
    | 'size'
    | 'opacity'
    | 'lift'
    | 'glow'
    | 'edgeThickness'
    | 'labelDensity'
    | 'saturation'
    | 'motion';

/** Canonical emphasis channels, in mapping order. */
export const EMPHASIS_CHANNELS: readonly EmphasisChannel[] = [
    'size',
    'opacity',
    'lift',
    'glow',
    'edgeThickness',
    'labelDensity',
    'saturation',
    'motion',
];

export type NodeStatus = 'neutral' | 'pending' | 'running' | 'success' | 'warning' | 'error';

/**
 * Interaction affordances a node offers to the pointer hovering it, most
 * preferred first. Hosts render hover chrome (e.g. the core meta-widget
 * frame) tinted by the first affordance; renderers that cannot frame
 * affordances ignore the field. `select` = click to activate/expand,
 * `zoom` = gesture zooms toward it, `move` = drag repositions it,
 * `resize` = corner drag rescales it, `activate` = press its controls.
 */
export type Affordance = 'select' | 'zoom' | 'move' | 'resize' | 'activate';

/**
 * One hittable part of a node, in node-local world units: `x`/`y` are the
 * minimum corner in the node's own frame (the frame hit testing reports),
 * `width`/`height` extend positive from it. Areas hit-test before the node
 * body; the last declared area at a point wins (later = on top). An area may
 * extend past the node's mesh (a grip overhang): backends resolve those by
 * testing the node's content plane. `act` is an opaque host verb (`move`,
 * `resize`, a button id, …); a backend reports the winning area as `areaId`
 * and never interprets `act`.
 */
export type RenderHitArea = {
    id: string;
    x: number;
    y: number;
    width: number;
    height: number;
    act?: string;
    /** Pointer affordance this area offers; a backend with area outlines frames the area (buttons) or node (gestures) in its colour. */
    affordance?: Affordance;
    role?: string;
    ariaLabel?: string;
    tabIndex?: number;
};

export type RenderNode = {
    id: string;
    kind: string;
    label: string;
    summary?: string;
    /** Host-sanitized markup for `shape: "card"`. Never fetched or evaluated by the renderer. */
    html?: string;
    position: [number, number, number];
    size?: [number, number, number];
    status?: NodeStatus;
    visible?: boolean;
    interactive?: boolean;
    /** Pointer affordances this node offers, most preferred first. */
    affordances?: readonly Affordance[];
    shape?: 'card' | 'panel' | 'dot' | 'badge' | 'group';
    /** The group this node belongs to. A group node may itself name a parent group. */
    parent?: string;
    /** Additive salience score in [0, 1]. Backends that ignore it render exactly as before. */
    emphasis?: number;
    /** Widget descriptor ids requested for this node; empty means every eligible registered widget. */
    widgets?: readonly string[];
    /** Slots a host allows for this node; a backend that cannot host widgets ignores them. */
    widgetSlots?: readonly string[];
    /**
     * Hittable parts of this node in node-local world units (see `RenderHitArea`).
     * A backend without the `hitAreas` capability ignores them and reports body hits only.
     */
    hitAreas?: readonly RenderHitArea[];
    data?: Record<string, unknown>;
};

/**
 * A world-space rectangle a host paints over the space (text selection, find
 * matches): `x`/`y` are the minimum corner in the y-up world frame (the
 * `projectWorldRect` convention), `z` defaults to the content plane. `fill`
 * and `stroke` are CSS colours; the backend projects and paints, so the host
 * never measures pixels. A backend without the `overlayQuads` capability
 * ignores them.
 */
export type OverlayQuad = {
    x: number;
    y: number;
    width: number;
    height: number;
    z?: number;
    fill?: string;
    stroke?: string;
};

export type RenderEdge = {
    id: string;
    source: string;
    target: string;
    kind: string;
    label?: string;
    confidence?: 'explicit' | 'structural' | 'inferred';
    visible?: boolean;
    directed?: boolean;
    style?: 'solid' | 'dashed' | 'dotted';
    /** Additive salience score in [0, 1], mapped to thickness by hosts that honour it. */
    emphasis?: number;
    data?: Record<string, unknown>;
};

export type RenderModel = {
    nodes: readonly RenderNode[];
    edges: readonly RenderEdge[];
    extent?: { width: number; height: number; depth?: number };
};

/** Incremental patch for updating a render model. */
export type RenderModelPatch = {
    /** Nodes that changed. */
    nodes: {
        /** Nodes the next model adds. */
        added: readonly RenderNode[];
        /** Node ids the next model drops. */
        removed: readonly string[];
        /** Nodes that stay but carry different content. */
        changed: readonly RenderNode[];
    };
    /** Edges that changed. */
    edges: {
        /** Edges the next model adds. */
        added: readonly RenderEdge[];
        /** Edge ids the next model drops. */
        removed: readonly string[];
        /** Edges that stay but carry different content. */
        changed: readonly RenderEdge[];
    };
};

export type RenderTheme = {
    background: string;
    surface: string;
    surfaceMuted: string;
    text: string;
    textMuted: string;
    border: string;
    accent: string;
    success: string;
    warning: string;
    error: string;
    edge: string;
    edgeMuted: string;
    selection: string;
    focus: string;
    fontFamily: string;
    fontSize: number;
    direction?: 'ltr' | 'rtl';
};

export type RendererCapabilities = {
    projections: readonly Projection[];
    /** Depth treatments this renderer can honour, in `DepthMode` terms. */
    depths: readonly DepthMode[];
    domNodes: boolean;
    maxDomNodes: number;
    edgeLabels: boolean;
    clusterNodes: boolean;
    minimap: boolean;
    maxRecommendedNodes: number;
    /**
     * The viewport zoom values this renderer accepts, in the renderer's own zoom scale. A host clamps
     * its zoom control to the range and disables the control at the ends, so the reader is never
     * offered a zoom the renderer cannot deliver — and a control that stops responding says so.
     *
     * Optional: a renderer that leaves it out is bounded by the host's own policy alone.
     */
    zoomRange?: { min: number; max: number };
    /**
     * The renderer can change how the DOM cards face the camera. A renderer that draws its cards in
     * screen space, or has no camera at all, leaves it out — and a host hides the control rather than
     * offering one the renderer cannot honour.
     */
    cardFacing?: boolean;
    /**
     * The renderer can frame content inside screen-space insets (`fit` with `insets`). Optional: a
     * renderer that cannot leaves it out, and a host reads that as "not honoured" — the frame simply
     * fills the surface — rather than as a broken camera.
     */
    fitInsets?: boolean;
    /** Visual channels this backend can drive from an emphasis score. Omitted means none. */
    emphasis?: readonly EmphasisChannel[];
    /** Widget slots this backend can host. Omitted means no widget overlay. */
    widgetSlots?: readonly string[];
    /** Camera motion verbs this backend can drive through a host adapter. Omitted means none. */
    motionVerbs?: readonly string[];
    /** Scene features this backend can honour. Omitted means none. */
    sceneFeatures?: readonly string[];
    /** Sensory seams this backend can drive. Omitted means none; sensory is host-owned. */
    sensorySeams?: readonly string[];
    /**
     * Hover is tracked per pointer: `hoverChange` carries `pointerId` and
     * simultaneous pointers (mouse + pen + touch fingers) report
     * independent hover targets. Omitted/false means the legacy singleton
     * hover (pointerId absent or always the same).
     */
    multiPointerHover?: boolean;
    /**
     * The backend resolves `RenderNode.hitAreas`: hits name the winning area
     * as `areaId` on `nodeClick`/`hoverChange`. Omitted means body hits only.
     */
    hitAreas?: boolean;
    /**
     * Native widget kinds this backend renders as retained widget nodes
     * instead of shapes/DOM (e.g. `button`, `slider`, `toggle`), keyed by
     * `RenderNode.kind`. Omitted means no kind is honoured natively.
     */
    widgetKinds?: readonly string[];
    /**
     * The backend frames hovered nodes by their declared `affordances`
     * (border-only highlight tinted per affordance). Omitted means no
     * affordance framing; hosts may still draw their own from the field.
     */
    affordanceFrames?: boolean;
    /**
     * The backend paints host-pushed `OverlayQuad`s (world rects) on its own
     * overlay and tracks the camera itself. Omitted means no host quads; the
     * host keeps its own overlay path.
     */
    overlayQuads?: boolean;
    /**
     * The backend can mount a visually-hidden screen-reader mirror of the
     * model's interactive widgets (native button/slider/toggle nodes and
     * `role: 'button'` hit areas) when the host opts in via its mount option
     * (`a11yMirror`). Activating a mirror item reports the same click as
     * pressing the widget. Omitted means no mirror; the host keeps any
     * DOM-side semantics it already has.
     */
    a11yMirror?: boolean;
};

export type RendererViewport = {
    zoom: number;
    center: [number, number, number];
    /** Visible world extent in the graph's XY plane, when the renderer can report it (host minimaps). */
    extent?: { width: number; height: number };
    band?: string;
};

/** The baseline 2D, dependency-free renderer profile; a backend overrides what it can honour. */
export const rendererCapabilities = (
    overrides: Partial<RendererCapabilities> = {},
): RendererCapabilities => ({
    projections: ['2d'],
    depths: ['flat'],
    domNodes: false,
    maxDomNodes: 0,
    edgeLabels: true,
    clusterNodes: false,
    minimap: false,
    maxRecommendedNodes: 1000,
    cardFacing: false,
    fitInsets: false,
    motionVerbs: [],
    sceneFeatures: [],
    ...overrides,
});

/**
 * Screen-space margins, in CSS pixels of the renderer's surface, that the framed content must stay
 * clear of: an inspector drawn over the canvas, a floating header, a bottom sheet, a minimap.
 *
 * A host that draws its chrome *over* the canvas says where the chrome is; the renderer frames the
 * content in what is left. A host that gives the canvas its own space (a side panel beside it)
 * needs no insets at all.
 */
export type FitInsets = { top?: number; right?: number; bottom?: number; left?: number };

/** What a fit must honour beyond the content it frames. */
export type FitOptions = {
    /**
     * The smallest on-screen size of one world unit, in CSS pixels. A fit zooms in rather than shrink
     * the content below it: a view that cannot show everything legibly is panned, not shrunk to text
     * too small to read.
     */
    minScale?: number;
    /**
     * The margin around the framed content, in the graph's own world units — the same units the
     * layout places cards in. Two renderers that frame the same content at the same scale give the
     * same margin, so the frame does not change when the host switches renderer.
     *
     * A renderer without its own default (the SpaceGraph core uses 100 world units) is free to keep
     * one; a host that wants both renderers to agree passes the padding explicitly.
     */
    padding?: number;
    /** Screen-space margins the framed content must stay clear of, in CSS pixels. */
    insets?: FitInsets;
    /** The flight, in seconds; `0` frames instantly, omitted keeps the renderer's own default. */
    duration?: number;
    /**
     * If provided, after fitting the content the renderer's zoom range is anchored to this value.
     * The effective zoom range becomes [value/3, value*2.5], so a dive does not shrink the
     * reachable world. The wall owns the range.
     */
    zoomRangeFit?: number;
};

export type RendererEventMap = {
    ready: void;
    /**
     * `areaId` names the winning hit area when the backend resolves areas; absent on a body hit.
     * `pointerId` rides along when the click follows a real press on that pointer, so a host that
     * acted on `nodePointerDown` can consume the trailing click; absent on synthesized clicks
     * (a11y-mirror activation), which a press-acting host must still honour.
     */
    nodeClick: { id: string; areaId?: string; pointerId?: number };
    edgeClick: { id: string };
    backgroundClick: void;
    nodeDoubleClick: { id: string; areaId?: string };
    /** Settled node positions after a drag. A group carries every descendant it moved. */
    nodeMoved: { nodes: readonly { id: string; position: [number, number, number] }[] };
    /** A DOM node's settled size after a resize gesture. */
    nodeResized: { id: string; size: [number, number]; position: [number, number, number] };
    hoverChange: { id?: string; kind?: 'node' | 'edge'; pointerId?: number; areaId?: string };
    /**
     * Press/release attribution at gesture time (before click synthesis), so
     * hold-to-repeat and park-drag hosts can start on pointerdown. `areaId`
     * when the backend resolves hit areas; absent on a body press.
     */
    nodePointerDown: { id: string; areaId?: string; pointerId?: number };
    nodePointerUp: { id: string; areaId?: string; pointerId?: number };
    selectionChange: { ids: readonly string[] };
    viewportChange: RendererViewport;
    bandChange: { band: string; zoom: number };
    error: { error: unknown };
};

export type Unsubscribe = () => void;

export type GraphRenderer = {
    readonly capabilities: RendererCapabilities;
    mount(
        container: HTMLElement,
        options: { theme: RenderTheme; projection: Projection },
    ): Promise<void>;
    setModel(model: RenderModel): void;
    /** The model the renderer currently holds. Optional: an adapter that does not keep a model
     * leaves it out, and a host reads that as "no introspection", not as an empty graph. */
    getModel?(): RenderModel | null;
    /** Apply an incremental patch to the current model. Optional: a renderer that does not support
     * incremental updates must no-op, never throw. */
    applyPatch?(patch: RenderModelPatch): void;
    setTheme(theme: RenderTheme): void;
    setProjection(projection: Projection): void;
    /** Apply a depth treatment; a renderer that does not support the mode must no-op, never throw. */
    setDepth(depth: DepthMode): void;
    setSelection(ids: readonly string[]): void;
    /**
     * Replace the host-painted overlay quads (world rects: selection, find
     * highlights). Optional: a renderer without the `overlayQuads` capability
     * leaves it out, and the host keeps its own overlay path. The backend
     * redraws the quads as its camera moves; the host only re-pushes when the
     * rects themselves change. An empty list clears the overlay.
     */
    setOverlayQuads?(quads: readonly OverlayQuad[]): void;
    setViewport(viewport: RendererViewport): void;
    /**
     * Fly the camera to a stored viewport. A host that returns to an earlier
     * frame (a trail, a permalink) passes it back instead of jumping.
     */
    flyToViewport(viewport: RendererViewport, options?: { duration?: number }): void;
    /**
     * The camera's current frame. A host that must place the camera exactly — a permalink, a
     * reduced-motion jump, a capture — reads it back instead of guessing. Optional: a renderer that
     * cannot report its camera leaves it undefined, and a host reads that as "no read-back", never as
     * a broken camera.
     */
    getViewport?(): RendererViewport;
    /**
     * Set the camera's zoom range. A host that wants to anchor the zoom range to a fit
     * (e.g., the wall fit) calls this after a fit. The renderer stores the range and clamps
     * future zoom/pan operations to it. Optional: a renderer without a camera leaves it out.
     */
    setZoomRange?(range: { min: number; max: number }): void;
    /**
     * Where a node sits on the screen, in pixels from the canvas' top left. A host that anchors a
     * detail surface to a node reads it here instead of projecting the world itself. Optional: a
     * renderer that cannot place a node leaves it out, and a host reads that as "no anchor".
     */
    getNodeScreenPosition?(id: string): { x: number; y: number } | undefined;
    /**
     * Project an arbitrary world point into screen pixels from the canvas' top left. Hosts use this
     * to place overlays from solved layout data without owning a second camera. Optional: a renderer
     * that cannot project yields undefined, and the host falls back to its own overlay path.
     */
    projectWorld?(point: readonly [number, number, number]): { x: number; y: number } | undefined;
    /**
     * How the DOM cards face the camera. Optional: a renderer that draws no cards, or draws them in
     * screen space, leaves it out — and a host reads that as "not changeable", never as a broken
     * camera.
     */
    setCardFacing?(facing: CardFacing): void;
    fit(ids?: readonly string[], options?: FitOptions): void;
    focus(id: string): void;
    resize(): void;
    on<K extends keyof RendererEventMap>(
        event: K,
        handler: (payload: RendererEventMap[K]) => void,
    ): Unsubscribe;
    dispose(): void;
};

/** Capabilities a host can query before it offers an affordance. */
export type RendererCapability =
    | Projection
    | 'domNodes'
    | 'edgeLabels'
    | 'clusterNodes'
    | 'minimap'
    | 'widgets'
    | 'cardFacing'
    | 'fitInsets'
    | 'zoomRange'
    | 'depth'
    | 'emphasis'
    | 'motionVerb'
    | 'sceneFeature'
    | 'sensorySeam'
    | 'multiPointerHover'
    | 'hitAreas'
    | 'nativeWidgets'
    | 'affordanceFrames'
    | 'overlayQuads'
    | 'a11yMirror';

/**
 * One query shape for every capability axis. Flag queries reuse `RendererCapability`; axis queries
 * carry the value a control would offer, so a host never branches on renderer identity.
 */
export type CapabilityQuery =
    | { readonly flag: RendererCapability }
    | { readonly axis: 'projection'; readonly value: Projection }
    | { readonly axis: 'depth'; readonly value: DepthMode }
    | { readonly axis: 'emphasis'; readonly value: EmphasisChannel }
    | { readonly axis: 'widgetKind'; readonly value: string }
    | { readonly axis: 'motionVerb' | 'sceneFeature' | 'sensorySeam'; readonly value: string };

/** Generic membership gate for an optional capability descriptor list. */
export function supportsList<T extends string>(list: readonly T[] | undefined, value: T): boolean {
    return list?.includes(value) ?? false;
}

/** Filters candidates down to the values a renderer advertises. */
export function supportedValues<T extends string>(
    list: readonly T[] | undefined,
    candidates: readonly T[],
): readonly T[] {
    return candidates.filter((value) => supportsList(list, value));
}

/** Single predicate for capability-gated UI (L1.28). Unknown capabilities are never assumed. */
export function supports(
    capabilities: RendererCapabilities,
    capability: RendererCapability,
): boolean {
    switch (capability) {
        case '2d':
        case '3d':
            return supportsList(capabilities.projections, capability);
        case 'widgets':
            return Boolean(capabilities.widgetSlots?.length);
        case 'depth':
            return capabilities.depths.length > 0;
        case 'emphasis':
            return Boolean(capabilities.emphasis?.length);
        case 'motionVerb':
            return Boolean(capabilities.motionVerbs?.length);
        case 'sceneFeature':
            return Boolean(capabilities.sceneFeatures?.length);
        case 'sensorySeam':
            return Boolean(capabilities.sensorySeams?.length);
        case 'cardFacing':
            return capabilities.cardFacing === true;
        case 'fitInsets':
            return capabilities.fitInsets === true;
        case 'zoomRange':
            return capabilities.zoomRange !== undefined;
        case 'nativeWidgets':
            return Boolean(capabilities.widgetKinds?.length);
        case 'multiPointerHover':
        case 'hitAreas':
        case 'affordanceFrames':
        case 'overlayQuads':
        case 'a11yMirror':
            return capabilities[capability] === true;
        default:
            return capabilities[capability];
    }
}

/** The single predicate a control builder needs for any advertised capability. */
export function supportsQuery(capabilities: RendererCapabilities, query: CapabilityQuery): boolean {
    if ('flag' in query) return supports(capabilities, query.flag);
    switch (query.axis) {
        case 'projection':
            return supportsList(capabilities.projections, query.value);
        case 'depth':
            return supportsList(capabilities.depths, query.value);
        case 'emphasis':
            return supportsList(capabilities.emphasis, query.value);
        case 'widgetKind':
            return supportsList(capabilities.widgetKinds, query.value);
        case 'motionVerb':
            return supportsList(capabilities.motionVerbs, query.value);
        case 'sceneFeature':
            return supportsList(capabilities.sceneFeatures, query.value);
        case 'sensorySeam':
            return supportsList(capabilities.sensorySeams, query.value);
    }
}

/** Whether a renderer can honour a depth treatment; hosts gate the depth chooser on this. */
export function supportsDepth(capabilities: RendererCapabilities, depth: DepthMode): boolean {
    return supportsQuery(capabilities, { axis: 'depth', value: depth });
}

/** Whether a renderer can drive an emphasis channel; unknown channels are never assumed. */
export function supportsEmphasis(
    capabilities: RendererCapabilities,
    channel: EmphasisChannel,
): boolean {
    return supportsQuery(capabilities, { axis: 'emphasis', value: channel });
}

/** Whether a renderer can drive a camera motion verb; unknown verbs are never assumed. */
export function supportsMotionVerb(capabilities: RendererCapabilities, verb: string): boolean {
    return supportsQuery(capabilities, { axis: 'motionVerb', value: verb });
}

/** Whether a renderer can honour a scene feature; unknown features are never assumed. */
export function supportsSceneFeature(capabilities: RendererCapabilities, feature: string): boolean {
    return supportsQuery(capabilities, { axis: 'sceneFeature', value: feature });
}

/** Whether a renderer can drive a sensory seam; unknown seams are never assumed. */
export function supportsSensorySeam(capabilities: RendererCapabilities, seam: string): boolean {
    return supportsQuery(capabilities, { axis: 'sensorySeam', value: seam });
}

/** Whether a renderer renders a native widget kind (by `RenderNode.kind`); unknown kinds are never assumed. */
export function supportsWidgetKind(capabilities: RendererCapabilities, kind: string): boolean {
    return supportsQuery(capabilities, { axis: 'widgetKind', value: kind });
}

/**
 * Creates a render clock for interpolating between render models.
 * Used for smooth transitions between different graph states.
 */
export function createRenderClock(
    baseModel: RenderModel,
    moves: readonly { id: string; from: [number, number, number]; to: [number, number, number] }[],
) {
    const moveMap = new Map(moves.map((m) => [m.id, m]));

    return {
        advance(t: number): RenderModel {
            const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

            return {
                ...(baseModel.extent !== undefined ? { extent: baseModel.extent } : {}),
                nodes: baseModel.nodes.map((node) => {
                    const move = moveMap.get(node.id);
                    if (!move) return node;

                    const [fx, fy, fz] = move.from;
                    const [tx, ty, tz] = move.to;
                    return {
                        ...node,
                        position: [lerp(fx, tx, eased), lerp(fy, ty, eased), lerp(fz, tz, eased)],
                    };
                }),
                edges: baseModel.edges,
            };
        },
    };
}

// The theme bridge and the contrast auditor live beside the contract: they are pure, dependency-free,
// and every renderer and host needs them.
export * from './adapter';
export * from './color';
export * from './edge';
export * from './events';
export * from './theme';
export * from './patch';
export * from './model-renderer';
export * from './payload';
export * from './performance';
export * from './metaframe';
export * from './meta-widget';
