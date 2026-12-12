import type { StatusSeam } from './host';
import type { NotesController } from './notes';
import { setPressed } from './util';

/**
 * The header notes lock: one optional global read-only mode, off by default.
 * Notes are always editable unless this is on; the pressed state carries the
 * mode, so there is no separate edit-mode switch.
 */

type NotesLockHost = StatusSeam & {
    readonly button: HTMLElement;
    notes(): NotesController | undefined;
};

type NotesLock = { paint(): void };

export const mountNotesLock = (host: NotesLockHost): NotesLock => {
    const paint = (): void => {
        const readOnly = host.notes()?.readOnly() ?? false;
        setPressed(host.button, readOnly);
        host.button.title = readOnly
            ? 'Notes are read-only — click to edit'
            : 'Notes are editable — click to make them read-only';
        host.button.setAttribute('aria-label', host.button.title);
    };

    host.button.addEventListener('click', () => {
        const notes = host.notes();
        if (!notes) {
            host.status('notes are still mounting');
            return;
        }
        const readOnly = !notes.readOnly();
        notes.setReadOnly(readOnly);
        paint();
        host.status(readOnly ? 'notes are read-only' : 'notes are editable');
    });

    paint();
    return { paint };
};
