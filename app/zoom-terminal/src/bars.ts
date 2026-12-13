import { helpRows } from './commands';
import type { TermDef } from './layout';
import { barKeys, closeBar, needFocus, openBar, setPressed } from './util';

/**
 * Transient screen-space bars: the rename prompt and the shortcut help
 * card. Like find (find.ts), each owns its elements, open state and keys;
 * the host owns the definitions, settled layout and status they act on.
 */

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
    // The help rows derive from the command table (see commands.ts), filled once.
    const helpList = host.helpBar.querySelector('dl');
    if (helpList)
        helpList.innerHTML = helpRows()
            .map(([key, label]) => `<dt>${key}</dt><dd>${label}</dd>`)
            .join('');

    let renameKey: string | undefined;
    let helpOpen = false;

    const openRename = (key?: string): void => {
        const def = host.defOf(key ?? host.focusedKey() ?? '');
        if (!def) {
            needFocus(host.status, 'rename it');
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
