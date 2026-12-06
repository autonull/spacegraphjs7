import { dimensionById } from '../dimensions';

/**
 * The single menubar: brand, back link, conversation tabs, primary actions,
 * task/lineage chips, and the view-controls cluster — built as one
 * component so the header markup lives in exactly one place. Element ids
 * are the wiring contract; the host binds behavior by id after mount.
 */
const selectMarkup = (dimID: string): string => {
    const dim = dimensionById(dimID)!;
    return `<label>${dim.label}<select id="${dim.selectId}" aria-label="${dim.ariaLabel}"></select></label>`;
};

const buttonMarkup = (id: string, label: string, title: string): string =>
    `<button type="button" class="act" id="${id}" title="${title}">${label}</button>`;

export const mountMenubar = (root: HTMLElement): void => {
    root.innerHTML = `
        <h1>Pi REPL Hybrid</h1>
        <span class="sub">every line is a SpaceGraph node</span>
        <a class="back" href="/" title="DOM REPL (reference)">← DOM</a>
        <nav id="tabs" aria-label="Conversations"></nav>
        <button type="button" class="act" id="new-tab">+ New</button>
        <button type="button" class="act" id="checkpoint-button" title="Checkpoint">Checkpoint</button>
        <div id="tasks" hidden></div>
        <div id="lineage" hidden aria-label="Fork lineage"></div>
        <div id="menubar-controls">
            ${selectMarkup('layout')}
            ${selectMarkup('expand')}
            ${buttonMarkup('stage-back', '‹', 'Back (Alt+←)')}
            ${buttonMarkup('stage-fwd', '›', 'Forward (Alt+→)')}
            ${buttonMarkup('stage-fit', '⤢ Fit', 'Fit whole graph (0)')}
            ${buttonMarkup('stage-share', '🔗 Link', 'Copy link to this exact view')}
            ${buttonMarkup('stage-split', '⧉ Split', 'Split pane after the selected line')}
            ${buttonMarkup('features-toggle', '⚙ Features', 'Toggle individual features')}
        </div>`;
    root.querySelector('#features-toggle')!.setAttribute('aria-expanded', 'false');
};
