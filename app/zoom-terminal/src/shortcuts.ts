import type { TerminalTuiSpaceController } from 'spacegraphjs/terminal';
import type { Bars } from './bars';
import type { Commands } from './commands';
import { commandAt } from './commands';
import type { TermDef } from './layout';
import type { Overlays } from './overlays';
import type { Terms } from './terms';
import { SCREEN_SUFFIX } from './node-ids';
import {
    BAR_SELECTOR,
    CHROME_SELECTOR,
    EDITABLE_SELECTOR,
    MINIMAP_SELECTOR,
    MIRROR_SELECTOR,
    PALETTE_SELECTOR,
    insideEvent,
    nodeIdOf,
    ownerKeyOf,
} from './util';

/**
 * Keyboard and click routing: click-to-focus, the Ctrl+Shift chords (from
 * commands.ts), and forwarding the rest (plus key releases and pastes) to
 * the focused session — or to every session while broadcast is on.
 * Pointer gestures (drag, wheel, mouse reports) live in pointer.ts; the
 * bars the chords open (find, rename, help) keep their own modules.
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
    /** The help card owns Esc while it is open. */
    bars: Pick<Bars, 'helpOpen' | 'closeHelp'>;
    /** Plain keys while Esc leaves the keyboard to the camera. */
    cameraMode(event: KeyboardEvent): boolean;
};

export type Shortcuts = {
    copySelection(): void;
    copyCwdOf(key: string): void;
    copyNoteText(key: string): void;
};

export const mountShortcuts = (host: ShortcutsHost, commands: Commands): Shortcuts => {
    const focusedKey = (): string | undefined => host.focusedKey();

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
            // The minimap and the palette own their corners: neither refocuses.
            if (insideEvent(event, MINIMAP_SELECTOR) || insideEvent(event, PALETTE_SELECTOR))
                return;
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

    document.addEventListener(
        'keydown',
        (event) => {
            // An IME is composing: every key belongs to the candidate window, and
            // Enter there commits the composition, not the shell's line.
            if (host.overlays.isComposing() || event.isComposing || event.key === 'Process') return;
            // The palette owns its keys, including Escape, Enter and arrows.
            if (insideEvent(event, PALETTE_SELECTOR)) return;
            // An editable note owns its keys: its own copy and the browser's
            // editing shortcuts are not the app's chords.
            if (inEditable(event)) return;
            // The help card owns Esc: it closes without releasing the terminal.
            if (host.bars.helpOpen() && event.key === 'Escape') {
                event.preventDefault();
                host.bars.closeHelp();
                return;
            }
            // With no window focused, Esc released the keyboard to the camera:
            // its plain keys (F, Shift+F, Backspace, Ctrl+Z) apply here, while
            // Ctrl+Shift+Z redoes instead of reopening; other chords still run.
            if (!focusedKey() && !inTransientBar(event) && host.cameraMode(event)) {
                event.preventDefault();
                event.stopPropagation();
                return;
            }
            const chord = commandAt(commands.entries, event);
            if (chord) {
                event.preventDefault();
                event.stopPropagation();
                chord.command.run(chord.argument);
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
                if (host.overlays.getSelection()) {
                    host.overlays.clearSelection();
                    host.status('selection cleared');
                } else host.setFocused(undefined);
                return;
            }
            if (host.broadcastOn()) {
                for (const def of host.terms.defs) host.controllerOf(def.key)?.key(event);
                event.preventDefault();
                return;
            }
            if (focused.target.key(event)) event.preventDefault();
        },
        true,
    );

    document.addEventListener('keyup', (event) => {
        if (insideEvent(event, PALETTE_SELECTOR)) return;
        const key = focusedKey();
        if (!key) return;
        // Key releases are kitty held-key events: only simulated TUI apps track
        // them. A real PTY never negotiated release reporting, and fish/bash
        // re-read the release CSI as a second keypress.
        if (host.broadcastOn()) {
            for (const def of host.terms.defs)
                if (def.kind === 'sim') host.controllerOf(def.key)?.keyup(event);
            return;
        }
        if (host.defOf(key)?.kind === 'sim') host.controllerOf(key)?.keyup(event);
    });

    document.addEventListener(
        'paste',
        (event) => {
            if (!keyTarget()) return;
            if (insideEvent(event, PALETTE_SELECTOR)) return;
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

    return {
        copySelection: commands.copySelection,
        copyCwdOf: commands.copyCwdOf,
        copyNoteText: commands.copyNoteText,
    };
};
