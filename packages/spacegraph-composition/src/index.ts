/**
 * `@spacegraphjs/composition` — one unified API surface for SpaceGraphJS.
 *
 * Mature implementations live in the core, kernel and shared packages. This
 * module re-exports them and adds only capabilities those packages lack.
 */

// Core implementations — single source of truth.
export { a11y, control, layout, levels, motion, zoom } from 'spacegraphjs';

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
