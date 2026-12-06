/**
 * Find-in-transcript pill: Ctrl+F opens it, typing highlights matches and
 * jumps to the nearest one, Enter cycles. Highlights are reapplied after
 * every render by the host calling `applyHighlights` (line DOM is rebuilt
 * per render). All transcript access flows through the host callbacks.
 */
export type FindHost = {
    stage: HTMLElement;
    featureEnabled: (id: string) => boolean;
    lines: () => Array<{ id: string; text: string }>;
    selectedId: () => string | undefined;
    select: (id: string) => void;
    center: (id: string) => void;
};

export type FindHandle = { applyHighlights: () => void };

export const mountFind = (host: FindHost): FindHandle => {
    const bar = document.createElement('div');
    bar.id = 'find-bar';
    bar.hidden = true;
    bar.innerHTML = `
        <input id="find-input" type="search" placeholder="Find in transcript" aria-label="Find in transcript" />
        <span id="find-count"></span>
        <button type="button" class="act" id="find-prev" aria-label="Previous match">‹</button>
        <button type="button" class="act" id="find-next" aria-label="Next match">›</button>
        <button type="button" class="act" id="find-close" aria-label="Close find">✕</button>`;
    host.stage.append(bar);
    const input = bar.querySelector<HTMLInputElement>('#find-input')!;
    const count = bar.querySelector<HTMLElement>('#find-count')!;

    let matches: string[] = [];
    let index = -1;

    const compute = (query: string): string[] => {
        const needle = query.trim().toLowerCase();
        if (!needle) return [];
        return host
            .lines()
            .filter((line) => line.text.toLowerCase().includes(needle))
            .map((line) => line.id);
    };

    const applyHighlights = (): void => {
        document
            .querySelectorAll('.sg-terminal-line.find-hit, .sg-terminal-line.find-cur')
            .forEach((node) => node.classList.remove('find-hit', 'find-cur'));
        if (bar.hidden || !input.value.trim()) return;
        matches = compute(input.value);
        if (index >= matches.length) index = matches.length - 1;
        for (const [i, id] of matches.entries()) {
            document
                .querySelectorAll(`.sg-terminal-line[data-node-id="${id}"]`)
                .forEach((node) =>
                    node.classList.add('find-hit', ...(i === index ? ['find-cur'] : [])),
                );
        }
        count.textContent = matches.length ? `${index + 1}/${matches.length}` : '0 matches';
    };

    const jump = (delta: number): void => {
        if (!matches.length) return;
        index = (index + delta + matches.length) % matches.length;
        const id = matches[index]!;
        host.select(id);
        host.center(id);
        applyHighlights();
    };

    const run = (): void => {
        matches = compute(input.value);
        const selIdx = matches.indexOf(host.selectedId() ?? '');
        index = matches.length ? (selIdx >= 0 ? selIdx : 0) : -1;
        if (index >= 0) {
            const id = matches[index]!;
            host.select(id);
            host.center(id);
        }
        applyHighlights();
    };

    const open = (): void => {
        bar.hidden = false;
        run();
        input.focus();
        input.select();
    };

    const close = (): void => {
        bar.hidden = true;
        document
            .querySelectorAll('.sg-terminal-line.find-hit, .sg-terminal-line.find-cur')
            .forEach((node) => node.classList.remove('find-hit', 'find-cur'));
        input.blur();
    };

    document.addEventListener('keydown', (event) => {
        if (event.ctrlKey && event.key.toLowerCase() === 'f') {
            if (host.featureEnabled('find')) {
                event.preventDefault();
                open();
            }
        }
    });
    input.addEventListener('input', () => run());
    input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
            event.preventDefault();
            jump(event.shiftKey ? -1 : 1);
        } else if (event.key === 'Escape') {
            close();
        }
    });
    bar.querySelector('#find-next')!.addEventListener('click', () => jump(1));
    bar.querySelector('#find-prev')!.addEventListener('click', () => jump(-1));
    bar.querySelector('#find-close')!.addEventListener('click', () => close());

    return { applyHighlights };
};
