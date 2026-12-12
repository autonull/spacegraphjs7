import type { TermDef } from './layout';
import { barKeys, closeBar, openBar, setPressed } from './util';

/**
 * Transient screen-space bars: the rename prompt and the shortcut help
 * card. Like find (find.ts), each owns its elements, open state and keys;
 * the host owns the definitions, settled layout and status they act on.
 */

/** The help card's rows (`<dt>` cell HTML, description HTML), beside the chords they describe. */
const SHORTCUT_HELP: readonly (readonly [string, string])[] = [
    ['<kbd>Ctrl+Shift+T</kbd>', 'new terminal'],
    ['<kbd>Ctrl+Shift+D</kbd>', 'duplicate focused terminal'],
    ['<kbd>Ctrl+Shift+R</kbd>', 'rename focused terminal'],
    ['<kbd>Ctrl+Shift+W</kbd>', 'close focused terminal'],
    ['<kbd>Ctrl+Shift+Z</kbd>', 'reopen last closed terminal'],
    ['<kbd>Ctrl+Shift+K</kbd>', 'on-screen keyboard for focused terminal'],
    ['<kbd>Ctrl+Shift+F</kbd>', 'find in focused terminal (history)'],
    ['<kbd>Ctrl+Shift+P</kbd>', 'control satellite'],
    ['<kbd>Ctrl+Shift+C</kbd>', 'copy selection'],
    ['<kbd>Ctrl+Shift+N</kbd>', 'new note'],
    ['<kbd>Ctrl+Shift+B</kbd>', 'broadcast keys'],
    ['<kbd>Ctrl+Shift+=/-</kbd>', 'font size'],
    ['head <kbd>−</kbd> / <kbd>+</kbd>', 'font size (titlebar steppers)'],
    ['<kbd>Ctrl+Shift+0</kbd>', 'fit all windows'],
    ['<kbd>Ctrl+Shift+G</kbd>', 'tile all windows into a grid'],
    ['<kbd>Ctrl+Shift+1-9</kbd>', 'focus window N'],
    ['<kbd>Ctrl+Shift+←/→</kbd>', 'cycle focus'],
    ['<kbd>Ctrl+Shift+U</kbd>', 'focus the next unread window'],
    ['<kbd>Ctrl+Shift+?</kbd>', 'this card · <kbd>Esc</kbd> closes'],
    ['click', 'type in a terminal · <kbd>Esc</kbd> releases'],
    ['drag head', 'move window · drag satellite head to park it (side toggle unparks)'],
    ['drag corner', 'resize grid · <kbd>Shift</kbd>-drag = font size'],
    ['dblclick head', 'dive to reading scale'],
    ['dblclick text', 'select word'],
    ['triple-click text', 'select line'],
    ['wheel', 'scroll history · <kbd>Shift</kbd>+wheel pages'],
];

type BarsHost = {
    readonly bar: HTMLElement;
    readonly input: HTMLInputElement;
    readonly okButton: HTMLElement;
    readonly cancelButton: HTMLElement;
    readonly helpBar: HTMLElement;
    readonly helpToggle: HTMLElement;
    defOf(key: string): TermDef | undefined;
    focusedKey(): string | undefined;
    /** Opening rename closes find: one transient bar at a time. */
    closeFind(): void;
    focusIme(): void;
    /** Persist + re-project + re-sync chrome after a committed rename. */
    settled(): void;
    status(text: string): void;
};

export type Bars = {
    openRename(key?: string): void;
    /** Rename a window, marking it user-titled; no-op for blank/unchanged titles. */
    rename(key: string, title: string): void;
    /** Hide the prompt without committing what was typed. */
    cancelRename(): void;
    toggleHelp(force?: boolean): void;
    closeHelp(): void;
    helpOpen(): boolean;
};

export const mountBars = (host: BarsHost): Bars => {
    // The help rows are static table HTML (see SHORTCUT_HELP), filled once.
    const helpList = host.helpBar.querySelector('dl');
    if (helpList)
        helpList.innerHTML = SHORTCUT_HELP.map(
            ([key, label]) => `<dt>${key}</dt><dd>${label}</dd>`,
        ).join('');

    let renameKey: string | undefined;
    let helpOpen = false;

    const openRename = (key?: string): void => {
        const def = host.defOf(key ?? host.focusedKey() ?? '');
        if (!def) {
            host.status('focus a terminal first — then rename it');
            return;
        }
        host.closeFind();
        renameKey = def.key;
        openBar(host.bar, host.input, def.title);
    };

    const rename = (key: string, title: string): void => {
        const def = host.defOf(key);
        const name = title.trim();
        if (!def || !name || name === def.title) return;
        def.title = name;
        def.titleCustom = true;
        host.settled();
        host.status(`renamed to ${name}`);
    };

    const closeRename = (commit = false): void => {
        if (!renameKey) return;
        if (commit) rename(renameKey, host.input.value);
        renameKey = undefined;
        closeBar(host.bar, host.input);
        if (host.focusedKey()) host.focusIme();
    };

    const toggleHelp = (force?: boolean): void => {
        helpOpen = force ?? !helpOpen;
        host.helpBar.hidden = !helpOpen;
        setPressed(host.helpToggle, helpOpen);
        if (helpOpen) host.status('shortcuts — Esc closes');
    };

    barKeys(
        host.input,
        () => closeRename(true),
        () => closeRename(false),
    );
    host.okButton.addEventListener('click', () => closeRename(true));
    host.cancelButton.addEventListener('click', () => closeRename(false));
    host.helpToggle.addEventListener('click', () => toggleHelp());

    return {
        openRename,
        rename,
        cancelRename: () => closeRename(false),
        toggleHelp,
        closeHelp: () => toggleHelp(false),
        helpOpen: () => helpOpen,
    };
};
