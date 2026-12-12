import { chromeTheme, type ChromeTheme } from './theme';

/**
 * The Theme menu: choose the minimal base or the friendly variation. The
 * choice applies live through the host, persists across reloads, and turns
 * a temporary `?theme=` experiment into the saved choice.
 */

const THEME_KEY = 'zoom-terminal:theme-v1';

type ChromeThemeHost = {
    readonly minimal: HTMLElement;
    readonly friendly: HTMLElement;
    apply(name: ChromeTheme): void;
    status(text: string): void;
};

export const mountChromeTheme = (host: ChromeThemeHost): void => {
    const items: Record<ChromeTheme, HTMLElement> = {
        minimal: host.minimal,
        friendly: host.friendly,
    };

    const paint = (): void => {
        const current = chromeTheme();
        for (const name of ['minimal', 'friendly'] as const) {
            const checked = name === current;
            items[name].setAttribute('aria-checked', String(checked));
            items[name].setAttribute('aria-pressed', String(checked));
        }
    };

    const choose = (name: ChromeTheme): void => {
        document.documentElement.dataset['theme'] = name;
        try {
            localStorage.setItem(THEME_KEY, name);
            const url = new URL(location.href);
            if (url.searchParams.has('theme')) {
                url.searchParams.delete('theme');
                history.replaceState(null, '', url);
            }
        } catch {
            // Storage can be blocked: the live switch still applies.
        }
        host.apply(name);
        paint();
        host.status(`theme: ${name}`);
    };

    host.minimal.addEventListener('click', () => choose('minimal'));
    host.friendly.addEventListener('click', () => choose('friendly'));
    paint();
};
