import { pointFromKey, pointKey } from './internal';
import type { EdgeSpec, NodeSpec } from '../types';
export type TerminalLine = {
    readonly id: string;
    readonly kind: string;
    readonly status: string;
    readonly label: string;
    readonly text: string;
    readonly turn?: number;
    /** Host role such as user or assistant; used for colour coding, never for text. */
    readonly role?: string;
    /** Optional timestamp or ordered time value used by historical views. */
    readonly at?: number;
    readonly parent?: string;
    readonly octave?: number;
};

export type TerminalSlot = 'gap' | 'gutter' | 'margin';
export type TerminalReveal = 'always' | 'zoom' | 'hover' | 'select';

export type TerminalOverlay = {
    readonly id: string;
    readonly lineID: string;
    readonly slot: TerminalSlot;
    readonly reveal: TerminalReveal;
    readonly band?: string;
    /** Presentation hint for hosts that place detail cards in vector space. */
    readonly mode?: 'inline' | 'popup' | 'rail';
    readonly size?: readonly [number, number];
    readonly node?: NodeSpec;
    readonly edge?: EdgeSpec;
};

export type TerminalPoint = { readonly nodeID: string; readonly offset: number };
export type TerminalRange = { readonly anchor: TerminalPoint; readonly focus: TerminalPoint };
export type TerminalWindow = { readonly start: string; readonly end: string };

/** URL-safe range key; ids may contain `:`, so the offset is read after the last separator. */
export const terminalRangeKey = (range: TerminalRange): string =>
    `${pointKey(range.anchor)}~${pointKey(range.focus)}`;

export const terminalRangeFromKey = (key: string | undefined): TerminalRange | undefined => {
    if (!key) return undefined;
    const [anchor, focus] = key.split('~');
    const a = pointFromKey(anchor);
    const b = pointFromKey(focus);
    return a && b ? { anchor: a, focus: b } : undefined;
};
