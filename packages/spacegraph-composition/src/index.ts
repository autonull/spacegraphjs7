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
export * as Kernel from '@spacegraphjs/kernel';
export * as Shared from '@spacegraphjs/shared';

// Kernel conveniences.
export {
    GraphHistory,
    createGraphHistory,
    KernelCodec,
    buildA11ySupport,
    deriveZoom,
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

// Renderer contract types.
export type {
    RenderModel,
    RenderNode,
    RenderEdge,
    RendererCapabilities,
    RenderTheme,
} from '@spacegraphjs/renderer';

// Genuine gaps, implemented here rather than in parallel packages.
export * from './actions';
export * from './performance';
export * from './schema';
export * from './reactive';
export * from './history';
export * from './serialization';
