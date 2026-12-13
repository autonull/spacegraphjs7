import { chromeTheme, type ChromeTheme } from './theme';
import { wall } from './workspace';

/**
 * The Theme menu: choose the minimal base or the friendly variation. The
 * choice applies live through the host, persists across reloads, and turns
 * a temporary `?theme=` experiment into the saved choice.
 */

type ChromeThemeHost = {
    readonly minimal: HTMLElement;
    readonly friendly: HTMLElement;
    apply(name: ChromeTheme): void;
    status(text: string): void;
};

export const mountChromeTheme = (host: ChromeThemeHost) => {
    const items: Record<ChromeTheme, HTMLElement> = {
        minimal: host.minimal,
        friendly: host.friendly,
    };

    const paint = (): void => {
        for (const [name, item] of Object.entries(items)) {
            const checked = name === chromeTheme();
            item.setAttribute('aria-checked', String(checked));
            item.setAttribute('aria-pressed', String(checked));
        }
    };

    /** Show a theme live: the document, the stylesheet and the menu follow. */
    const show = (name: ChromeTheme): void => {
        document.documentElement.dataset['theme'] = name;
        host.apply(name);
        paint();
    };

    const choose = (name: ChromeTheme): void => {
        // The document is the source of truth; the hint beside it only lets
        // the inline boot script paint the saved theme before this module runs.
        wall.setTheme(name);
        show(name);
        const url = new URL(location.href);
        if (url.searchParams.has('theme')) {
            url.searchParams.delete('theme');
            history.replaceState(null, '', url);
        }
        host.status(`theme: ${name}`);
    };

    /** Boot: adopt the document's theme unless a `?theme=` experiment runs. */
    const syncSaved = (): void => {
        const saved = wall.doc().theme;
        if (new URLSearchParams(location.search).has('theme') || saved === chromeTheme()) return;
        // Rewrite the hint too: the next load paints the saved theme first.
        wall.setTheme(saved);
        show(saved);
    };

    host.minimal.addEventListener('click', () => choose('minimal'));
    host.friendly.addEventListener('click', () => choose('friendly'));
    paint();
    return { paint, syncSaved };
};
