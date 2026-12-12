import type { Terms } from './terms';

/**
 * The header mode chip: the system shell, or the simulated fallback. `paint`
 * is the host's chrome reaction (term swaps); a click retries the PTY host
 * without replacing existing simulated windows.
 */

export type ModeChip = { paint(): void };

export type ModeChipHost = {
    readonly chip: HTMLElement;
    terms: Pick<Terms, 'mode' | 'ptyShell' | 'defs' | 'probePty'>;
    status(text: string): void;
};

export const mountModeChip = (host: ModeChipHost): ModeChip => {
    const paint = (): void => {
        const shell = host.terms.ptyShell();
        const name = shell?.split('/').pop() ?? 'shell';
        const ready = host.terms.mode() === 'pty';
        const anyPty = host.terms.defs.some((def) => def.kind === 'pty');
        host.chip.dataset['mode'] = ready ? 'pty' : 'sim';
        host.chip.textContent = ready ? (anyPty ? `pty · ${name}` : `pty ready · ${name}`) : 'sim';
        host.chip.setAttribute(
            'aria-label',
            ready
                ? `System shell ${name} ready — new terminals use it`
                : 'Simulated shells — retry the system shell host',
        );
        host.chip.title = ready
            ? `System shell via the PTY host (${shell ?? '$SHELL'}) — new terminals use it`
            : 'Simulated shells — click to retry the PTY host, or run `pnpm --dir app/zoom-terminal run dev`';
    };

    const retry = async (): Promise<void> => {
        if (host.terms.mode() === 'pty') {
            host.status(`system shell: ${host.terms.ptyShell() ?? '$SHELL'}`);
            return;
        }
        host.status('probing for the system shell…');
        const online = await host.terms.probePty(true);
        paint();
        host.status(
            online
                ? `system shell online — ${host.terms.ptyShell() ?? '$SHELL'}; new terminals use it`
                : 'system shell still offline — run `pnpm --dir app/zoom-terminal run dev`',
        );
    };

    host.chip.addEventListener('click', () => void retry());
    return { paint };
};
