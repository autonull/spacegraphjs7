import type { TerminalTuiSpaceController } from 'spacegraphjs/terminal';
import type { Bars } from './bars';
import type { Find } from './find';
import type { TermDef } from './layout';
import type { Overlays } from './overlays';
import type { Terms } from './terms';
import { noteIndexOf, SCREEN_SUFFIX } from './node-ids';
import {
    BAR_SELECTOR,
    CHROME_SELECTOR,
    EDITABLE_SELECTOR,
    MINIMAP_SELECTOR,
    MIRROR_SELECTOR,
    announceCopy,
    insideEvent,
    needFocus,
    nodeIdOf,
    ownerKeyOf,
} from './util';

/**
 * Keyboard and click routing: click-to-focus, the Ctrl+Shift chords, and
 * forwarding the rest (plus key releases and pastes) to the focused
 * session — or to every session while broadcast is on. Pointer gestures
 * (drag, wheel, mouse reports) live in pointer.ts; the bars the chords
 * open (find, rename, help) keep their own modules.
 */

type Controller = NonNullable<ReturnType<TerminalTuiSpaceController['controller']>>;

type ShortcutsHost = {
    defOf(key: string): TermDef | undefined;
    focusedKey(): string | undefined;
    broadcastOn(): boolean;
    /** The sessions a paste goes to: broadcast, else the focused one. */
    focusedDefs(): readonly TermDef[];
    setFocused(key: string | undefined): void;
    controllerOf(key: string): Controller | undefined;
    keyAtPointer(clientX: number, clientY: number): string | undefined;
    /** Whether a screen point is over native frame chrome (head/grip/pip). */
    inFrameChrome(clientX: number, clientY: number): boolean;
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
    toggleBroadcast(): void;
    /** A note's text, for the copy-note affordance. */
    noteText(key: string): string | undefined;
};

export type Shortcuts = {
    copySelection(): void;
    copyCwdOf(key: string): void;
    copyNoteText(key: string): void;
};

export const mountShortcuts = (host: ShortcutsHost): Shortcuts => {
    const { overlays, terms } = host;

    const focusedKey = (): string | undefined => host.focusedKey();

    const copySelection = (): void => {
        const sel = overlays.getSelection();
        if (!sel) {
            host.status(
                'select text first: drag inside a window (shift while a program owns the mouse)',
            );
            return;
        }
        const text = overlays.textOf(sel);
        if (!text.trim()) {
            host.status('nothing selected');
            return;
        }
        const title = host.defOf(sel.key)?.title ?? sel.key;
        announceCopy(host.status, text, `copied ${text.split('\n').length} lines from ${title}`);
    };

    const copyCwdOf = (key: string): void => {
        const cwd = host.defOf(key)?.shell.cwd?.();
        if (!cwd) host.status('no working directory to copy');
        else announceCopy(host.status, cwd, `copied cwd ${cwd}`);
    };

    const copyNoteText = (key: string): void => {
        const text = host.noteText(key);
        if (!text) host.status('nothing to copy');
        else announceCopy(host.status, text, `copied note ${noteIndexOf(key)}`);
    };

    /**
     * The window a click belongs to: its screen node's raise-aware owner,
     * else the chrome owner (frame/docked plate), else the point itself.
     * A screen node's DOM ancestry is creation order, not raise order.
     */
    const clickKeyOf = (event: MouseEvent): string | undefined => {
        const id = nodeIdOf(event);
        const screen = id?.endsWith(SCREEN_SUFFIX)
            ? host.keyAtPointer(event.clientX, event.clientY)
            : undefined;
        return screen ?? ownerKeyOf(event) ?? host.keyAtPointer(event.clientX, event.clientY);
    };

    document.addEventListener(
        'click',
        (event) => {
            // The minimap owns its corner: a pan-drag there never refocuses.
            if (insideEvent(event, MINIMAP_SELECTOR)) return;
            // Native chrome (frame/docked plates, incl. parked over a screen)
            // never refocuses from the click: its own press owns the gesture,
            // and window focus moves on grab (frames) or not at all (plates).
            const key = clickKeyOf(event);
            if (key && host.defOf(key)) {
                if (!host.inFrameChrome(event.clientX, event.clientY)) host.setFocused(key);
                return;
            }
            if (
                focusedKey() &&
                !insideEvent(event, CHROME_SELECTOR) &&
                !host.inFrameChrome(event.clientX, event.clientY)
            )
                host.setFocused(undefined);
        },
        true,
    );

    const keyTarget = (): { key: string; target: Controller } | undefined => {
        const key = focusedKey();
        if (!key) return undefined;
        const target = host.controllerOf(key);
        return target ? { key, target } : undefined;
    };

    /** An editable note owns its keys and paste: the app's chords do not apply. */
    const inEditable = (event: Event): boolean => insideEvent(event, EDITABLE_SELECTOR);

    /** Find and rename bars own their keys; chords above still apply. */
    const inTransientBar = (event: Event): boolean => insideEvent(event, BAR_SELECTOR);

    /** Run `fn` for the focused window; say what needs one when none is. */
    const withFocused = (action: string, fn: (key: string) => void) => (): void => {
        const key = focusedKey();
        if (key) fn(key);
        else needFocus(host.status, action);
    };

    const closeFocused = (): void => {
        const key = focusedKey();
        if (key) terms.removeTerminal(key);
        else host.status('nothing focused to close');
    };

    /** Focus and frame one window. */
    const focusAndFit = (key: string): void => {
        host.setFocused(key);
        host.fitTerminal(key);
    };

    /** Focus and frame the window at `index`, when it exists. */
    const focusIndex = (index: number): void => {
        const def = terms.defs[index];
        if (def) focusAndFit(def.key);
    };

    const cycleFocus = (step: number): void => {
        const count = terms.defs.length;
        if (!count) return;
        const index = terms.defs.findIndex((def) => def.key === focusedKey());
        focusIndex((index + step + count) % count);
    };

    /** Focus the next window with output since it was last focused, wrapping. */
    const focusUnread = (): void => {
        const { defs } = terms;
        const current = defs.findIndex((def) => def.key === focusedKey());
        for (let step = 1; step <= defs.length; step += 1) {
            const def = defs[(current + step) % defs.length];
            if (!def?.unread) continue;
            focusAndFit(def.key);
            return;
        }
        host.status('no unread output');
    };

    /** Ctrl+Shift chords reach the app; everything else belongs to the terminal.
     * Letters match the layout's own key, digits match the physical number row.
     */
    const CHORDS: Readonly<Record<string, () => void>> = {
        c: copySelection,
        t: () => void terms.addTerminal(focusedKey()),
        d: withFocused('duplicate it', (key) => terms.duplicateTerminal(key)),
        r: () => host.bars.openRename(),
        '?': () => host.bars.toggleHelp(),
        w: closeFocused,
        n: () => host.addNote(),
        b: () => host.toggleBroadcast(),
        f: () => host.find.toggle(),
        g: () => terms.tileAll(),
        u: focusUnread,
        z: () => terms.reopenClosed(),
        k: withFocused('open its keyboard', (key) => host.keyboard.toggle(key)),
        p: withFocused('open its panel', (key) => host.panel.toggle(key)),
    };

    const chordFor = (event: KeyboardEvent): (() => void) | undefined => {
        if (!event.ctrlKey || !event.shiftKey || event.altKey || event.metaKey) return undefined;
        if (event.key === 'ArrowRight') return () => cycleFocus(1);
        if (event.key === 'ArrowLeft') return () => cycleFocus(-1);
        if (event.code === 'Equal') return () => host.adjustFont(1);
        if (event.code === 'Minus') return () => host.adjustFont(-1);
        if (event.code === 'Slash') return () => host.bars.toggleHelp();
        const digit = /^Digit(\d)$/.exec(event.code);
        if (digit)
            return digit[1] === '0' ? () => host.fitAll() : () => focusIndex(Number(digit[1]) - 1);
        return CHORDS[event.key.toLowerCase()];
    };

    document.addEventListener(
        'keydown',
        (event) => {
            // An IME is composing: every key belongs to the candidate window, and
            // Enter there commits the composition, not the shell's line.
            if (overlays.isComposing() || event.isComposing || event.key === 'Process') return;
            // An editable note owns its keys: its own copy and the browser's
            // editing shortcuts are not the app's chords.
            if (inEditable(event)) return;
            // The help card owns Esc: it closes without releasing the terminal.
            if (host.bars.helpOpen() && event.key === 'Escape') {
                event.preventDefault();
                host.bars.closeHelp();
                return;
            }
            const chord = chordFor(event);
            if (chord) {
                event.preventDefault();
                event.stopPropagation();
                chord();
                return;
            }
            // The a11y mirror (and minimap chip) keep their keys: typing on a
            // focused mirror item must not reach the shell behind it.
            if (insideEvent(event, MIRROR_SELECTOR)) return;
            if (inTransientBar(event)) return;
            const focused = keyTarget();
            if (!focused) return;
            if (event.key === 'Escape') {
                event.preventDefault();
                // The first Esc only drops the selection; the second frees the camera.
                if (overlays.getSelection()) {
                    overlays.clearSelection();
                    host.status('selection cleared');
                } else host.setFocused(undefined);
                return;
            }
            if (host.broadcastOn()) {
                for (const def of terms.defs) host.controllerOf(def.key)?.key(event);
                event.preventDefault();
                return;
            }
            if (focused.target.key(event)) event.preventDefault();
        },
        true,
    );

    document.addEventListener('keyup', (event) => {
        const key = focusedKey();
        if (!key) return;
        // Key releases are kitty held-key events: only simulated TUI apps track
        // them. A real PTY never negotiated release reporting, and fish/bash
        // re-read the release CSI as a second keypress.
        if (host.broadcastOn()) {
            for (const def of terms.defs)
                if (def.kind === 'sim') host.controllerOf(def.key)?.keyup(event);
            return;
        }
        if (host.defOf(key)?.kind === 'sim') host.controllerOf(key)?.keyup(event);
    });

    document.addEventListener(
        'paste',
        (event) => {
            if (!keyTarget()) return;
            if (inEditable(event) || inTransientBar(event)) return;
            const text = event.clipboardData?.getData('text');
            if (!text) return;
            // Each session frames the paste only if its program negotiated it.
            for (const def of host.focusedDefs())
                host.controllerOf(def.key)?.input(def.shell.paste(text));
            event.preventDefault();
        },
        true,
    );

    return { copySelection, copyCwdOf, copyNoteText };
};
