/**
 * The header theme switch: `minimal` is the quiet base, `friendly` softens
 * borders and adds translucent gradients. Canvas tokens are chosen when
 * theme.ts loads, so switching stores the choice and reloads to re-tokenize
 * the whole space; the layout and mode survive the reload.
 */

const THEME_KEY = 'zoom-terminal:theme-v1';

type ChromeTheme = 'minimal' | 'friendly';

const current = (): ChromeTheme =>
    document.documentElement.dataset['theme'] === 'friendly' ? 'friendly' : 'minimal';

export const mountChromeTheme = (button: HTMLElement): void => {
    const paint = (): void => {
        const theme = current();
        button.textContent = theme;
        button.setAttribute('aria-pressed', String(theme === 'friendly'));
        button.title =
            theme === 'minimal'
                ? 'Theme: minimal — click for the friendly variation'
                : 'Theme: friendly — click for the minimal base';
        button.setAttribute('aria-label', button.title);
    };

    button.addEventListener('click', () => {
        const next = current() === 'minimal' ? 'friendly' : 'minimal';
        try {
            localStorage.setItem(THEME_KEY, next);
            // A URL theme is a temporary experiment; the click becomes the
            // saved choice, so do not let the old parameter win on reload.
            const url = new URL(location.href);
            if (url.searchParams.has('theme')) {
                url.searchParams.delete('theme');
                history.replaceState(null, '', url);
            }
        } catch {
            // Storage can be blocked; the reload still applies the in-memory
            // dataset, and the next click toggles back.
        }
        document.documentElement.dataset['theme'] = next;
        paint();
        location.reload();
    });

    paint();
};
