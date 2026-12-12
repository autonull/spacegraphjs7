import type { Find } from './find';
import type { FramesHandle } from './frames';
import type { SpaceSeam, StatusSeam } from './host';
import type { TermDef } from './layout';
import type { Terms } from './terms';
import { announceCopy } from './util';

/**
 * The host clock: every 100ms while visible, advance each session's app,
 * drain simulated shell jobs, ship clipboard output, close windows whose
 * program is gone, and report a lost transport once. Focus/find/chrome
 * reactions ride the host callbacks; this module owns only the cadence and
 * the sweep.
 */

type ClockHost = SpaceSeam &
    StatusSeam & {
        terms: Terms;
        find: Pick<Find, 'refreshIfActive'>;
        frames(): FramesHandle | undefined;
        markOutput(def: TermDef): void;
        repaint(): void;
    };

export const mountClock = (host: ClockHost): void => {
    /** Windows already told their transport is gone (once each). */
    const reported = new WeakSet<TermDef>();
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
            for (const text of controller.copied())
                announceCopy(host.status, text, `copied: ${text.slice(0, 48)}`);
            // A window whose program is gone has nothing left to show: close
            // it. A lost transport keeps its last screen and the disconnect
            // notice, so a host restart can never empty the space.
            if (def.shell.exited()) {
                host.terms.removeTerminal(def.key);
                chrome = true;
            } else if (def.shell.disconnected?.() && !reported.has(def)) {
                reported.add(def);
                host.status(
                    `${def.title} disconnected — Ctrl+Shift+W closes, Ctrl+Shift+Z reopens`,
                );
            } else if (def.shell.detached?.() && !reported.has(def)) {
                reported.add(def);
                host.status(`${def.title} detached — type there to reattach`);
            }
        }
        if (chrome) host.frames()?.syncChrome();
    }, 100);
};
