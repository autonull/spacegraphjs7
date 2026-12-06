import type { EdgeConfidence, RenderEdge } from '@spacegraphjs/renderer';

export type EdgeStyleSpec = {
    readonly style: RenderEdge['style'];
    readonly confidence: EdgeConfidence;
    readonly tone: 'muted' | 'ink' | 'warning' | 'accent' | 'error' | 'success';
    readonly caption: boolean;
    readonly glyph: string;
    readonly directed: boolean;
    /** Additive salience in [0, 1]; the renderer turns it into stroke thickness. */
    readonly emphasis: number;
};

const UNKNOWN: EdgeStyleSpec = {
    style: 'solid',
    confidence: 'structural',
    tone: 'muted',
    caption: false,
    glyph: '·',
    directed: false,
    emphasis: 0,
};

/** Edge hierarchy from committed kinds only. No kind outside this table is ever styled or invented. */
const EDGE_STYLE: Readonly<Record<string, EdgeStyleSpec>> = {
    orders: {
        style: 'solid',
        confidence: 'structural',
        tone: 'muted',
        caption: false,
        glyph: '→',
        directed: true,
        emphasis: 0,
    },
    owns: {
        style: 'solid',
        confidence: 'explicit',
        tone: 'ink',
        caption: true,
        glyph: '◇',
        directed: true,
        emphasis: 0.25,
    },
    contains: {
        style: 'solid',
        confidence: 'structural',
        tone: 'ink',
        caption: false,
        glyph: '⊂',
        directed: true,
        emphasis: 0.1,
    },
    writes: {
        style: 'solid',
        confidence: 'explicit',
        tone: 'success',
        caption: true,
        glyph: '↦',
        directed: true,
        emphasis: 0.6,
    },
    references: {
        style: 'dashed',
        confidence: 'structural',
        tone: 'accent',
        caption: false,
        glyph: '↔',
        directed: true,
        emphasis: 0.2,
    },
    delegates: {
        style: 'solid',
        confidence: 'explicit',
        tone: 'ink',
        caption: true,
        glyph: '↗',
        directed: true,
        emphasis: 0.5,
    },
    'sleeps-on': {
        style: 'dashed',
        confidence: 'structural',
        tone: 'warning',
        caption: true,
        glyph: '◷',
        directed: true,
        emphasis: 0.35,
    },
    'waiting.on': {
        style: 'dashed',
        confidence: 'inferred',
        tone: 'warning',
        caption: true,
        glyph: '⋯',
        directed: true,
        emphasis: 0.3,
    },
    checkpoint: {
        style: 'dotted',
        confidence: 'inferred',
        tone: 'accent',
        caption: true,
        glyph: '⌁',
        directed: false,
        emphasis: 0.15,
    },
    fork: {
        style: 'solid',
        confidence: 'structural',
        tone: 'muted',
        caption: true,
        glyph: '⑂',
        directed: true,
        emphasis: 0.2,
    },
    forkedFrom: {
        style: 'solid',
        confidence: 'structural',
        tone: 'muted',
        caption: true,
        glyph: '↩',
        directed: true,
        emphasis: 0.2,
    },
    retry: {
        style: 'dashed',
        confidence: 'explicit',
        tone: 'error',
        caption: true,
        glyph: '↺',
        directed: true,
        emphasis: 0.6,
    },
};

export const edgeStyleForKind = (kind: string): EdgeStyleSpec => EDGE_STYLE[kind] ?? UNKNOWN;

export const isCommittedEdgeKind = (kind: string): boolean => kind in EDGE_STYLE;
