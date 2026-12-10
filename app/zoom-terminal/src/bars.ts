/**
 * Transient screen-space bars: the rename prompt and the shortcut help
 * card. Like find (find.ts), each owns its elements, open state and keys;
 * the host owns the definitions, settled layout and status they act on.
 */

export type BarsDef = {
    key: string;
    title: string;
    titleCustom: boolean;
};

export type BarsHost<Def extends BarsDef> = {
    readonly bar: HTMLElement;
    readonly input: HTMLInputElement;
    readonly okButton: HTMLElement;
    readonly cancelButton: HTMLElement;
    readonly helpBar: HTMLElement;
    readonly helpToggle: HTMLElement;
    defOf(key: string): Def | undefined;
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
    toggleHelp(force?: boolean): void;
    closeHelp(): void;
    helpOpen(): boolean;
};

export const mountBars = <Def extends BarsDef>(host: BarsHost<Def>): Bars => {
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
        host.bar.hidden = false;
        host.input.value = def.title;
        host.input.focus();
        host.input.select();
    };

    const closeRename = (commit = false): void => {
        if (!renameKey) return;
        const def = host.defOf(renameKey);
        const title = commit ? host.input.value.trim() : '';
        renameKey = undefined;
        host.bar.hidden = true;
        host.input.value = '';
        if (def && title && title !== def.title) {
            def.title = title;
            def.titleCustom = true;
            host.settled();
            host.status(`renamed to ${title}`);
        }
        if (host.focusedKey()) host.focusIme();
    };

    const toggleHelp = (force?: boolean): void => {
        helpOpen = force ?? !helpOpen;
        host.helpBar.hidden = !helpOpen;
        host.helpToggle.setAttribute('aria-pressed', String(helpOpen));
        if (helpOpen) host.status('shortcuts — Esc closes');
    };

    host.input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
            event.preventDefault();
            closeRename(true);
        } else if (event.key === 'Escape') {
            event.preventDefault();
            closeRename(false);
        }
    });
    host.okButton.addEventListener('click', () => closeRename(true));
    host.cancelButton.addEventListener('click', () => closeRename(false));
    host.helpToggle.addEventListener('click', () => toggleHelp());

    return {
        openRename,
        toggleHelp,
        closeHelp: () => toggleHelp(false),
        helpOpen: () => helpOpen,
    };
};
