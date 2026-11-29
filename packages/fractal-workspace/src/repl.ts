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
};

export type FractalRepl = {
    readonly element: HTMLElement;
    dispose(): void;
};

/** Hosts the existing composer and a catalog-derived verb rail inside the fractal stage. */
export const mountFractalRepl = (
    container: HTMLElement,
    options: MountFractalReplOptions,
): FractalRepl => {
    const parent = options.composer.parentElement;
    const next = options.composer.nextSibling;
    const element = document.createElement('div');
    element.className = 'fractal-repl';
    element.setAttribute('role', 'group');
    element.setAttribute('aria-label', 'Fractal prompt and verbs');
    const rail = document.createElement('details');
    rail.className = 'fractal-verbs';
    const summary = document.createElement('summary');
    summary.textContent = `Verbs (${options.verbs.length})`;
    const list = document.createElement('div');
    list.className = 'fractal-verb-list';
    options.verbs.forEach((verb) => {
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
        list.append(button);
    });
    rail.append(summary, list);
    element.append(rail, options.composer);
    container.append(element);
    return {
        element,
        dispose: () => {
            if (parent) parent.insertBefore(options.composer, next);
            element.remove();
        },
    };
};
