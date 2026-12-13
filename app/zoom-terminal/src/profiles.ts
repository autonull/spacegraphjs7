import type { TermDef } from './layout';
import { profileOf } from './layout';
import { needFocus } from './util';
import { wall, type Profile } from './workspace';

/**
 * Saved profiles: the focused window's launch settings under its title.
 * Save, launch and restart live in the Terminal menu; the profile bar
 * lists the saved commands and launches one on click.
 */

type ProfilesHost = {
    readonly bar: HTMLElement;
    readonly list: HTMLElement;
    readonly cancelButton: HTMLElement;
    defOf(key: string): TermDef | undefined;
    focusedKey(): string | undefined;
    addFromProfile(profile: Profile): void;
    restart(key: string): void;
    status(text: string): void;
    focusIme(): void;
};

export type Profiles = {
    save(): void;
    open(): void;
    close(): void;
    restartFocused(): void;
};

export const mountProfiles = (host: ProfilesHost): Profiles => {
    const { bar, list } = host;
    let open = false;

    const saved = (): readonly Profile[] => wall.doc().profiles;

    const close = (focus = true): void => {
        if (!open) return;
        open = false;
        bar.hidden = true;
        list.replaceChildren();
        if (focus) host.focusIme();
    };

    const save = (): void => {
        const key = host.focusedKey();
        const def = key ? host.defOf(key) : undefined;
        if (!def) {
            needFocus(host.status, 'save it as a profile');
            return;
        }
        const profile = profileOf(def);
        wall.write({
            profiles: [...saved().filter((entry) => entry.title !== profile.title), profile],
        });
        host.status(`saved profile ${profile.title}`);
    };

    const launch = (profile: Profile): void => {
        close(false);
        host.addFromProfile(profile);
        host.focusIme();
    };

    const options = (): HTMLElement[] => [...list.querySelectorAll<HTMLElement>('button')];

    const move = (step: number): void => {
        const items = options();
        const index = items.indexOf(document.activeElement as HTMLElement);
        items[(index + step + items.length) % items.length]?.focus();
    };

    const paint = (): void => {
        list.replaceChildren(
            ...saved().map((profile) => {
                const button = document.createElement('button');
                button.type = 'button';
                button.setAttribute('role', 'option');
                button.title = `New terminal from ${profile.title}`;
                button.textContent = profile.title;
                button.addEventListener('click', () => launch(profile));
                return button;
            }),
        );
    };

    const openBar = (): void => {
        if (!saved().length) {
            host.status('no profiles yet — save one first');
            return;
        }
        open = true;
        paint();
        bar.hidden = false;
        options()[0]?.focus();
    };

    const restartFocused = (): void => {
        const key = host.focusedKey();
        if (key) host.restart(key);
        else needFocus(host.status, 'restart it');
    };

    list.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
            event.preventDefault();
            close();
            return;
        }
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
        event.preventDefault();
        move(event.key === 'ArrowDown' ? 1 : -1);
    });
    host.cancelButton.addEventListener('click', () => close());

    return { save, open: openBar, close, restartFocused };
};
