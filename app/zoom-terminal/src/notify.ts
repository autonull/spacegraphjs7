import { storeJson, storedJson } from '@spacegraphjs/renderer';
import { setPressed } from './util';

/**
 * Hidden-tab notices: one desktop notification for unread windows while
 * the page is not visible. The permission is asked once, output is
 * coalesced into the latest unread set, and the focused window never
 * notifies. The choice persists; a stored "on" follows a browser denial
 * down instead of overriding it.
 */

const NOTIFY_KEY = 'zoom-terminal:notify';
const COALESCE_MS = 250;

type NotifyHost = {
    readonly toggle: HTMLButtonElement;
    /** Titles of unread windows that are not the focused one. */
    unreadTitles(): readonly string[];
    status(text: string): void;
};

export type Notifications = {
    /** A window printed something: at most one notice per output burst. */
    output(): void;
};

const supported = (): boolean => typeof Notification !== 'undefined';

export const mountNotifications = (host: NotifyHost): Notifications => {
    const denied = (): boolean => supported() && Notification.permission === 'denied';
    let enabled = supported() && storedJson(NOTIFY_KEY) === true && !denied();
    let pending: ReturnType<typeof setTimeout> | undefined;
    let shown: Notification | undefined;

    const close = (): void => {
        clearTimeout(pending);
        pending = undefined;
        shown?.close();
        shown = undefined;
    };

    const setEnabled = (next: boolean): void => {
        enabled = next;
        setPressed(host.toggle, next);
        storeJson(NOTIFY_KEY, next);
        if (!next) close();
    };

    const grant = async (): Promise<boolean> => {
        if (!supported()) return false;
        if (Notification.permission === 'granted') return true;
        if (Notification.permission === 'denied') return false;
        return (await Notification.requestPermission()) === 'granted';
    };

    setPressed(host.toggle, enabled);

    const show = (): void => {
        pending = undefined;
        const titles = host.unreadTitles();
        if (!enabled || !document.hidden || !titles.length || Notification.permission !== 'granted')
            return;
        shown?.close();
        const notice = new Notification('zooming terminal', {
            body: `${titles.length} unread — ${titles.slice(0, 3).join(', ')}`,
            tag: 'zoom-terminal',
        });
        notice.onclick = () => {
            window.focus();
            notice.close();
        };
        shown = notice;
    };

    host.toggle.addEventListener('click', () => {
        void (async () => {
            if (enabled) {
                setEnabled(false);
                host.status('hidden-tab notices off');
                return;
            }
            if (!(await grant())) {
                setEnabled(false);
                host.status('notifications blocked by the browser');
                return;
            }
            setEnabled(true);
            host.status('hidden-tab notices on — unread windows notify while the tab is hidden');
        })();
    });

    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) close();
    });

    return {
        output: () => {
            if (!enabled || !document.hidden) return;
            clearTimeout(pending);
            pending = setTimeout(show, COALESCE_MS);
        },
    };
};
