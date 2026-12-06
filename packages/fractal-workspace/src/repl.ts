export type FractalVerb = {
    readonly id: string;
    readonly label: string;
    readonly hint?: string;
};

export type MountFractalReplOptions = {
    /** The host's own composer; it is moved, never cloned. */
    readonly composer: HTMLElement;
    /** Verbs projected from the host's one command catalog. */
    readonly verbs: readonly FractalVerb[];
    readonly runVerb: (id: string) => void;
    /** Host nodes that belong to the composer, such as its error line; moved, never cloned. */
    readonly companions?: readonly HTMLElement[];
};

export type FractalRepl = {
    readonly element: HTMLElement;
    /** Re-projects the one catalog after a kernel or selection change; duplicates collapse by id. */
    setVerbs(verbs: readonly FractalVerb[]): void;
    dispose(): void;
};

const uniqueVerbs = (verbs: readonly FractalVerb[]): readonly FractalVerb[] => {
    const seen = new Set<string>();
    return verbs.filter((verb) => {
        if (seen.has(verb.id)) return false;
        seen.add(verb.id);
        return true;
    });
};

/** Hosts the existing composer and a catalog-derived, filterable verb rail inside the fractal stage. */
export const mountFractalRepl = (
    container: HTMLElement,
    options: MountFractalReplOptions,
): FractalRepl => {
    const relocated = [options.composer, ...(options.companions ?? [])].map((node) => ({
        node,
        parent: node.parentElement,
        next: node.nextSibling,
    }));
    const element = document.createElement('div');
    element.className = 'fractal-repl';
    element.setAttribute('role', 'group');
    element.setAttribute('aria-label', 'Fractal prompt and verbs');
    const rail = document.createElement('details');
    rail.className = 'fractal-verbs';
    const summary = document.createElement('summary');
    const filter = document.createElement('input');
    filter.type = 'search';
    filter.className = 'fractal-verb-filter';
    filter.placeholder = 'Filter verbs';
    filter.setAttribute('aria-label', 'Filter verbs');
    const list = document.createElement('div');
    list.className = 'fractal-verb-list';
    const buttons = new Map<string, HTMLButtonElement>();
    let verbs: readonly FractalVerb[] = [];

    const applyFilter = (): void => {
        const query = filter.value.trim().toLowerCase();
        let visible = 0;
        for (const verb of verbs) {
            const button = buttons.get(verb.id)!;
            const matches =
                !query || `${verb.label} ${verb.hint ?? ''}`.toLowerCase().includes(query);
            button.hidden = !matches;
            if (matches) visible += 1;
        }
        summary.textContent = `Verbs (${query ? visible : verbs.length})`;
    };

    const setVerbs = (nextVerbs: readonly FractalVerb[]): void => {
        verbs = uniqueVerbs(nextVerbs);
        buttons.clear();
        list.replaceChildren();
        verbs.forEach((verb) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'fractal-verb';
            button.dataset['verb'] = verb.id;
            button.textContent = verb.label;
            if (verb.hint) {
                button.title = verb.hint;
                button.setAttribute('aria-label', `${verb.label} (${verb.hint})`);
            }
            button.addEventListener('click', () => options.runVerb(verb.id));
            buttons.set(verb.id, button);
            list.append(button);
        });
        applyFilter();
    };

    filter.addEventListener('input', applyFilter);
    rail.append(summary, filter, list);
    element.append(rail, options.composer, ...(options.companions ?? []));
    container.append(element);
    setVerbs(options.verbs);
    return {
        element,
        setVerbs,
        dispose: () => {
            for (const { node, parent, next } of [...relocated].reverse())
                if (parent) parent.insertBefore(node, next);
            element.remove();
        },
    };
};

export type FractalLine = {
    readonly id: string;
    readonly role?: string;
    readonly text: string;
    readonly status?: string;
};

export type MountFractalScrollbackOptions = {
    readonly lines: readonly FractalLine[];
    readonly onActivate: (id: string) => void;
};

export type FractalScrollback = {
    readonly element: HTMLElement;
    /** Re-projects the host's fold in place when ids are stable, keeping focus and reading position. */
    render(lines: readonly FractalLine[]): void;
    setActive(id: string | undefined): void;
    dispose(): void;
};

/** Read-only conversation lines beside the moved composer; activation is the one reveal path. */
export const mountFractalScrollback = (
    container: HTMLElement,
    options: MountFractalScrollbackOptions,
): FractalScrollback => {
    const element = document.createElement('aside');
    element.id = 'fractal-scrollback';
    element.className = 'fractal-scrollback';
    element.setAttribute('role', 'group');
    element.setAttribute('aria-label', 'Conversation scrollback');
    const buttons = new Map<string, HTMLButtonElement>();
    let activeID: string | undefined;
    let renderedIDs: readonly string[] = [];

    const makeButton = (line: FractalLine): HTMLButtonElement => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'fractal-repl-line';
        button.dataset['replLine'] = line.id;
        const role = document.createElement('span');
        role.className = 'fractal-repl-role';
        const text = document.createElement('span');
        text.className = 'fractal-repl-text';
        const status = document.createElement('span');
        status.className = 'fractal-repl-status';
        button.append(role, text, status);
        button.addEventListener('click', () => options.onActivate(line.id));
        buttons.set(line.id, button);
        return button;
    };

    const updateButton = (button: HTMLButtonElement, line: FractalLine): void => {
        button.setAttribute('aria-label', `${line.role ?? 'fact'}: ${line.text}`);
        (button.children[0] as HTMLElement).textContent = line.role ?? '·';
        (button.children[1] as HTMLElement).textContent = line.text;
        (button.children[2] as HTMLElement).textContent = line.status === 'pending' ? '…' : '';
    };

    const setActive = (id: string | undefined): void => {
        activeID = id;
        for (const [lineID, button] of buttons)
            if (lineID === id) button.setAttribute('aria-current', 'true');
            else button.removeAttribute('aria-current');
    };

    const render = (lines: readonly FractalLine[]): void => {
        const ids = lines.map((line) => line.id);
        const same =
            ids.length === renderedIDs.length &&
            ids.every((id, index) => id === renderedIDs[index]);
        if (same)
            lines.forEach((line, index) =>
                updateButton(element.children[index] as HTMLButtonElement, line),
            );
        else {
            const top = element.scrollTop;
            const focused =
                document.activeElement instanceof HTMLElement &&
                element.contains(document.activeElement)
                    ? document.activeElement.dataset['replLine']
                    : undefined;
            buttons.clear();
            element.replaceChildren(...lines.map(makeButton));
            renderedIDs = ids;
            element.scrollTop = top;
            if (focused && buttons.has(focused)) buttons.get(focused)!.focus();
        }
        setActive(activeID);
    };

    render(options.lines);
    container.append(element);
    return {
        element,
        render,
        setActive,
        dispose: () => element.remove(),
    };
};
