/** One polite aria-live channel shared by the graph mirror, reading surface and host chrome. */
export type Announcer = {
    announce(message: string): void;
    destroy(): void;
};

/** Separates the clear and the write so screen readers see a fresh mutation of repeated text. */
export type AnnounceScheduler = (run: () => void) => void;

export type AnnouncerOptions = {
    /** Defaults to a macrotask; tests inject a manual scheduler to observe the queue deterministically. */
    readonly schedule?: AnnounceScheduler;
};

const HIDDEN_STYLE =
    'position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;' +
    'clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap;border:0;';

/** Adopts an existing region, or owns a visually hidden one appended to the document. */
export const createAnnouncer = (
    region?: HTMLElement,
    options: AnnouncerOptions = {},
): Announcer => {
    const owned = !region;
    const live = region ?? document.createElement('div');
    if (owned) {
        live.setAttribute('style', HIDDEN_STYLE);
        document.body.append(live);
    }
    live.setAttribute('role', 'status');
    live.setAttribute('aria-live', 'polite');
    live.setAttribute('aria-atomic', 'true');

    const schedule = options.schedule ?? ((run: () => void) => void setTimeout(run, 0));
    const queue: string[] = [];
    let scheduled = false;
    let disposed = false;

    const pump = (): void => {
        scheduled = false;
        if (disposed || queue.length === 0) return;
        if (live.textContent) {
            live.textContent = '';
            schedule(pump);
            scheduled = true;
            return;
        }
        live.textContent = queue.shift()!;
        if (queue.length) {
            schedule(pump);
            scheduled = true;
        }
    };

    return {
        announce: (message: string): void => {
            if (disposed || !message) return;
            queue.push(message);
            if (!scheduled) {
                scheduled = true;
                schedule(pump);
            }
        },
        destroy: (): void => {
            disposed = true;
            queue.length = 0;
            live.textContent = '';
            if (owned) live.remove();
        },
    };
};
