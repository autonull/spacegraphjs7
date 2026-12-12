import type { StatusSeam } from './host';
import type { Terms } from './terms';

/**
 * The header mode chip: the system shell, or explicitly simulated shells. `paint`
 * is the host's chrome reaction (term swaps); a click retries the PTY host
 * without replacing existing simulated windows.
 */

type ModeChip = { paint(): void };

type ModeChipHost = StatusSeam & {
    readonly chip: HTMLElement;
    terms: Pick<Terms, 'mode' | 'ptyShell' | 'defs' | 'probePty' | 'useMode'>;
};

export const mountModeChip = (host: ModeChipHost): ModeChip => {
    let probing = false;

    const paint = (): void => {
        if (probing) {
            host.chip.dataset['busy'] = 'true';
            host.chip.textContent = 'pty · checking';
            host.chip.setAttribute('aria-label', 'Checking the system shell host');
            host.chip.title = 'Checking the system shell host…';
            return;
        }
        delete host.chip.dataset['busy'];
        const pty = host.terms.mode() === 'pty';
        const shell = host.terms.ptyShell();
        const name = shell?.split('/').pop() ?? 'shell';
        const anyPty = host.terms.defs.some((def) => def.kind === 'pty');
        host.chip.dataset['mode'] = pty ? 'pty' : 'sim';
        host.chip.textContent = !pty
            ? 'sim'
            : !shell
              ? 'pty · connecting'
              : anyPty
                ? `pty · ${name}`
                : `pty ready · ${name}`;
        host.chip.setAttribute(
            'aria-label',
            !pty
                ? 'Simulated shells — retry the system shell host'
                : !shell
                  ? 'System shell host not answering — click to retry'
                  : `System shell ${name} ready — new terminals use it`,
        );
        host.chip.title = !pty
            ? 'Simulated shells — click to retry the PTY host, or run `pnpm run zoomterminal`'
            : !shell
              ? 'PTY host not answering — click to retry, or run `pnpm run zoomterminal`'
              : `System shell via the PTY host (${shell}) — new terminals use it`;
    };

    /** Probe the host; from sim, a live host makes new terminals real. */
    const retry = async (): Promise<void> => {
        if (probing) return;
        probing = true;
        host.chip.setAttribute('aria-busy', 'true');
        paint();
        host.status('probing for the system shell…');
        const online = await host.terms.probePty();
        probing = false;
        host.chip.removeAttribute('aria-busy');
        if (online) host.terms.useMode('pty');
        paint();
        host.status(
            online
                ? `system shell online — ${host.terms.ptyShell() ?? '$SHELL'}; new terminals use it`
                : 'system shell host not answering — check the dev server log',
        );
    };

    host.chip.addEventListener('click', () => void retry());
    return { paint };
};
