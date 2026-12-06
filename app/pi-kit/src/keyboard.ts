/** Declarative keyboard bindings with one typing guard and one dispatch path. */
export interface KeyBinding {
    readonly keys: string;
    readonly label: string;
    readonly match: (event: KeyboardEvent) => boolean;
    readonly run: (event: KeyboardEvent) => void;
    readonly whileTyping?: boolean;
    readonly category?: string;
}
export const plainKey =
    (key: string) =>
    (event: KeyboardEvent): boolean =>
        !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && event.key === key;
export const shiftedKey =
    (key: string) =>
    (event: KeyboardEvent): boolean =>
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        event.shiftKey &&
        event.key.toLowerCase() === key;
export const isTypingTarget = (target: EventTarget | null): boolean => {
    const node = target as HTMLElement | null;
    return Boolean(
        node?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(node?.tagName ?? ''),
    );
};
/** Runs the first matching binding; returns whether one handled the event. */
export const dispatchKeys = (
    event: KeyboardEvent,
    bindings: readonly KeyBinding[],
    typing = isTypingTarget(event.target),
): boolean => {
    const binding = bindings.find((entry) => entry.match(event) && (!typing || entry.whileTyping));
    if (!binding) return false;
    event.preventDefault();
    binding.run(event);
    return true;
};
export const shortcutRow = (key: string, label: string, className = 'shortcut'): HTMLElement => {
    const row = document.createElement('div');
    row.className = className;
    const keys = document.createElement('kbd');
    keys.textContent = key;
    const description = document.createElement('span');
    description.textContent = label;
    row.append(keys, description);
    return row;
};

export const renderShortcuts = (container: HTMLElement, bindings: readonly KeyBinding[]): void => {
    const groups = new Map<string, KeyBinding[]>();
    for (const binding of bindings) {
        const category = binding.category ?? '';
        const group = groups.get(category);
        if (group) group.push(binding);
        else groups.set(category, [binding]);
    }
    const heading = (label: string): HTMLElement => {
        const element = document.createElement('h3');
        element.className = 'shortcut-group';
        element.textContent = label;
        return element;
    };
    const rows = (group: readonly KeyBinding[]): HTMLElement[] =>
        group.map((binding) => shortcutRow(binding.keys, binding.label));
    const grouped = groups.size > 1 || bindings.some((binding) => binding.category);
    container.replaceChildren(
        ...(grouped
            ? [...groups].flatMap(([category, group]) => [
                  heading(category || 'General'),
                  ...rows(group),
              ])
            : rows(bindings)),
    );
};
