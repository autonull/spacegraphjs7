import { storeJson, storedJson } from '@spacegraphjs/renderer';
import { setPressed } from './util';

/**
 * The installed shell: the manifest, the service worker and the install
 * affordance, plus the summon that a shell shortcut or a `web+zt` link
 * carries into the palette. A browser install has no tray and no global
 * hotkey; the protocol handler and the manifest shortcuts are its summon.
 */

const INSTALLED_KEY = 'zoom-terminal:installed';

type LaunchParams = { readonly targetURL?: string };
type LaunchQueue = { setConsumer(consumer: (params: LaunchParams) => void): void };
type InstallPrompt = Event & {
    prompt(): Promise<void>;
    userChoice: Promise<{ readonly outcome: 'accepted' | 'dismissed' }>;
};

declare global {
    interface Window {
        /** Chrome's launch queue: a shortcut launch of the running app. */
        readonly launchQueue?: LaunchQueue;
    }
}

/** The palette query a launch asks for: `?palette=` wins over `?summon`. */
export const summonQuery = (search: string): string | undefined => {
    const params = new URLSearchParams(search);
    const palette = params.get('palette');
    if (palette !== null) return palette;
    return params.has('summon') ? '' : undefined;
};

const standalone = (): boolean => matchMedia('(display-mode: standalone)').matches;

type ShellHost = {
    readonly toggle: HTMLButtonElement;
    /** Summon the palette, with the query a shell shortcut carried. */
    summon(query: string): void;
    status(text: string): void;
};

export type Shell = {
    /** Consume the launch the URL asked for, once the wall is booted. */
    ready(): void;
};

export const mountShell = (host: ShellHost): Shell => {
    const installed = (): boolean => standalone() || storedJson(INSTALLED_KEY) === true;
    const paint = (): void => setPressed(host.toggle, installed());
    let prompt: InstallPrompt | undefined;
    let pending = summonQuery(location.search);

    paint();

    // The shell's own cache: the network first, so an edit is never stale.
    if ('serviceWorker' in navigator)
        navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => undefined);

    window.addEventListener('beforeinstallprompt', (event) => {
        event.preventDefault();
        prompt = event as InstallPrompt;
    });
    window.addEventListener('appinstalled', () => {
        storeJson(INSTALLED_KEY, true);
        prompt = undefined;
        paint();
        host.status('installed — open it from the launcher');
    });
    matchMedia('(display-mode: standalone)').addEventListener('change', paint);

    // A shortcut launch of the running app carries its URL here; the `web+zt`
    // protocol handler lands on the same query.
    window.launchQueue?.setConsumer((params) => {
        const query = params.targetURL ? summonQuery(new URL(params.targetURL).search) : undefined;
        if (query !== undefined) host.summon(query);
    });

    host.toggle.addEventListener('click', () => {
        void (async () => {
            if (installed()) {
                host.status('installed already — open it from the launcher');
                return;
            }
            const install = prompt;
            if (!install) {
                host.status('this browser cannot install the app');
                return;
            }
            prompt = undefined;
            await install.prompt();
            const { outcome } = await install.userChoice;
            host.status(
                outcome === 'accepted'
                    ? 'installing — the wall opens standalone'
                    : 'install dismissed',
            );
            paint();
        })();
    });

    return {
        ready: () => {
            const query = pending;
            pending = undefined;
            if (query === undefined) return;
            const url = new URL(location.href);
            url.searchParams.delete('palette');
            url.searchParams.delete('summon');
            history.replaceState(history.state, '', url);
            host.summon(query);
        },
    };
};
