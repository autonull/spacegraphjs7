/**
 * `@spacegraphjs/composition` — one unified API surface for SpaceGraphJS.
 *
 * Mature implementations live in the core, kernel and shared packages. This
 * module re-exports them and adds only capabilities those packages lack.
 */

// Core implementations — single source of truth.
export { a11y, control, motion, zoom } from 'spacegraphjs';
export * as layout from 'spacegraphjs/layout';
export * as levels from 'spacegraphjs/levels';
export * as representations from 'spacegraphjs/representations';
export * as navigation from 'spacegraphjs/navigation';
export * as depth from 'spacegraphjs/depth';
export type { DepthMode, DepthTreatment } from 'spacegraphjs/depth';
export { drivePlayback, type RepresentationPlayback } from 'spacegraphjs/representations';

// Direct re-exports from source modules for convenience
export { Navigation } from 'spacegraphjs/navigation';
export { Representations } from 'spacegraphjs/representations';
export { Levels } from 'spacegraphjs/levels';

// Kernel and shared as namespaces, so consumers can reach the full surface.
// Kernel is exported directly (not as namespace) to allow `new Kernel()`.
export * as Shared from '@spacegraphjs/shared';

// Kernel conveniences (direct exports for convenience)
export {
    GraphHistory,
    createGraphHistory,
    KernelCodec,
    buildA11ySupport,
    deriveZoom,
    // Kernel class (for direct instantiation)
    Kernel,
    // Kernel types & classes
    SessionKernel,
    type KernelOp,
    type KernelShape,
    type Node as KernelNode,
    type Edge as KernelEdge,
    type Hyperedge as KernelHyperedge,
    type Diagnostics as KernelDiagnostics,
    // Graph snapshot & diff
    type GraphSnapshot,
    diffKernels,
    // Query & filters
    type GraphQueryOptions,
    type GraphQuery,
    query,
    filterByTime,
    filterByKind,
    filterByEdgeKind,
    // Collapse & groups
    collapseGroups,
    isGroup,
    getGroupIds,
    // Spatial memory
    type SpatialMemoryStore,
    type SpatialMemoryRecord,
    graphContentHash,
    spatialMemoryKey,
    writeSpatialMemory,
    readSpatialMemory,
    decodeSpatialMemory,
    clearAllSpatialMemory,
    // Domain modules
    foldKernelOps,
    // Derivation pipeline
    defineDeriver,
    deriveScope,
    inputToken,
    runPipeline,
} from '@spacegraphjs/kernel';

// Shared conveniences.
export {
    defaultTokens,
    darkTokens,
    generateTokenCSS,
    noopI18n,
    passthroughI18n,
    springPresets,
    useSpring,
    matchShortcut,
    useKeyboardShortcuts,
} from '@spacegraphjs/shared';
export type { DesignTokens, I18n, SpringConfig, KeyboardShortcut } from '@spacegraphjs/shared';

// Shared types (commonly used)
export type { CodeDiff, GraphFacets, FacetCounts, GraphDiffSource } from '@spacegraphjs/shared';

// Renderer contract types.
export type {
    RenderModel,
    RenderNode,
    RenderEdge,
    RendererCapabilities,
    RenderTheme,
} from '@spacegraphjs/renderer';

// Genuine gaps, implemented here rather than in parallel packages.
export {
    createGraphHost,
    type GraphHost,
    type GraphHostOptions,
    type MountableRenderer,
} from './host';
export * from './actions';
export * from './performance';
export * from './schema';
export * from './reactive';
export * from './history';
export * from './serialization';
