// Node data types - all node-specific data interfaces

import type { CoreNodeData, LabelLodLevel } from './base-data';

// Consolidated node data types
export interface ShapeNodeData extends CoreNodeData {
    shape?: 'box' | 'sphere' | 'circle' | 'plane' | 'cone' | 'cylinder' | 'torus' | 'ring';
    size?: number;
    side?: 'front' | 'back' | 'double';
}

export interface HtmlNodeData extends CoreNodeData {
    /** Raw HTML content to render inside the node. Takes precedence over `content`. */
    html?: string;
    /** Plain text content; used as fallback when `html` is not set. */
    content?: string;
    /** CSS class name(s) for the node's container element. */
    className?: string;
    /** Pointer events mode for the container. Default: 'auto'. */
    pointerEvents?: 'none' | 'auto';
    /** LOD levels for label rendering at different distances. */
    labelLod?: LabelLodLevel[];
    /** Inline style overrides for the container element. */
    style?: Record<string, string>;
    /** Background color of the node (CSS color string). Default: theme-based blue. */
    backgroundColor?: string | number;
    /** Border color of the node (CSS color string). Default: white. */
    borderColor?: string | number;
    /** Border width in pixels. Default: 2. */
    borderWidth?: number;
    /** Border radius in pixels. Default: 8. */
    borderRadius?: number | string;
    /** Padding inside the node. Default: '0'. */
    padding?: string | number;
    /** Font size for text content. Default: inherited. */
    fontSize?: number | string;
    /** Line height for text content. Default: inherited. */
    lineHeight?: number | string;
    /** Text color. Default: white. */
    color?: string | number;
    /** Whether to render raw HTML without default card styling. Default: false. */
    useRawHtml?: boolean;
    /** Whether the content is editable. Default: false. */
    editable?: boolean;
    /** Whether this node acts as a group container. Default: false. */
    group?: boolean;
    /** Whether to show built-in control buttons (zoom, resize, delete). Default: true. */
    showControls?: boolean;
    /** Title text for the node's title bar. */
    title?: string;
    /** Theme for the title bar: 'dark' or 'light'. Default: 'dark'. */
    theme?: 'dark' | 'light';
    /** Content scale factor for zooming the inner content. Default: 1. */
    contentScale?: number;
    /** Whether the node should billboard (face the camera). Default: false. */
    billboard?: boolean;
    /** Initial width in pixels. Default: 200. */
    width?: number;
    /** Initial height in pixels. Default: 100. */
    height?: number;
}

export interface ImageNodeData extends CoreNodeData {
    url?: string;
}

export interface GroupNodeData extends CoreNodeData {
    depth?: number;
    title?: string;
}

export interface NoteNodeData extends CoreNodeData {
    text?: string;
    textColor?: string | number;
    fontSize?: number;
}

export interface CanvasNodeData extends CoreNodeData {
    dpi?: number;
}

export interface TextMeshNodeData extends CoreNodeData {
    text?: string;
    fontUrl?: string;
    size?: number;
    height?: number;
    align?: 'left' | 'center' | 'right';
}

export interface DataNodeData extends CoreNodeData {
    theme?: 'light' | 'dark';
    data?: unknown;
    expanded?: boolean;
    maxHeight?: number;
}

export interface VideoNodeData extends CoreNodeData {
    src?: string;
    autoplay?: boolean;
    loop?: boolean;
    muted?: boolean;
}

export interface IFrameNodeData extends CoreNodeData {
    src?: string;
    scrolling?: 'yes' | 'no' | 'auto';
}

export interface ChartNodeData extends CoreNodeData {
    theme?: 'light' | 'dark';
    chartType?: 'bar' | 'line' | 'pie' | 'scatter' | 'radar';
    chartData?: unknown;
    chartOptions?: unknown;
}

export interface MarkdownNodeData extends CoreNodeData {
    theme?: 'light' | 'dark';
    markdown?: string;
    fontSize?: number;
}

export interface GlobeNodeData extends CoreNodeData {
    radius?: number;
    resolution?: number;
    textureUrl?: string;
    markers?: {
        lat: number;
        lng: number;
        size?: number;
        color?: number | string;
        label?: string;
    }[];
}

export interface ParticleNodeData extends CoreNodeData {
    /** Particle count, fixed at construction. */
    count?: number;
    /** Deterministic seed for origins/directions/speeds. */
    seed?: number;
    /** Cubic volume the cloud drifts through (world units per axis). */
    spread?: number;
    /** Drift speed in world units per second at speed factor 1. */
    speed?: number;
    color?: number;
    size?: number;
    opacity?: number;
}

export interface SceneNodeData extends CoreNodeData {
    url?: string;
    targetSize?: number;
    autoCenter?: boolean;
}

export interface AudioNodeData extends CoreNodeData {
    src?: string;
    autoplay?: boolean;
    loop?: boolean;
}

export interface MathNodeData extends CoreNodeData {
    math?: string;
    fontSize?: number;
}

export interface ProcessNodeData extends CoreNodeData {
    pid?: string | number;
    name?: string;
    cpu?: number;
    memory?: number;
}

export interface CodeEditorNodeData extends CoreNodeData {
    code?: string;
    language?: string;
    theme?: string;
}

export interface InstancedShapeNodeData extends CoreNodeData {
    shape?: 'box' | 'sphere' | 'circle' | 'plane';
    size?: number;
}

export interface DOMNodeData extends CoreNodeData {
    /** Adopt a caller-supplied element instead of creating one. Never replaced on update. */
    element?: HTMLElement;
}

// Unified Widget Data — the one definition `WidgetNode` and the `NodeData` union share.
export interface WidgetNodeData extends CoreNodeData {
    disabled?: boolean;
    tabIndex?: number;
    role?: 'button' | 'checkbox' | 'slider' | 'radiogroup';
    ariaLabel?: string;
    ariaValueNow?: number;
    ariaValueMin?: number;
    ariaValueMax?: number;
}

/** One chrome item in a frame head: a text chip, or a bordered glyph button. */
export type FrameItem =
    | { type: 'chip'; id: string; text: string; tone?: 'accent' | 'muted' }
    | {
          type: 'button';
          act: string;
          label: string;
          pressed?: boolean;
          ariaLabel?: string;
      };

/**
 * FrameNode data: a window plate of `width`×`height` world units (the head
 * strip of `headH` sits above it, excluded from height). Title/chips/buttons
 * and the status pip are drawn by the node; hit areas are generated from the
 * same layout. Colours are CSS colour strings.
 */
export interface FrameNodeData extends CoreNodeData {
    width?: number;
    height?: number;
    headH?: number;
    title?: string;
    left?: readonly FrameItem[];
    right?: readonly FrameItem[];
    pip?: { tone: 'unread' | 'busy' | 'back'; text?: string } | null;
    focused?: boolean;
    alwaysHead?: boolean;
    grip?: boolean;
    fontFamily?: string;
    colors?: {
        panel?: string;
        line?: string;
        accent?: string;
        muted?: string;
        text?: string;
    };
}

/**
 * One item in a plate row: a label, a centred output readout, an empty flex
 * spacer, or a bordered button. `width` fixes the item in world units;
 * `flex` shares the leftover row width by weight. A button with neither is
 * auto-sized from its label.
 */
export type PlateItem =
    | {
          type: 'label';
          text: string;
          width?: number;
          flex?: number;
          tone?: 'accent' | 'muted' | 'text';
          align?: 'left' | 'center' | 'right';
      }
    | { type: 'output'; text: string; flex?: number }
    | { type: 'space'; flex?: number }
    | {
          type: 'button';
          act: string;
          label: string;
          ariaLabel?: string;
          pressed?: boolean;
          width?: number;
          flex?: number;
      };

/** One body row of a plate: fixed `height`, or a `flex` share of the body. */
export interface PlateRow {
    items: readonly PlateItem[];
    flex?: number;
    height?: number;
}

/** One button in a plate head (right-aligned, auto width from its label). */
export interface PlateHeadItem {
    act: string;
    label: string;
    ariaLabel?: string;
    pressed?: boolean;
}

/**
 * PlateNode data: an opaque docked control panel of `width`×`height` world
 * units (head strip included). The node draws the panel from this data and
 * generates its hit areas from the same layout. Colours are CSS colour
 * strings.
 */
export interface PlateNodeData extends CoreNodeData {
    width?: number;
    height?: number;
    headH?: number;
    title?: string;
    titleAct?: string;
    titleAriaLabel?: string;
    headItems?: readonly PlateHeadItem[];
    rows?: readonly PlateRow[];
    foot?: readonly PlateItem[];
    pad?: number;
    gap?: number;
    itemGap?: number;
    fontSize?: number;
    radius?: number;
    fontFamily?: string;
    colors?: {
        panel?: string;
        line?: string;
        accent?: string;
        muted?: string;
        text?: string;
        button?: string;
    };
}

/**
 * One styled glyph run in a terminal screen row: `start`/`end` are cell
 * columns, `fg`/`bg` are CSS colours resolved by the terminal bridge (the
 * `var(--tg-fg)`/`var(--tg-bg)` inverse-default sentinels included). A run
 * carrying `link` is a bare-URL segment; `cursor` marks the single cell
 * under the app cursor; `graphic` marks kitty-graphics placeholder cells
 * (no glyphs — the host draws the decoded image over the span).
 */
export interface TerminalGlyphRun {
    start: number;
    end: number;
    text: string;
    fg?: string;
    bg?: string;
    bold?: boolean;
    dim?: boolean;
    italic?: boolean;
    underline?: boolean;
    strikethrough?: boolean;
    link?: string;
    cursor?: boolean;
    graphic?: boolean;
}

/** One terminal screen row of glyph runs (`y` is the 0-based row index). */
export interface TerminalGlyphRow {
    y: number;
    runs: readonly TerminalGlyphRun[];
}

/** The hovered bare-URL range a terminal screen underlines (cell space). */
export interface TerminalLinkRange {
    y: number;
    start: number;
    end: number;
}

/**
 * TerminalScreenNode data: a character-grid screen of `width`×`height`
 * world units drawn as one canvas texture from coalesced glyph runs over
 * exact cell rects — no per-row boxes, so nothing can seam at fractional
 * zoom. `cellWidth`/`cellHeight`/`fontSize` are world units (the em the
 * grid math already measures in); `fingerprint` is the host's content key
 * for redraw skipping; `hoverLink` underlines the hovered URL range.
 */
export interface TerminalScreenNodeData extends CoreNodeData {
    width?: number;
    height?: number;
    cellWidth?: number;
    cellHeight?: number;
    fontSize?: number;
    fontFamily?: string;
    background?: string;
    foreground?: string;
    colors?: {
        accent?: string;
        line?: string;
    };
    focused?: boolean;
    fingerprint?: string;
    hoverLink?: TerminalLinkRange | null;
    rows?: readonly TerminalGlyphRow[];
}

// Unified SpaceGraph Node Data - union of all node data types
export type NodeData =
    | ShapeNodeData
    | HtmlNodeData
    | ImageNodeData
    | GroupNodeData
    | NoteNodeData
    | CanvasNodeData
    | TextMeshNodeData
    | DataNodeData
    | VideoNodeData
    | IFrameNodeData
    | ChartNodeData
    | MarkdownNodeData
    | GlobeNodeData
    | ParticleNodeData
    | SceneNodeData
    | AudioNodeData
    | MathNodeData
    | ProcessNodeData
    | CodeEditorNodeData
    | InstancedShapeNodeData
    | DOMNodeData
    | WidgetNodeData
    | FrameNodeData
    | PlateNodeData
    | TerminalScreenNodeData;

// For backwards compatibility - combines NodeData with HtmlNodeData
export type SpaceGraphNodeData = NodeData & HtmlNodeData;
