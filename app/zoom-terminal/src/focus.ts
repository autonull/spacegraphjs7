import { formatAge } from '@spacegraphjs/shared/utils';
import type { TerminalTuiSpaceController } from 'spacegraphjs/terminal';
import type { Find } from './find';
import type { FrameStatus, FramesHandle } from './frames';
import type { TermDef } from './layout';
import type { Overlays } from './overlays';
import type { Terms } from './terms';
import { focusPart, setPressed } from './util';

/**
 * Focus and presence: which window the keyboard is bound to (or every
 * window, while broadcast is on), the frame status derived from it,
 * and the per-session screen wiring that keeps focus, selection, find
 * and chrome in step when a session pushes output. The host lends the
 * space, chrome, overlays and clock surfaces these ride on.
 */

type FocusHost = {
    defOf(key: string): TermDef | undefined;
    terms: Pick<Terms, 'raise' | 'defs'>;
    space(): TerminalTuiSpaceController | undefined;
    overlays: Pick<Overlays, 'getSelection' | 'dropSelection' | 'focusIme' | 'blurIme'>;
    find: Pick<Find, 'refreshIfActive'>;
    frames(): FramesHandle | undefined;
    /** Re-project after focus raises a window (deferred by the host). */
    reproject(): void;
    /** Repaint selection, find matches and the IME caret. */
    repaint(): void;
    readonly broadcastEl: HTMLElement;
    status(text: string): void;
    /** Say something to screen readers without rewriting the menubar hint. */
    announce(text: string): void;
    /** A hidden tab may want one desktop notice for new output. */
    notify(): void;
};

export type Focus = {
    /** The window the keyboard is bound to, when any. */
    key(): string | undefined;
    /** The last window that held the keyboard (camera-mode fits). */
    last(): string | undefined;
    set(key: string | undefined): void;
    broadcastOn(): boolean;
    toggleBroadcast(): void;
    /** A window's frame status: unread/busy/idle/scroll at this instant. */
    statusOf(key: string): FrameStatus;
    /** Note that a window produced output: busy now, unread unless focused. */
    markOutput(def: TermDef): void;
    /** PTY sessions push screens; re-project that terminal on every push. */
    wireScreen(def: TermDef): void;
    /** The sessions a paste or composed input goes to: broadcast, else focused. */
    focusedDefs(): readonly TermDef[];
    /** Type text into the focused session(s). */
    typeText(text: string): void;
};

const IDLE_STATUS: FrameStatus = { unread: false, busy: false, idle: '' };

export const mountFocus = (host: FocusHost): Focus => {
    let focusedKey: string | undefined;
    let lastKey: string | undefined;
    let broadcast = false;

    const markOutput = (def: TermDef): void => {
        def.lastOutputAt = Date.now();
        if (focusedKey !== def.key) {
            def.unread = true;
            host.announce(`${def.title} has new output`);
        }
    };

    const wireScreen = (def: TermDef): void => {
        // A custom program's title (vim, python, …) names its window until the
        // user renames it; after that the manual title wins. Default-shell
        // windows never adopt: shells like fish retitle on every prompt
        // (`~/proj - fish`), which would churn the window's identity. Adopt
        // once now: a title set during boot must not wait for more output.
        const adoptTitle = (): void => {
            const progTitle = def.shell.title?.();
            if (progTitle && def.command && !def.titleCustom && progTitle !== def.title)
                def.title = progTitle;
        };
        adoptTitle();
        def.shell.onScreen((cause) => {
            adoptTitle();
            // Only real output counts as activity: a scroll reply redraws the same
            // lines, and re-marking it would make every window look unread.
            if (cause === 'output') {
                markOutput(def);
                host.notify();
            }
            // Output rewrites the visible cells: the selection no longer addresses
            // text the user could see, so it goes with the old screen.
            const dropped = host.overlays.getSelection()?.key === def.key;
            if (dropped) host.overlays.dropSelection();
            // An exit (or a lost transport) stamped its last line: force the
            // node to re-read it, or the canvas keeps the stale screen.
            host.space()
                ?.controller(def.key)
                ?.refreshFromApp(cause === 'exit');
            host.frames()?.syncChrome();
            const found = host.find.refreshIfActive(def.key);
            // The IME follows the cursor cell, and a dropped selection must go.
            if (dropped || focusedKey === def.key || found) host.repaint();
        });
    };

    const set = (key: string | undefined): void => {
        focusedKey = key;
        if (key) lastKey = key;
        const def = key ? host.defOf(key) : undefined;
        if (def) {
            def.unread = false;
            // Raise on focus (C1): the next projection puts this surface above
            // overlapping neighbours, and hit-tests resolve in the same order.
            host.terms.raise(def);
            // Deferred: re-projecting now would rebuild the node DOM under an
            // in-flight pointerdown and swallow the press this focus came from.
            // The sim part focus is set now (typing right after the click must
            // not race it) and re-asserted in the same frame as the reproject:
            // a press focuses the part under the pointer (the log viewport),
            // and the prompt part must win after that press and the redraw.
            focusPart(def);
            requestAnimationFrame(() => {
                host.reproject();
                focusPart(def);
            });
        }
        if (key) {
            host.space()?.focusTerminal(key);
            // The IME composes into this textarea: focus follows the typing target.
            host.overlays.focusIme();
        } else host.overlays.blurIme();
        host.frames()?.setFocused(key);
        host.repaint();
        host.status(
            key
                ? `typing in ${def?.title ?? key} — Esc releases${broadcast ? ' · BROADCAST on' : ''}`
                : 'camera free — click a terminal to type',
        );
    };

    const toggleBroadcast = (): void => {
        broadcast = !broadcast;
        setPressed(host.broadcastEl, broadcast);
        host.status(broadcast ? 'broadcast on — keys go to every terminal' : 'broadcast off');
    };
    host.broadcastEl.addEventListener('click', toggleBroadcast);

    /** The sessions a paste or composed input goes to: broadcast, else focused. */
    const focusedDefs = (): readonly TermDef[] =>
        broadcast ? host.terms.defs : host.terms.defs.filter((def) => def.key === focusedKey);

    const typeText = (text: string): void => {
        for (const def of focusedDefs()) host.space()?.controller(def.key)?.input(text);
    };

    return {
        key: () => focusedKey,
        last: () => lastKey,
        set,
        broadcastOn: () => broadcast,
        toggleBroadcast,
        focusedDefs,
        typeText,
        statusOf: (key) => {
            const def = host.defOf(key);
            if (!def) return IDLE_STATUS;
            const busy = def.shell.busy();
            const idleMs = Date.now() - def.lastOutputAt;
            return {
                unread: def.unread && focusedKey !== key,
                busy,
                idle: busy || idleMs < 5000 ? '' : formatAge(idleMs),
                ...(def.shell.history ? { scroll: def.shell.history() } : {}),
            };
        },
        markOutput,
        wireScreen,
    };
};
