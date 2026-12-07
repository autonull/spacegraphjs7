import type { NodeSpec } from '../types';
import type { ScaleDomain, ScaleSample } from '../zoom';
import { terminalMovePoint } from './console';
import type { TerminalController } from './mount';
import { terminalFlatten, terminalRange, terminalRangeIDs, terminalRangeText } from './query';
import { terminalGrid } from './text';
import type { TerminalGrid, TerminalWrapRow } from './text';
import type { TerminalLine, TerminalRange } from './types';
import { createAnnouncer } from '../a11y/announcer';
import { mountComposer } from '../composer';
import type { ComposerController, ComposerOptions } from '../composer';
import { parseDocument, safeDocumentHTML } from '../documents';
import { escapeHtml, SAFE_HREF } from '../markup';
import { DEFAULT_RUNG_IDS } from '../representations/ladder';
import type { RungChange } from '../representations/ladder';
import { playRepresentationChanges } from '../representations/playback';
import type { RepresentationPlayback } from '../representations/playback';
import { isEditableTarget } from '../utils/DOMUtils';
import { clamp } from '../utils/math';

export const STATUS_GLYPHS: Readonly<Record<string, string>> = {
    complete: '✓',
    pending: '…',
    failed: '×',
};
export const KIND_GLYPHS: Readonly<Record<string, string>> = {
    user: '@',
    assistant: '✦',
    file: '▤',
    tool: '⚙',
    approval: '!',
    error: '×',
    artifact: '◇',
};

export type TerminalGlyphs = {
    readonly status: Readonly<Record<string, string>>;
    readonly kind: Readonly<Record<string, string>>;
};

export const terminalGlyphs = (
    overrides: Partial<{
        status: Readonly<Record<string, string>>;
        kind: Readonly<Record<string, string>>;
    }> = {},
): TerminalGlyphs => ({
    status: { ...STATUS_GLYPHS, ...overrides.status },
    kind: { ...KIND_GLYPHS, ...overrides.kind },
});

/** Palettes name theme tokens; hosts supply the actual colours in their CSS. */
export type TerminalPalette = {
    readonly id: string;
    readonly label: string;
    readonly glyphs: TerminalGlyphs;
    readonly tokens: Readonly<Record<string, string>>;
};

const retroGlyphs = terminalGlyphs({
    kind: {
        user: '>',
        assistant: '*',
        file: '#',
        tool: '~',
        approval: '!',
        error: 'x',
        artifact: 'o',
    },
    status: { complete: 'v', pending: '.', failed: 'x' },
});

const paletteTokens = (text: string, accent = text) => ({
    background: '--surface',
    text,
    accent,
    muted: '--muted',
    attention: '--warn',
});

export const TERMINAL_PALETTES: readonly TerminalPalette[] = [
    {
        id: 'classic',
        label: 'Classic',
        glyphs: terminalGlyphs(),
        tokens: paletteTokens('--text', '--accent'),
    },
    { id: 'amber', label: 'Amber', glyphs: terminalGlyphs(), tokens: paletteTokens('--accent') },
    {
        id: 'green',
        label: 'Phosphor',
        glyphs: terminalGlyphs(),
        tokens: paletteTokens('--success'),
    },
    { id: 'retro', label: 'Retro', glyphs: retroGlyphs, tokens: paletteTokens('--text') },
];

export const terminalPalette = (id: string): TerminalPalette =>
    TERMINAL_PALETTES.find((palette) => palette.id === id) ?? TERMINAL_PALETTES[0]!;

export const lineGlyph = (line: TerminalLine, glyphs: TerminalGlyphs = terminalGlyphs()): string =>
    glyphs.kind[line.kind] ?? '·';
export const statusGlyph = (
    line: TerminalLine,
    glyphs: TerminalGlyphs = terminalGlyphs(),
): string => glyphs.status[line.status] ?? '';

/** Reading chrome added to full-text lines; every field is optional and off by default. */
export type TerminalLineChrome = {
    readonly lineNumber?: number;
    /** ISO-8601 source stamp, escaped into a `<time>` element. */
    readonly source?: string;
    /** Pre-wrapped rows with original character offsets; emits one `tg-row` span each. */
    readonly rows?: readonly TerminalWrapRow[];
};

export type TerminalTokenKind = 'code' | 'link' | 'strong' | 'em';
export type TerminalToken = {
    readonly kind: TerminalTokenKind;
    readonly start: number;
    readonly end: number;
    /** Inner text without grammar markers; hosts escape before rendering. */
    readonly text: string;
    /** Present only when the link href passes the safe-href rule. */
    readonly href?: string;
};

/** Inline grammar tokens with source offsets; unsafe links degrade to plain text. */
export const terminalTokens = (text: string): readonly TerminalToken[] => {
    const pattern = /`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*|\*([^*]+)\*/g;
    const tokens: TerminalToken[] = [];
    for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
        const [raw, code, label, href, strong, emphasis] = match;
        const start = match.index;
        const end = start + raw.length;
        if (tokens.some((token) => start < token.end && end > token.start)) continue;
        if (code !== undefined) tokens.push({ kind: 'code', start, end, text: code });
        else if (label !== undefined)
            tokens.push({
                kind: 'link',
                start,
                end,
                text: label,
                ...(SAFE_HREF.test(href!) ? { href } : {}),
            });
        else if (strong !== undefined) tokens.push({ kind: 'strong', start, end, text: strong });
        else if (emphasis !== undefined) tokens.push({ kind: 'em', start, end, text: emphasis });
    }
    return tokens;
};

type TerminalSegment = {
    readonly start: number;
    readonly end: number;
    readonly text: string;
    readonly kind?: TerminalTokenKind;
    readonly href?: string;
    readonly marked?: boolean;
};

const segmentHTML = ({ text, kind, href, marked }: TerminalSegment): string => {
    const escaped = escapeHtml(text);
    const value =
        kind === 'code'
            ? `<code>${escaped}</code>`
            : kind === 'strong'
              ? `<strong>${escaped}</strong>`
              : kind === 'em'
                ? `<em>${escaped}</em>`
                : kind === 'link' && href
                  ? `<a href="${escapeHtml(href)}">${escaped}</a>`
                  : escaped;
    return marked ? `<mark>${value}</mark>` : value;
};

/** Cut at token and match boundaries before escaping, so no tag is ever split or trusted. */
const composeText = (
    text: string,
    from: number,
    matches: readonly (readonly [number, number])[],
    tokens: readonly TerminalToken[],
): string => {
    const localTokens = tokens.filter(
        (token) => token.start >= from && token.end <= from + text.length,
    );
    const localMatches = matches
        .map(([start, end]) => [start - from, end - from] as const)
        .filter(([start, end]) => start >= 0 && end <= text.length && end > start);
    if (localTokens.length === 0 && localMatches.length === 0)
        return segmentHTML({ start: 0, end: text.length, text });
    const cuts = new Set([0, text.length]);
    localTokens.forEach((token) => {
        cuts.add(token.start - from);
        cuts.add(token.end - from);
    });
    const insideToken = (value: number): boolean =>
        localTokens.some((token) => value > token.start - from && value < token.end - from);
    localMatches.forEach(([start, end]) => {
        if (!insideToken(start)) cuts.add(start);
        if (!insideToken(end)) cuts.add(end);
    });
    const sorted = [...cuts].sort((a, b) => a - b);
    return sorted
        .slice(0, -1)
        .map((start, index) => {
            const end = sorted[index + 1]!;
            if (end <= start) return '';
            const token = localTokens.find(
                (entry) => entry.start - from === start && entry.end - from === end,
            );
            const marked = localMatches.some(([a, b]) => a <= start && b >= end);
            return segmentHTML({
                start,
                end,
                text: token ? token.text : text.slice(start, end),
                ...(token ? { kind: token.kind, ...(token.href ? { href: token.href } : {}) } : {}),
                ...(marked ? { marked: true } : {}),
            });
        })
        .join('');
};

/** Text direction applies to the text span only; the gutter stays in logical (LTR) order. */
export const lineHTML = (
    line: TerminalLine,
    glyphs: TerminalGlyphs = terminalGlyphs(),
    direction?: 'ltr' | 'rtl',
    matches: readonly (readonly [number, number])[] = [],
    { lineNumber, source, rows }: TerminalLineChrome = {},
    tokens: readonly TerminalToken[] = [],
): string => {
    const body = rows
        ? rows
              .map(
                  (row) =>
                      `<span class="tg-row">${composeText(row.text, row.start, matches, tokens)}</span>`,
              )
              .join('')
        : composeText(line.text, 0, matches, tokens);
    const number =
        lineNumber === undefined
            ? ''
            : `<span class="tg-line-no" aria-hidden="true">${lineNumber}</span>`;
    const stamp =
        source === undefined
            ? ''
            : `<time class="tg-source" datetime="${escapeHtml(source)}">${escapeHtml(source)}</time>`;
    return `${number}<span class="tg-gutter">${escapeHtml(lineGlyph(line, glyphs))} ${escapeHtml(statusGlyph(line, glyphs))}</span><span class="tg-text"${direction ? ` dir="${direction}"` : ''}>${body}</span>${stamp}`;
};

export const TERMINAL_LOD_BANDS = ['dot', 'glyph', 'card', 'detail'] as const;

export type TerminalLODStops = {
    readonly dot?: number;
    readonly glyph?: number;
    readonly detail?: number;
};

const DEFAULT_LOD_STOPS: TerminalLODStops = { dot: 0.15, glyph: 0.4, detail: 0.9 };

/** Map a continuous zoom position (0 far, 1 near) onto the terminal fidelity ladder. */
export const terminalLODFor = (
    normalized: number,
    ladder: readonly string[] = DEFAULT_RUNG_IDS,
    stops: TerminalLODStops = DEFAULT_LOD_STOPS,
): string => {
    const index =
        normalized < (stops.dot ?? 0.15)
            ? 0
            : normalized < (stops.glyph ?? 0.4)
              ? 1
              : normalized < (stops.detail ?? 0.9)
                ? 2
                : ladder.length - 1;
    return ladder[index]!;
};

/** Continuous fidelity from a scale-domain importance sample; never scales node geometry. */
export type TerminalFidelity = {
    readonly opacity: number;
    readonly stagger: number;
};

export const terminalFidelity = (importance: number, band: string = 'card'): TerminalFidelity => {
    const value = clamp(importance, 0, 1);
    const floors: Readonly<Record<string, number>> = {
        dot: 0.45,
        glyph: 0.55,
        card: 0.7,
        detail: 1,
    };
    const floor = floors[band] ?? 0.7;
    return {
        opacity: clamp(floor + value * (1 - floor), 0, 1),
        stagger: band === 'detail' ? 0 : Math.round((1 - value) * 3) * 16,
    };
};

/** One fidelity sample for a zoom value: domain sample, band and terminal fidelity agree. */
export type TerminalFidelitySample = {
    readonly normalized: number;
    readonly band: string;
    readonly sample: ScaleSample;
    readonly fidelity: TerminalFidelity;
};

export const terminalFidelitySample = (
    zoom: number,
    domain: ScaleDomain,
    ladder: readonly string[] = DEFAULT_RUNG_IDS,
    stops: TerminalLODStops = DEFAULT_LOD_STOPS,
): TerminalFidelitySample => {
    const normalized = domain.normalizedAt(zoom);
    const sample = domain.sample(normalized);
    const band = terminalLODFor(normalized, ladder, stops);
    return { normalized, band, sample, fidelity: terminalFidelity(sample.importance, band) };
};

/** A stable-id fidelity swap played through the shared representation clock. */
export const terminalFidelityChange = (
    from: string,
    to: string,
    duration = 0.18,
): RungChange | undefined =>
    from === to ? undefined : { id: `fidelity:${to}`, from, to, duration };

export const playTerminalFidelity = (
    change: RungChange | undefined,
    interpolate: (value: number) => void,
    options: { readonly reducedMotion?: boolean } = {},
): RepresentationPlayback | undefined =>
    change
        ? playRepresentationChanges([change], (_, value) => interpolate(value), options)
        : undefined;

export type TerminalLineHTMLOptions = {
    readonly direction?: 'ltr' | 'rtl';
    readonly matches?: readonly (readonly [number, number])[];
    readonly band?: string;
    readonly ladder?: readonly string[];
    /** Characters kept in the label stage between glyph and full text. */
    readonly labelChars?: number;
    /** Visible reading chrome, applied only in the full-text band. */
    readonly chrome?: TerminalLineChrome;
    readonly tokens?: readonly TerminalToken[];
};

/** Zoom fidelity: glyph, short label, or full text. Identity and text stay addressable throughout. */
export const terminalLineHTML = (
    line: TerminalLine,
    glyphs: TerminalGlyphs = terminalGlyphs(),
    {
        direction,
        matches = [],
        band,
        ladder = DEFAULT_RUNG_IDS,
        labelChars = 20,
        chrome = {},
        tokens = [],
    }: TerminalLineHTMLOptions = {},
): string => {
    const at = band ? ladder.indexOf(band) : ladder.length - 1;
    const label = line.text || line.label;
    const escaped = escapeHtml(label);
    const gutter = `<span class="tg-gutter">${escapeHtml(lineGlyph(line, glyphs))} ${escapeHtml(statusGlyph(line, glyphs))}</span>`;
    if (at === 0)
        return `<span class="tg-glyph-only" aria-label="${escaped}" title="${escaped}">${escapeHtml(lineGlyph(line, glyphs))}</span>`;
    if (at === 1) {
        const short = escapeHtml(label.slice(0, Math.max(1, labelChars)).trim());
        const suffix = label.length > labelChars ? '…' : '';
        return `${gutter}<span class="tg-glyph-label" aria-label="${escaped}" title="${escaped}">${short}${suffix}</span>`;
    }
    return lineHTML(line, glyphs, direction, matches, chrome, tokens);
};

export type TerminalDetail = {
    readonly title: string;
    readonly fields: readonly (readonly [string, string])[];
    readonly text?: string;
    readonly thinking?: string;
    readonly redacted?: boolean;
    readonly diff?: string;
};

export type TerminalDetailOptions = {
    readonly format?: 'text' | 'markdown';
    readonly codeCopy?: boolean;
};

/** Safe, escaped markup for an expandable detail card in any of the overlay slots. */
export const terminalDetailHTML = (
    detail: TerminalDetail,
    { format = 'text', codeCopy = false }: TerminalDetailOptions = {},
): string => {
    const rows = detail.fields
        .map(
            ([key, value]) =>
                `<span class="tg-detail-field"><b>${escapeHtml(key)}</b> ${escapeHtml(value)}</span>`,
        )
        .join('');
    const body = detail.text
        ? format === 'markdown'
            ? safeDocumentHTML(detail.text, { codeCopy })
            : `<p>${escapeHtml(detail.text)}</p>`
        : '';
    const thinking =
        detail.thinking === undefined && detail.redacted !== true
            ? ''
            : `<details class="tg-thinking"${detail.redacted ? ' data-redacted="true"' : ''}><summary>${detail.redacted ? 'Thinking · redacted' : 'Thinking'}</summary><p>${escapeHtml(detail.thinking || 'Opaque payload preserved by the provider.')}</p></details>`;
    const diff = detail.diff ? `<pre class="tg-diff">${escapeHtml(detail.diff)}</pre>` : '';
    return `<div class="tg-detail"><strong>${escapeHtml(detail.title)}</strong>${body}${thinking}${diff}<div class="tg-detail-fields">${rows}</div></div>`;
};

/** Card geometry from parsed block count; text cards keep the compact host dimensions. */
export const terminalDetailSize = (
    detail: TerminalDetail,
    grid: TerminalGrid = terminalGrid(),
    format: 'text' | 'markdown' = 'text',
    mode: 'inline' | 'popup' | 'rail' = 'popup',
): readonly [number, number] => {
    if (format === 'text')
        return [mode === 'inline' ? grid.maxWidth : 360, mode === 'inline' ? 30 : 84];
    const blocks = parseDocument(detail.text ?? '').length;
    const extra =
        (detail.thinking === undefined && detail.redacted !== true ? 0 : 2) +
        (detail.diff ? detail.diff.split('\n').length : 0);
    const width = clamp(grid.maxWidth * 0.55, grid.minWidth, grid.maxWidth);
    const height = Math.max(
        mode === 'inline' ? 30 : 84,
        (blocks + extra) * grid.lineHeight + grid.gutter,
    );
    return [width, clamp(height, grid.lineHeight, grid.maxWidth)];
};

/** Caret and textarea markup for an `HtmlNode` tail node; the host owns the CSS. */
export const terminalPromptHTML = (placeholder = 'Send a message'): string =>
    `<div class="tg-prompt"><span class="tg-caret">›</span><textarea data-terminal-prompt rows="1" placeholder="${escapeHtml(placeholder)}" aria-label="Console prompt"></textarea></div>`;

export type TerminalPromptNodeOptions = {
    readonly id?: string;
    readonly placeholder?: string;
    readonly width?: number;
    readonly height?: number;
};

export const terminalPromptNode = (
    position: readonly [number, number, number],
    options: TerminalPromptNodeOptions = {},
): NodeSpec => ({
    id: options.id ?? 'terminal-prompt',
    type: 'HtmlNode',
    label: 'Prompt',
    position: [...position],
    data: {
        html: terminalPromptHTML(options.placeholder),
        useRawHtml: true,
        showControls: false,
        pointerEvents: 'auto',
        width: options.width ?? 520,
        height: options.height ?? 44,
        minWidth: 120,
        minHeight: 24,
        style: { borderRadius: '0' },
    },
});

export type TerminalPromptOptions = ComposerOptions & {
    /** Selector for the textarea inside the rendered node. */
    readonly selector?: string;
};

export type TerminalPromptController = {
    readonly composer: () => ComposerController | undefined;
    destroy(): void;
};

/** Waits for the scene textarea to mount, then wires composer behaviour to it. */
export const mountTerminalPrompt = (
    container: HTMLElement,
    options: TerminalPromptOptions,
): TerminalPromptController => {
    const selector = options.selector ?? '[data-terminal-prompt]';
    let composer: ComposerController | undefined;
    let observer: MutationObserver | undefined;
    const attach = (): boolean => {
        const field = container.querySelector<HTMLTextAreaElement>(selector);
        if (!field || composer?.element === field) return false;
        composer?.destroy();
        composer = mountComposer(field, {
            onSubmit: options.onSubmit,
            ...(options.history !== undefined ? { history: options.history } : {}),
            ...(options.commands !== undefined ? { commands: options.commands } : {}),
            ...(options.onCommand !== undefined ? { onCommand: options.onCommand } : {}),
            ...(options.onComplete !== undefined ? { onComplete: options.onComplete } : {}),
        });
        return true;
    };
    if (!attach()) {
        observer = new MutationObserver(() => {
            attach();
        });
        observer.observe(container, { childList: true, subtree: true });
    }
    return {
        composer: () => composer,
        destroy: () => {
            observer?.disconnect();
            composer?.destroy();
            composer = undefined;
        },
    };
};

export type TerminalA11yOptions = {
    /** Selector that identifies addressable line nodes inside the container. */
    readonly selector?: string;
    readonly announce?: (message: string) => void;
    readonly onFocus?: (id: string) => void;
    /** Current anchored range; Shift+Arrow extends it from the original anchor. */
    readonly selection?: () => TerminalRange | undefined;
    readonly onSelect?: (range: TerminalRange) => void;
    /** Committed lines; enables character-precise Shift+ArrowLeft/Right movement. */
    readonly lines?: () => readonly TerminalLine[];
};

/** Roving focus, list roles and announced line navigation over scene-rendered nodes. */
export const mountTerminalA11y = (
    container: HTMLElement,
    options: TerminalA11yOptions = {},
): { destroy(): void } => {
    const selector = options.selector ?? '[data-node-id]';
    const announcer = options.announce ? undefined : createAnnouncer();
    const say = (message: string): void => (options.announce ?? announcer?.announce)?.(message);
    const decorate = (): void => {
        container.querySelectorAll<HTMLElement>(selector).forEach((node) => {
            if (isEditableTarget(node)) return;
            node.tabIndex = 0;
            node.setAttribute('role', 'listitem');
        });
    };
    const observer = new MutationObserver(decorate);
    observer.observe(container, { childList: true, subtree: true });
    decorate();
    const onKeyDown = (event: KeyboardEvent): void => {
        if (isEditableTarget(event.target)) return;
        const target = (event.target as HTMLElement | null)?.closest<HTMLElement>(selector);
        if (!target) return;
        const nodes = [...container.querySelectorAll<HTMLElement>(selector)];
        const ids = nodes.flatMap((entry) => {
            const id = entry.dataset['nodeId'];
            return id ? [id] : [];
        });
        const order = new Map(ids.map((id, position) => [id, position] as const));
        if (
            event.shiftKey &&
            (event.key === 'ArrowLeft' || event.key === 'ArrowRight') &&
            options.onSelect &&
            options.lines
        ) {
            event.preventDefault();
            const lines = options.lines();
            const selection = options.selection?.();
            const current = selection?.focus ?? { nodeID: target.dataset['nodeId']!, offset: 0 };
            const focus = terminalMovePoint(
                terminalFlatten(lines),
                current,
                event.key === 'ArrowRight' ? 1 : -1,
            );
            const range = terminalRange(selection?.anchor ?? current, focus, order);
            options.onSelect(range);
            say(`Selected ${terminalRangeText(range, lines, order)} characters`);
            return;
        }
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const index = nodes.indexOf(target);
        const next =
            event.key === 'Home'
                ? 0
                : event.key === 'End'
                  ? nodes.length - 1
                  : clamp(index + (event.key === 'ArrowDown' ? 1 : -1), 0, nodes.length - 1);
        const node = nodes[next];
        if (!node?.dataset['nodeId']) return;
        if (event.shiftKey && options.onSelect) {
            const anchor = options.selection?.()?.anchor ?? {
                nodeID: target.dataset['nodeId']!,
                offset: 0,
            };
            const range = terminalRange(
                anchor,
                { nodeID: node.dataset['nodeId'], offset: 0 },
                order,
            );
            options.onSelect(range);
            say(`Selected ${terminalRangeIDs(range, order).length} lines`);
        } else say(`Line ${next + 1} of ${nodes.length}`);
        node.focus();
        options.onFocus?.(node.dataset['nodeId']);
    };
    container.addEventListener('keydown', onKeyDown);
    return {
        destroy: () => {
            observer.disconnect();
            container.removeEventListener('keydown', onKeyDown);
            announcer?.destroy();
        },
    };
};

export type TerminalCameraOptions = {
    /** Wheel travel in pixels before the camera is considered user-controlled. */
    readonly threshold?: number;
    /** Optional badge; its label and click re-engage tail following. */
    readonly badge?: HTMLElement;
    readonly onFollowChange?: (following: boolean) => void;
};

export type TerminalCameraController = {
    /** Re-engage or release tail-follow through the same badge and announcement path. */
    follow(enabled: boolean): void;
    destroy(): void;
};

/** Wheel panning releases tail-follow; End, the badge or a host action restores it. */
export const mountTerminalCamera = (
    container: HTMLElement,
    controller: TerminalController,
    options: TerminalCameraOptions = {},
): TerminalCameraController => {
    const threshold = Math.max(1, options.threshold ?? 24);
    let travel = 0;
    const report = (enabled: boolean): void => {
        if (options.badge) {
            options.badge.textContent = enabled ? 'tail: follow' : 'tail: free · click to follow';
            options.badge.setAttribute('aria-pressed', String(enabled));
        }
        options.onFollowChange?.(enabled);
    };
    const setFollow = (enabled: boolean): void => {
        if (controller.following() === enabled) return;
        travel = 0;
        controller.followTail(enabled);
        report(enabled);
    };
    const onWheel = (event: WheelEvent): void => {
        if (isEditableTarget(event.target)) return;
        travel += Math.abs(event.deltaY) + Math.abs(event.deltaX);
        if (travel >= threshold) setFollow(false);
    };
    const onKeyDown = (event: KeyboardEvent): void => {
        if (isEditableTarget(event.target) || event.key !== 'End') return;
        if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
        event.preventDefault();
        setFollow(true);
    };
    const onBadgeClick = (): void => setFollow(true);
    container.addEventListener('wheel', onWheel, { passive: true });
    container.addEventListener('keydown', onKeyDown);
    options.badge?.addEventListener('click', onBadgeClick);
    report(controller.following());
    return {
        follow: setFollow,
        destroy: () => {
            container.removeEventListener('wheel', onWheel);
            container.removeEventListener('keydown', onKeyDown);
            options.badge?.removeEventListener('click', onBadgeClick);
        },
    };
};
