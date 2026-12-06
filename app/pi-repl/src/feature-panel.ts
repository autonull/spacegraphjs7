import { DIMENSIONS } from './dimensions';
import { FEATURES, type FeatureState } from './features';

/**
 * The Features panel: one checkbox per registered part, grouped. Toggling
 * calls back into the host, which persists the state and re-gates every
 * select/subsystem live — no reload needed.
 */
export type FeaturePanelHandle = { refresh: () => void };

export const mountFeaturePanel = (
    toggle: HTMLButtonElement,
    panel: HTMLElement,
    state: FeatureState,
    onChange: (id: string, on: boolean) => void,
): FeaturePanelHandle => {
    const boxes = new Map<string, HTMLInputElement>();
    const groups = new Map<string, HTMLElement>();
    for (const def of FEATURES) {
        let section = groups.get(def.group);
        if (!section) {
            section = document.createElement('div');
            section.className = 'features-group';
            const title = document.createElement('h3');
            title.textContent = def.group;
            section.append(title);
            panel.append(section);
            groups.set(def.group, section);
        }
        const row = document.createElement('label');
        row.className = 'features-row';
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.dataset.featureId = def.id;
        box.checked = state[def.id] !== false;
        box.addEventListener('change', () => onChange(def.id, box.checked));
        const text = document.createElement('span');
        text.textContent = def.hint ? `${def.label} — ${def.hint}` : def.label;
        row.append(box, text);
        section.append(row);
        boxes.set(def.id, box);
    }
    const refresh = (): void => {
        for (const [id, box] of boxes) box.checked = state[id] !== false;
    };
    toggle.addEventListener('click', () => {
        panel.hidden = !panel.hidden;
        if (!panel.hidden) {
            // Anchor under the toggle so the open panel never covers it.
            const rect = toggle.getBoundingClientRect();
            panel.style.top = `${rect.bottom + 8}px`;
        }
        toggle.setAttribute('aria-expanded', String(!panel.hidden));
    });
    return { refresh };
};

/**
 * The panel's Display section: scenario picker, the non-layout/expand
 * dimension selects, and the overlay toggles. Built from the same
 * dimension descriptors as the menubar selects; the host wires behavior
 * by element id after mount.
 */
export const mountDisplaySection = (panel: HTMLElement): void => {
    const section = document.createElement('div');
    section.className = 'features-display';
    const heading = document.createElement('h3');
    heading.textContent = 'Display';
    section.append(heading);

    const labelledSelect = (label: string, selectId: string, ariaLabel: string): HTMLLabelElement => {
        const wrap = document.createElement('label');
        wrap.append(document.createTextNode(label));
        const select = document.createElement('select');
        select.id = selectId;
        select.setAttribute('aria-label', ariaLabel);
        wrap.append(select);
        return wrap;
    };

    section.append(labelledSelect('Scenario', 'scenario', 'Scenario'));
    for (const dim of DIMENSIONS) {
        if (dim.id === 'layout' || dim.id === 'expand') continue;
        section.append(labelledSelect(dim.label, dim.selectId, dim.ariaLabel));
    }
    for (const toggle of [
        { id: 'ghost-toggle', label: 'Ghost future', title: 'Keep later lines faintly visible when rewound' },
        { id: 'orbit-toggle', label: 'Orbit', title: 'Arc of neighbours around the selected line' },
        { id: 'all-tabs-toggle', label: 'All tabs', title: 'Render other conversations as ghost subgraphs' },
    ]) {
        const row = document.createElement('label');
        row.title = toggle.title;
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.id = toggle.id;
        row.append(box, document.createTextNode(toggle.label));
        section.append(row);
    }
    panel.append(section);
};
