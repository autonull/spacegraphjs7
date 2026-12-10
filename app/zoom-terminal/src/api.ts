import type { SpaceGraphRenderer } from '@spacegraphjs/spacegraph-renderer';
import type { TerminalTuiSpaceController } from 'spacegraphjs/terminal';
import type { MetaframeHandle } from '../../pi-repl/src/metaframe';
import type { Bars } from './bars';
import type { FrameStatus } from './frames';
import type { Keyboards } from './keyboard';
import type { TermDef } from './layout';
import type { NotesController } from './notes';
import type { Overlays } from './overlays';
import type { Satellites } from './satellite';
import type { Shortcuts } from './shortcuts';
import type { Terms } from './terms';

/**
 * The `__zt` window API: the test/script surface over the live host —
 * definitions, focus, text, fits, copy, satellites, notes and the
 * capability list. Everything here reads or drives the host through the
 * same seams the UI does; nothing reaches past them.
 */

export type ApiHost = {
    readonly renderer: SpaceGraphRenderer;
    space(): TerminalTuiSpaceController | undefined;
    metaframes(): MetaframeHandle | undefined;
    notes(): NotesController | undefined;
    terms: Terms;
    satellites: Satellites;
    keyboards: Keyboards;
    bars: Pick<Bars, 'toggleHelp'>;
    shortcuts: Pick<Shortcuts, 'copySelection'>;
    overlays: Pick<Overlays, 'getSelection' | 'textOf'>;
    focusedKey(): string | undefined;
    defOf(key: string): TermDef | undefined;
    statusOf(key: string): FrameStatus;
    setFocused(key: string | undefined): void;
    settleLayout(): void;
    fitAll(): void;
    fitTerminal(key: string): void;
    fitPanel(key: string): void;
    toggleBroadcast(): void;
    addNote(): void;
};

const CAPABILITIES: readonly string[] = [
    'pty',
    'focus',
    'broadcast',
    'chords',
    'paste',
    'ime',
    'selection',
    'copy',
    'copy-cwd',
    'copy-note',
    'wheel',
    'mouse-report',
    'move',
    'grid-resize',
    'font-resize',
    'dive',
    'fit',
    'tile',
    'notes',
    'frames',
    'metaframes',
    'unread',
    'busy',
    'idle',
    'scroll',
    'size',
    'scale',
    'layout',
    'persistence',
    'cwd',
    'close',
    'exit',
    'commands',
    'api',
    'zoom',
    'pan',
    'matrix',
    'panel',
    'keyboard',
    'keyboard-repeat',
    'find',
    'find-case',
    'reopen',
    'duplicate',
    'rename',
    'links',
    'scrollback-find',
    'help',
    'disconnect',
    'raise',
    'parking',
    'motion',
    'wall',
    'minimap',
];

export const installApi = (host: ApiHost): void => {
    const { terms, satellites, keyboards } = host;
    (window as unknown as { __zt: unknown }).__zt = {
        ready: true,
        renderer: host.renderer,
        space: () => host.space(),
        metaframes: () => host.metaframes(),
        mode: () => terms.mode(),
        defs: () =>
            terms.defs.map(({ key, title, columns, rows, scale, offset, kind }) => ({
                key,
                title,
                columns,
                rows,
                scale,
                offset,
                kind,
            })),
        active: () => host.space()?.active() ?? '',
        focused: () => host.focusedKey(),
        text: (key: string) =>
            (host.space()?.snapshot(key)?.lines ?? []).map((line) => line.text).join('\n'),
        addTerminal: (size?: { columns?: number; rows?: number }) =>
            terms.addTerminal(undefined, size),
        duplicate: (key: string) => terms.duplicateTerminal(key),
        rename: (key: string, title: string) => {
            const def = host.defOf(key);
            if (!def) return;
            def.title = title;
            def.titleCustom = true;
            host.settleLayout();
        },
        severPty: (key: string) => host.defOf(key)?.shell.sever?.(),
        toggleHelp: () => host.bars.toggleHelp(),
        removeTerminal: (key: string) => terms.removeTerminal(key),
        reopenClosed: () => terms.reopenClosed(),
        closedCount: () => terms.closedCount(),
        fitAll: () => host.fitAll(),
        fitTerminal: (key: string) => host.fitTerminal(key),
        fitPanel: (key: string) => host.fitPanel(key),
        tileAll: () => terms.tileAll(),
        setFocused: (key: string | undefined) => host.setFocused(key),
        notes: () => host.notes()?.keys() ?? [],
        cwd: (key: string) => host.defOf(key)?.shell.cwd?.(),
        scroll: (key: string, delta: number) => host.defOf(key)?.shell.scroll?.(delta),
        history: (key: string) => host.defOf(key)?.shell.history?.(),
        status: (key: string) => host.statusOf(key),
        selection: () => {
            const sel = host.overlays.getSelection();
            return sel ? { key: sel.key, text: host.overlays.textOf(sel) } : undefined;
        },
        copy: () => host.shortcuts.copySelection(),
        capabilities: () => [...CAPABILITIES],
        toggleBroadcast: () => host.toggleBroadcast(),
        addNote: () => host.addNote(),
        panels: () => satellites.openKeys(terms.defs),
        panelOpen: (key: string) => host.defOf(key)?.panelOpen ?? false,
        togglePanel: (key: string) => satellites.toggle(key),
        keyboards: () => keyboards.openKeys(terms.defs),
        keyboardOpen: (key: string) => host.defOf(key)?.keyboardOpen ?? false,
        toggleKeyboard: (key: string) => keyboards.toggle(key),
    };
};
