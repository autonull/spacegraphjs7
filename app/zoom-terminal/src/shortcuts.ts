import type { TerminalTuiSpaceController } from 'spacegraphjs/terminal';
import type { Bars } from './bars';
import type { Find } from './find';
import type { TermDef } from './layout';
import type { Overlays } from './overlays';
import type { Terms } from './terms';
import { announceCopy, insideEvent, nodeIdOf, ownerKeyOf } from './util';

/**
 * Keyboard and click routing: click-to-focus, the Ctrl+Shift chords, and
 * forwarding the rest (plus key releases and pastes) to the focused
 * session — or to every session while broadcast is on. Pointer gestures
 * (drag, wheel, mouse reports) live in pointer.ts; the bars the chords
 * open (find, rename, help) keep their own modules.
 */

type Controller = NonNullable<ReturnType<TerminalTuiSpaceController['controller']>>;

export type ShortcutsHost = {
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

/** The help card's rows (`<dt>` cell HTML, description HTML), beside the chords they describe. */
export const SHORTCUT_HELP: readonly (readonly [string, string])[] = [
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
    ['<kbd>Ctrl+Shift+?</kbd>', 'this card · <kbd>Esc</kbd> closes'],
    ['click', 'type in a terminal · <kbd>Esc</kbd> releases'],
    ['drag head', 'move window · drag satellite head to park it (side toggle unparks)'],
    ['drag corner', 'resize grid · <kbd>Shift</kbd>-drag = font size'],
    ['dblclick head', 'dive to reading scale'],
    ['dblclick text', 'select word'],
    ['triple-click text', 'select line'],
    ['wheel', 'scroll history · <kbd>Shift</kbd>+wheel pages'],
];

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
        else announceCopy(host.status, text, `copied note ${key.replace('note:', '')}`);
    };

    document.addEventListener(
        'click',
        (event) => {
            // The minimap owns its corner: a pan-drag there never refocuses.
            if (insideEvent(event, '.sg-minimap')) return;
            // A screen node's DOM ancestry is creation order, not raise
            // order: when the click owner is a screen node, the geometry
            // (raise-aware) decides which window was clicked. Native chrome
            // (frame/docked plates, incl. parked over a screen) never
            // refocuses from the click: its own press owns the gesture, and
            // window focus moves on grab (frames) or not at all (plates).
            const key =
                (nodeIdOf(event)?.endsWith(':screen')
                    ? host.keyAtPointer(event.clientX, event.clientY)
                    : undefined) ||
                ownerKeyOf(event) ||
                host.keyAtPointer(event.clientX, event.clientY) ||
                '';
            if (key && host.defOf(key)) {
                if (!host.inFrameChrome(event.clientX, event.clientY)) host.setFocused(key);
                return;
            }
            if (
                focusedKey() &&
                !insideEvent(event, '.meta-widget, header') &&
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
    const inEditable = (event: Event): boolean =>
        insideEvent(event, '[data-meta-body], [contenteditable="true"]');

    /** Find and rename bars own their keys; chords above still apply. */
    const inTransientBar = (event: Event): boolean => insideEvent(event, '#findbar, #renamebar');

    /** Run `fn` for the focused window, when there is one. */
    const withFocused = (fn: (key: string) => void) => (): void => {
        const key = focusedKey();
        if (key) fn(key);
    };

    const closeFocused = (): void => {
        const key = focusedKey();
        if (key) terms.removeTerminal(key);
        else host.status('nothing focused to close');
    };

    const cycleFocus = (step: number): void => {
        if (!terms.defs.length) return;
        const index = terms.defs.findIndex((def) => def.key === focusedKey());
        const next = terms.defs[(index + step + terms.defs.length) % terms.defs.length];
        if (next) {
            host.setFocused(next.key);
            host.fitTerminal(next.key);
        }
    };

    const focusNth = (n: number): void => {
        const def = terms.defs[n - 1];
        if (!def) return;
        host.setFocused(def.key);
        host.fitTerminal(def.key);
    };

    /** Ctrl+Shift chords reach the app; everything else belongs to the terminal.
     * Letters match the layout's own key, digits match the physical number row.
     */
    const CHORDS: Readonly<Record<string, () => void>> = {
        c: copySelection,
        t: () => void terms.addTerminal(focusedKey()),
        d: withFocused((key) => terms.duplicateTerminal(key)),
        r: () => host.bars.openRename(),
        '?': () => host.bars.toggleHelp(),
        w: closeFocused,
        n: () => host.addNote(),
        b: () => host.toggleBroadcast(),
        f: () => host.find.toggle(),
        g: () => terms.tileAll(),
        z: () => terms.reopenClosed(),
        k: withFocused((key) => host.keyboard.toggle(key)),
        p: withFocused((key) => host.panel.toggle(key)),
    };

    const chordFor = (event: KeyboardEvent): (() => void) | undefined => {
        if (!event.ctrlKey || !event.shiftKey || event.altKey || event.metaKey) return undefined;
        if (event.key === 'ArrowRight') return () => cycleFocus(1);
        if (event.key === 'ArrowLeft') return () => cycleFocus(-1);
        if (event.code === 'Equal') return () => host.adjustFont(1);
        if (event.code === 'Minus') return () => host.adjustFont(-1);
        if (event.code === 'Slash') return () => host.bars.toggleHelp();
        const digit = /^Digit(\d)$/.exec(event.code);
        if (digit) return digit[1] === '0' ? () => host.fitAll() : () => focusNth(Number(digit[1]));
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
            if (insideEvent(event, '[data-sg-a11y-mirror], .sg-minimap')) return;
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
        if (!focusedKey()) return;
        // Key releases are kitty held-key events: only simulated TUI apps track
        // them. A real PTY never negotiated release reporting, and fish/bash
        // re-read the release CSI as a second keypress.
        if (host.broadcastOn()) {
            for (const def of terms.defs)
                if (def.kind === 'sim') host.controllerOf(def.key)?.keyup(event);
            return;
        }
        const key = focusedKey()!;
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
