export type StatusTone = 'ok' | 'warn' | 'error';

export interface StatusAction {
    readonly label: string;
    readonly run: () => void;
}

export interface StatusOutcome {
    /** Stable id for an in-place update; defaults to the message itself. */
    readonly key?: string;
    readonly tone?: StatusTone;
    readonly actions?: readonly StatusAction[];
    /** Replace the message in place without counting a repeat, for passive counters. */
    readonly passive?: boolean;
}

export interface StatusStrip {
    outcome(message: string, options?: StatusOutcome): void;
    clear(key: string): void;
    destroy(): void;
}

/** One visible projection of the announcement channel; the hidden announcer still repeats every outcome. */
export const createStatusStrip = (region: HTMLElement): StatusStrip => {
    const rows = new Map<string, HTMLElement>();
    const clear = (key: string): void => {
        rows.get(key)?.remove();
        rows.delete(key);
    };
    return {
        outcome(message, options = {}) {
            if (!message) return;
            const key = options.key ?? message;
            let row = rows.get(key);
            if (!row) {
                row = document.createElement('div');
                row.className = 'status-outcome';
                row.dataset['statusKey'] = key;
                const text = document.createElement('span');
                text.className = 'status-message';
                const count = document.createElement('span');
                count.className = 'status-count';
                count.hidden = true;
                row.append(text, count);
                region.append(row);
                rows.set(key, row);
            }
            const total = options.passive ? 1 : Number(row.dataset['count'] ?? '0') + 1;
            row.dataset['count'] = String(total);
            row.dataset['tone'] = options.tone ?? 'ok';
            const count = row.querySelector<HTMLElement>('.status-count')!;
            count.textContent = `×${total}`;
            count.hidden = total < 2;
            row.querySelector<HTMLElement>('.status-message')!.textContent = message;
            // The strip clips long messages to one line; the full text stays one hover away.
            row.title = message;
            row.querySelector('[data-status-actions]')?.remove();
            const actions = document.createElement('span');
            actions.className = 'status-actions';
            actions.dataset['statusActions'] = '';
            for (const action of options.actions ?? []) {
                const button = document.createElement('button');
                button.type = 'button';
                button.textContent = action.label;
                button.dataset['statusAction'] = action.label.toLowerCase();
                button.addEventListener('click', () => {
                    action.run();
                    clear(key);
                });
                actions.append(button);
            }
            row.append(actions);
        },
        clear,
        destroy() {
            for (const key of [...rows.keys()]) clear(key);
        },
    };
};
