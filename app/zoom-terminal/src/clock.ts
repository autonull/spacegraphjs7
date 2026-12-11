import type { TerminalTuiSpaceController } from 'spacegraphjs/terminal';
import type { Find } from './find';
import type { FramesHandle } from './frames';
import type { TermDef } from './layout';
import type { Terms } from './terms';
import { copyToClipboard } from './util';

/**
 * The host clock: every 100ms while visible, advance each session's app,
 * drain simulated shell jobs, ship clipboard output, and close windows
 * whose program (or transport) is gone. Focus/find/chrome reactions ride
 * the host callbacks; this module owns only the cadence and the sweep.
 */

export type ClockHost = {
    terms: Terms;
    space(): TerminalTuiSpaceController | undefined;
    find: Pick<Find, 'refreshIfActive'>;
    frames(): FramesHandle | undefined;
    markOutput(def: TermDef): void;
    repaint(): void;
    status(text: string): void;
};

export const mountClock = (host: ClockHost): void => {
    setInterval(() => {
        const space = host.space();
        if (document.visibilityState !== 'visible' || !space) return;
        const now = Date.now();
        let chrome = false;
        // Iterate a snapshot: closing a window below splices terms.defs.
        for (const def of [...host.terms.defs]) {
            const controller = space.controller(def.key);
            if (!controller) continue;
            const ticked = def.shell.tick(now);
            const redrawn = def.shell.redrawn?.() ?? false;
            controller.advance(100);
            if (ticked) host.markOutput(def);
            if (ticked || redrawn) {
                controller.refreshFromApp(true);
                chrome = true;
                // A redrawn sim view moves find highlights with it (scroll).
                if (host.find.refreshIfActive(def.key)) host.repaint();
            }
            for (const text of controller.copied()) {
                void copyToClipboard(text);
                host.status(`copied: ${text.slice(0, 48)}`);
            }
            // A window whose program is gone — or whose transport died (A1) —
            // has nothing left to show: close it rather than leave a frozen
            // frame. Disconnected windows stay capturable for undo-close.
            if (def.shell.exited() || def.shell.disconnected?.()) {
                host.terms.removeTerminal(def.key);
                chrome = true;
            }
        }
        if (chrome) host.frames()?.syncChrome();
    }, 100);
};
