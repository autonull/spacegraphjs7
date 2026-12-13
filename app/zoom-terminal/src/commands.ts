import type { Bars } from './bars';
import type { Find } from './find';
import type { TermDef } from './layout';
import type { Overlays } from './overlays';
import type { Terms } from './terms';
import { noteIdOf } from './node-ids';
import { announceCopy, needFocus } from './util';

/**
 * The one command table: every app action with its label, chord, README row
 * and run body. The keyboard router, the help card, the README guard and
 * the palette derive from it; no other module names a chord.
 */

export type CommandHost = {
    defOf(key: string): TermDef | undefined;
    focusedKey(): string | undefined;
    setFocused(key: string | undefined): void;
    status(text: string): void;
    overlays: Overlays;
    terms: Terms;
    find: Find;
    bars: Bars;
    /** The docked satellites, for their toggle chords. */
    panel: { toggle(key: string): void };
    keyboard: { toggle(key: string): void };
    adjustFont(step: number): void;
    addNote(): void;
    fitAll(): void;
    fitTerminal(key: string): void;
    undoLayout(): void;
    redoLayout(): void;
    back(): void;
    toggleBroadcast(): void;
    /** A note's text, for the copy-note command. */
    noteText(key: string): string | undefined;
    /** The command palette surface, opened by its chord. */
    palette: { open(): void };
};

/** A physical or layout chord: the router adds Ctrl+Shift to every one. */
type Chord =
    | { readonly key: string }
    | { readonly code: string }
    | { readonly arrow: -1 | 1 }
    | { readonly digit: true };

/** The key fields a chord reads, so matching stays testable without a DOM. */
export type Stroke = Pick<
    KeyboardEvent,
    'key' | 'code' | 'ctrlKey' | 'shiftKey' | 'altKey' | 'metaKey'
>;

export type Command = {
    readonly id: string;
    readonly label: string;
    /** Display chord, plain text (`Ctrl+Shift+C`); empty for palette-only. */
    readonly keys?: string;
    readonly chord?: readonly Chord[];
    run(argument?: number): void;
};

export type Commands = {
    readonly entries: readonly Command[];
    copySelection(): void;
    copyCwdOf(key: string): void;
    copyNoteText(key: string): void;
};

type CommandSpec = {
    readonly id: string;
    readonly label: string;
    readonly keys?: string;
    readonly chord?: readonly Chord[];
    run(host: CommandHost, argument?: number): void;
};

const withFocused = (host: CommandHost, action: string, fn: (key: string) => void): void => {
    const key = host.focusedKey();
    if (key) fn(key);
    else needFocus(host.status, action);
};

const copySelection = (host: CommandHost): void => {
    const selection = host.overlays.getSelection();
    if (!selection) {
        host.status(
            'select text first: drag inside a window (shift while a program owns the mouse)',
        );
        return;
    }
    const text = host.overlays.textOf(selection);
    if (!text.trim()) {
        host.status('nothing selected');
        return;
    }
    const title = host.defOf(selection.key)?.title ?? selection.key;
    announceCopy(host.status, text, `copied ${text.split('\n').length} lines from ${title}`);
};

const copyCwd = (host: CommandHost, key: string): void => {
    const cwd = host.defOf(key)?.shell.cwd?.();
    if (!cwd) host.status('no working directory to copy');
    else announceCopy(host.status, cwd, `copied cwd ${cwd}`);
};

const copyNoteText = (host: CommandHost, key: string): void => {
    const text = host.noteText(key);
    if (!text) host.status('nothing to copy');
    else announceCopy(host.status, text, `copied note ${noteIdOf(key)}`);
};

const focusAndFit = (host: CommandHost, key: string): void => {
    host.setFocused(key);
    host.fitTerminal(key);
};

/** Focus and frame the window at `index`, when it exists. */
const focusIndex = (host: CommandHost, index: number): void => {
    const def = host.terms.defs[index];
    if (def) focusAndFit(host, def.key);
};

const cycleFocus = (host: CommandHost, step: -1 | 1): void => {
    const count = host.terms.defs.length;
    if (!count) return;
    const index = host.terms.defs.findIndex((def) => def.key === host.focusedKey());
    focusIndex(host, (index + step + count) % count);
};

/** Focus the next window with output since it was last focused, wrapping. */
const focusUnread = (host: CommandHost): void => {
    const { defs } = host.terms;
    const current = defs.findIndex((def) => def.key === host.focusedKey());
    for (let step = 1; step <= defs.length; step += 1) {
        const def = defs[(current + step) % defs.length];
        if (!def?.unread) continue;
        focusAndFit(host, def.key);
        return;
    }
    host.status('no unread output');
};

const closeFocused = (host: CommandHost): void => {
    const key = host.focusedKey();
    if (key) host.terms.removeTerminal(key);
    else host.status('nothing focused to close');
};

/** Every chord command, in help-card order. */
export const commandSpecs: readonly CommandSpec[] = [
    {
        id: 'new-terminal',
        label: 'new terminal',
        keys: 'Ctrl+Shift+T',
        chord: [{ key: 't' }],
        run: (host) => void host.terms.addTerminal(host.focusedKey()),
    },
    {
        id: 'duplicate',
        label: 'duplicate focused terminal',
        keys: 'Ctrl+Shift+D',
        chord: [{ key: 'd' }],
        run: (host) =>
            withFocused(host, 'duplicate it', (key) => host.terms.duplicateTerminal(key)),
    },
    {
        id: 'rename',
        label: 'rename focused terminal',
        keys: 'Ctrl+Shift+R',
        chord: [{ key: 'r' }],
        run: (host) => host.bars.openRename(),
    },
    {
        id: 'close',
        label: 'close focused terminal',
        keys: 'Ctrl+Shift+W',
        chord: [{ key: 'w' }],
        run: (host) => closeFocused(host),
    },
    {
        id: 'reopen',
        label: 'reopen last closed terminal',
        keys: 'Ctrl+Shift+Z',
        chord: [{ key: 'z' }],
        run: (host) => host.terms.reopenClosed(),
    },
    {
        id: 'keyboard',
        label: 'on-screen keyboard for focused terminal',
        keys: 'Ctrl+Shift+K',
        chord: [{ key: 'k' }],
        run: (host) => withFocused(host, 'open its keyboard', (key) => host.keyboard.toggle(key)),
    },
    {
        id: 'find',
        label: 'find in focused terminal (history)',
        keys: 'Ctrl+Shift+F',
        chord: [{ key: 'f' }],
        run: (host) => host.find.toggle(),
    },
    {
        id: 'panel',
        label: 'control satellite',
        keys: 'Ctrl+Shift+P',
        chord: [{ key: 'p' }],
        run: (host) => withFocused(host, 'open its panel', (key) => host.panel.toggle(key)),
    },
    {
        id: 'copy-selection',
        label: 'copy selection',
        keys: 'Ctrl+Shift+C',
        chord: [{ key: 'c' }],
        run: (host) => copySelection(host),
    },
    {
        id: 'new-note',
        label: 'new note',
        keys: 'Ctrl+Shift+N',
        chord: [{ key: 'n' }],
        run: (host) => host.addNote(),
    },
    {
        id: 'broadcast',
        label: 'broadcast keys',
        keys: 'Ctrl+Shift+B',
        chord: [{ key: 'b' }],
        run: (host) => host.toggleBroadcast(),
    },
    {
        id: 'font-up',
        label: 'grow the font size',
        keys: 'Ctrl+Shift+=',
        chord: [{ code: 'Equal' }],
        run: (host) => host.adjustFont(1),
    },
    {
        id: 'font-down',
        label: 'shrink the font size',
        keys: 'Ctrl+Shift+-',
        chord: [{ code: 'Minus' }],
        run: (host) => host.adjustFont(-1),
    },
    {
        id: 'fit-all',
        label: 'fit all windows',
        keys: 'Ctrl+Shift+0',
        chord: [{ code: 'Digit0' }],
        run: (host) => host.fitAll(),
    },
    {
        id: 'undo',
        label: 'undo the last layout change',
        run: (host) => host.undoLayout(),
    },
    {
        id: 'redo',
        label: 'redo the last layout change',
        run: (host) => host.redoLayout(),
    },
    {
        id: 'back',
        label: 'back to the previous view',
        run: (host) => host.back(),
    },
    {
        id: 'fit-focused',
        label: 'fit the focused window',
        run: (host) => withFocused(host, 'fit it', (key) => host.fitTerminal(key)),
    },
    {
        id: 'tile',
        label: 'tile all windows into a grid',
        keys: 'Ctrl+Shift+G',
        chord: [{ key: 'g' }],
        run: (host) => host.terms.tileAll(),
    },
    {
        id: 'focus-window',
        label: 'focus window N',
        keys: 'Ctrl+Shift+1-9',
        chord: [{ digit: true }],
        run: (host, argument = 0) => focusIndex(host, argument - 1),
    },
    {
        id: 'focus-next',
        label: 'focus the next window',
        keys: 'Ctrl+Shift+→',
        chord: [{ arrow: 1 }],
        run: (host) => cycleFocus(host, 1),
    },
    {
        id: 'focus-prev',
        label: 'focus the previous window',
        keys: 'Ctrl+Shift+←',
        chord: [{ arrow: -1 }],
        run: (host) => cycleFocus(host, -1),
    },
    {
        id: 'unread',
        label: 'focus the next unread window',
        keys: 'Ctrl+Shift+U',
        chord: [{ key: 'u' }],
        run: (host) => focusUnread(host),
    },
    {
        id: 'help',
        label: 'this card · Esc closes',
        keys: 'Ctrl+Shift+?',
        // Layouts report `?`; the physical slash keeps the chord working
        // where Shift+Slash reports something else.
        chord: [{ key: '?' }, { code: 'Slash' }],
        run: (host) => host.bars.toggleHelp(),
    },
    {
        id: 'palette',
        label: 'command palette',
        keys: 'Ctrl+Shift+Space',
        chord: [{ code: 'Space' }],
        run: (host) => host.palette.open(),
    },
    {
        id: 'copy-cwd',
        label: "copy the focused window's directory",
        run: (host) => withFocused(host, 'copy its directory', (key) => copyCwd(host, key)),
    },
    {
        id: 'copy-note',
        label: "copy a note's text",
        run: (host) => withFocused(host, 'copy its note', (key) => copyNoteText(host, key)),
    },
];

/** Pointer gestures and camera keys the command table does not run. */
export const gestureRows: readonly (readonly [string, string])[] = [
    ['click', 'type in a terminal · <kbd>Esc</kbd> releases'],
    ['drag head', 'move window · drag satellite head to park it (side toggle unparks)'],
    ['drag corner', 'resize grid · <kbd>Shift</kbd>-drag = font size'],
    ['dblclick head', 'dive to reading scale'],
    ['dblclick text', 'select word'],
    ['triple-click text', 'select line'],
    ['wheel', 'scroll history · <kbd>Shift</kbd>+wheel pages'],
    ['Esc then keys', 'camera: <kbd>Ctrl</kbd>+<kbd>Z</kbd> undoes the last layout change · <kbd>F</kbd> fits the last window · <kbd>Shift</kbd>+<kbd>F</kbd> fits all · <kbd>Backspace</kbd> goes back'],
];

/** The help card's rows (`<dt>` cell HTML, description), commands first. */
export const helpRows = (): readonly (readonly [string, string])[] => [
    ...commandSpecs
        .filter((spec) => spec.keys)
        .map(({ keys, label }) => [`<kbd>${keys}</kbd>`, label] as const),
    ...gestureRows,
];

const chordOf = <T extends { readonly chord?: readonly Chord[] }>(
    command: T,
    stroke: Stroke,
): number | true | undefined => {
    for (const chord of command.chord ?? []) {
        if ('key' in chord && chord.key === stroke.key.toLowerCase()) return true;
        if ('code' in chord && chord.code === stroke.code) return true;
        if ('arrow' in chord && stroke.key === (chord.arrow > 0 ? 'ArrowRight' : 'ArrowLeft'))
            return true;
        if ('digit' in chord) {
            const digit = /^Digit([1-9])$/.exec(stroke.code);
            if (digit) return Number(digit[1]);
        }
    }
    return undefined;
};

/** The command a Ctrl+Shift stroke runs, with its focus index for digits. */
export const commandAt = <T extends { readonly chord?: readonly Chord[] }>(
    commands: readonly T[],
    stroke: Stroke,
): { command: T; argument?: number } | undefined => {
    if (!stroke.ctrlKey || !stroke.shiftKey || stroke.altKey || stroke.metaKey) return undefined;
    for (const command of commands) {
        const match = chordOf(command, stroke);
        if (match === undefined) continue;
        return match === true ? { command } : { command, argument: match };
    }
    return undefined;
};

export const createCommands = (host: CommandHost): Commands => {
    const entries = commandSpecs.map(({ id, label, keys, chord, run }) => ({
        id,
        label,
        keys,
        chord,
        run: (argument?: number) => run(host, argument),
    }));
    const byId = (id: string): Command => {
        const command = entries.find((entry) => entry.id === id);
        if (!command) throw new Error(`unknown command: ${id}`);
        return command;
    };
    return {
        entries,
        copySelection: () => byId('copy-selection').run(),
        copyCwdOf: (key) => copyCwd(host, key),
        copyNoteText: (key) => copyNoteText(host, key),
    };
};
