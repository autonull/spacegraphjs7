import { createSignal, createMemo, createEffect } from 'solid-js';
import type {
    GraphViewData,
    GraphNode,
    GraphFacets,
    FacetDisplayCounts,
    IconComponent,
    I18n,
} from '@spacegraphjs/shared';
import { facetCount, mergeFacets, toggleFacet } from '@spacegraphjs/shared';
import { rankedSearch, sessionOutline, facetCounts } from './search';
import { navigateResults } from './keyboard';
import { createComponent, getNextElement, insert, setAttribute, template, memo } from '@solidjs/web';
import type { ComputeFunction, EffectFunction } from '@solidjs/signals';

export type GraphFindProps = {
    model: GraphViewData;
    facets: GraphFacets;
    onFacetsChange: (facets: GraphFacets) => void;
    onSelect: (node: GraphNode) => void;
    onClose: () => void;
    initialTab?: 'search' | 'filters' | 'outline';
    t: I18n['t'];
    plural: I18n['plural'];
    Icon: IconComponent;
    vocabularyKeys: {
        kind: Record<string, string>;
        status: Record<string, string>;
        domain: Record<string, string>;
    };
};

const NODE_KINDS = ['turn', 'phase', 'tool', 'file', 'error', 'note', 'group'] as const;
const NODE_STATUSES = ['pending', 'running', 'completed', 'failed', 'cancelled'] as const;
const DOMAINS = ['session', 'filesystem', 'code', 'terminal', 'browser'] as const;

const facetChipClass = (active: boolean) =>
    `flex items-center gap-1 rounded-sm px-2 py-1 text-11-regular transition-colors ${
        active ? 'bg-primary-weaker text-primary-base' : 'text-text-base hover:bg-surface-base-hover'
    }`;

export const GraphFind = (props: GraphFindProps) => {
    const [query, setQuery] = createSignal('');
    const [activeIndex, setActiveIndex] = createSignal(0);
    const [activeTab, setActiveTab] = createSignal<'search' | 'filters' | 'outline'>(
        props.initialTab ?? 'search',
    );

    const searchResults = createMemo(() => {
        const q = query().trim();
        if (!q) return [];
        return rankedSearch(props.model, q);
    });

    const outline = createMemo(() => sessionOutline(props.model));
    const counts = createMemo(() => facetCounts(props.model, props.facets));

    const handleSelectResult = (node: GraphNode) => {
        props.onSelect(node);
        props.onClose();
    };

    const handleOutlineSelect = (turnID: string) => {
        const turnNode = props.model.nodes.find((n) => n.id === turnID);
        if (turnNode) {
            props.onSelect(turnNode);
            props.onClose();
        }
    };

    const changeFacets = (next: Partial<GraphFacets>) =>
        props.onFacetsChange(mergeFacets(props.facets, next));

    const toggleKind = (kind: string) => changeFacets({ kinds: toggleFacet(props.facets.kinds, kind) });
    const toggleStatus = (status: string) =>
        changeFacets({ statuses: toggleFacet(props.facets.statuses, status) });
    const toggleDomain = (domain: string) =>
        changeFacets({ domains: toggleFacet(props.facets.domains, domain, 'session') });

    const clearFacets = () => {
        changeFacets({ query: '', kinds: new Set(), statuses: new Set() });
    };

    const countLabel = (value: string, counts: FacetDisplayCounts) => {
        const count = facetCount(value, counts);
        return count ? `${count.kept}/${count.total}` : '0/0';
    };

    // Create templates lazily on first render to avoid module-level template calls
    // that fail during SSR builds
    let rootTemplate: ReturnType<typeof template> | null = null;
    let tabTemplate: ReturnType<typeof template> | null = null;
    let searchTabTemplate: ReturnType<typeof template> | null = null;
    let filterTabTemplate: ReturnType<typeof template> | null = null;
    let outlineTabTemplate: ReturnType<typeof template> | null = null;
    let searchInputTemplate: ReturnType<typeof template> | null = null;
    let searchResultTemplate: ReturnType<typeof template> | null = null;
    let filterSectionTemplate: ReturnType<typeof template> | null = null;
    let filterChipTemplate: ReturnType<typeof template> | null = null;
    let outlineItemTemplate: ReturnType<typeof template> | null = null;
    let noResultsTemplate: ReturnType<typeof template> | null = null;
    let noOutlineTemplate: ReturnType<typeof template> | null = null;
    let clearButtonTemplate: ReturnType<typeof template> | null = null;

    const ensureTemplates = () => {
        if (rootTemplate) return;
        rootTemplate = template(
            '<div data-component="spacegraph-find" data-slot="graph-find" class="absolute left-2 top-2 z-10 flex w-80 max-w-[calc(100%-1rem)] flex-col overflow-hidden rounded-md border border-border-base bg-background-base shadow-md" role="dialog" aria-label="">',
            1,
        );
        tabTemplate = template(
            '<div class="flex border-b border-border-weaker-base"><button type="button" class="flex-1 px-3 py-2 text-12-medium text-text-weak hover:text-text-strong hover:bg-surface-base-hover" role="tab" aria-selected="false">Search</button><button type="button" class="flex-1 px-3 py-2 text-12-medium text-text-weak hover:text-text-strong hover:bg-surface-base-hover" role="tab" aria-selected="false">Filters</button><button type="button" class="flex-1 px-3 py-2 text-12-medium text-text-weak hover:text-text-strong hover:bg-surface-base-hover" role="tab" aria-selected="false">Outline</button></div>',
            1,
        );
        searchTabTemplate = template(
            '<div class="flex-1 flex-col overflow-hidden"></div>',
            1,
        );
        filterTabTemplate = template(
            '<div class="flex-1 flex-col overflow-hidden"></div>',
            1,
        );
        outlineTabTemplate = template(
            '<div class="flex-1 flex-col overflow-hidden"></div>',
            1,
        );
        searchInputTemplate = template(
            '<div class="flex items-center gap-2 px-2 py-1.5 border-b border-border-weaker-base"><span class="shrink-0 text-text-weak"></span><input class="min-w-0 flex-1 bg-transparent text-14-regular text-text-strong outline-none placeholder:text-text-weaker" aria-label="" role="combobox" aria-expanded="false" aria-controls="graph-find-search-results" aria-activedescendant=""><button type="button" class="flex h-6 w-6 items-center justify-center rounded-sm text-text-weak hover:text-text-strong hover:bg-surface-base-hover" aria-label=""><span class="shrink-0"></span></button></div>',
            1,
        );
        searchResultTemplate = template(
            '<div class="flex-1 overflow-y-auto"><ul id="graph-find-search-results" role="listbox" aria-label=""></ul></div>',
            1,
        );
        filterSectionTemplate = template(
            '<div class="p-2 overflow-y-auto"><div class="mb-3"><label class="text-11-medium uppercase tracking-wide text-text-weak block mb-1"></label><div class="flex flex-wrap gap-1"></div></div><div class="mb-3"><label class="text-11-medium uppercase tracking-wide text-text-weak block mb-1"></label><div class="flex flex-wrap gap-1"></div></div><div class="mb-3"><label class="text-11-medium uppercase tracking-wide text-text-weak block mb-1"></label><div class="flex flex-wrap gap-1"></div></div></div>',
            1,
        );
        filterChipTemplate = template(
            '<button type="button" class="flex items-center gap-1 rounded-sm px-2 py-1 text-11-regular transition-colors" aria-pressed="false"></button>',
            1,
        );
        outlineItemTemplate = template(
            '<ul class="divide-y divide-border-weaker-base" role="tree"></ul>',
            1,
        );
        noResultsTemplate = template(
            '<div class="px-3 py-2 text-12-regular text-text-weaker text-center"></div>',
            1,
        );
        noOutlineTemplate = template(
            '<div class="text-12-regular text-text-weaker py-4 text-center"></div>',
            1,
        );
        clearButtonTemplate = template(
            '<button type="button" class="w-full rounded-sm px-3 py-1.5 text-12-regular text-text-base hover:bg-surface-base-hover transition-colors"></button>',
            1,
        );
    };

    const createRoot = () => {
        ensureTemplates();
        const el = getNextElement(rootTemplate!) as HTMLElement;
        setAttribute(el, 'aria-label', props.t('ui.find.label'));
        return el;
    };

    const createTabs = () => {
        ensureTemplates();
        const el = getNextElement(tabTemplate!) as HTMLElement;
        const tabs = ['search', 'filters', 'outline'] as const;
        const tabButtons = Array.from(el.children) as HTMLButtonElement[];
        
        tabs.forEach((tab, i) => {
            const btn = tabButtons[i];
            const label = props.t(`ui.find.tabs.${tab}`);
            btn.textContent = label;
            setAttribute(btn, 'aria-selected', String(activeTab() === tab));
            btn.onclick = () => setActiveTab(tab);
        });
        
        createEffect(
            () => activeTab(),
            (currentTab: 'search' | 'filters' | 'outline') => {
                tabButtons.forEach((btn, i) => {
                    setAttribute(btn, 'aria-selected', String(tabs[i] === currentTab));
                });
            },
        );
        
        return el;
    };

    const createSearchTab = () => {
        ensureTemplates();
        const container = getNextElement(searchTabTemplate!) as HTMLElement;
        
        const inputContainer = getNextElement(searchInputTemplate!) as HTMLElement;
        const iconSpan = inputContainer.firstChild as HTMLElement;
        const input = iconSpan.nextSibling as HTMLInputElement;
        const button = input.nextSibling as HTMLButtonElement;
        const buttonSpan = button.firstChild as HTMLElement;

        insert(iconSpan, () =>
            createComponent(props.Icon, {
                name: 'magnifying-glass',
                size: 'small',
                class: 'shrink-0 text-text-weak',
            }),
        );

        setAttribute(input, 'placeholder', props.t('ui.find.search.placeholder'));
        setAttribute(input, 'aria-label', props.t('ui.find.search.placeholder'));
        setAttribute(button, 'aria-label', props.t('ui.find.search.clear'));
        insert(buttonSpan, () => createComponent(props.Icon, { name: 'close-small', size: 'small' }));

        input.oninput = (e: Event) => {
            const target = e.target as HTMLInputElement;
            setQuery(target.value);
            setActiveIndex(0);
        };
        input.onkeydown = (event) =>
            navigateResults(
                event,
                searchResults().length,
                activeIndex(),
                setActiveIndex,
                (index) => handleSelectResult(searchResults()[index]!),
            );
        button.onclick = () => {
            setQuery('');
            setActiveIndex(0);
        };

        container.appendChild(inputContainer);

        const resultsContainer = getNextElement(searchResultTemplate!) as HTMLElement;
        const ul = resultsContainer.querySelector('ul')!;
        
        createEffect(
            () => searchResults(),
            (res: GraphNode[]) => {
                ul.innerHTML = '';
                
                if (res.length === 0 && query().trim().length > 0) {
                    const noResults = getNextElement(noResultsTemplate!) as HTMLElement;
                    insert(noResults, () => props.t('ui.find.search.noResults'));
                    ul.appendChild(noResults);
                } else if (res.length > 0) {
                    res.forEach((node, index) => {
                        const li = document.createElement('li');
                        const btn = document.createElement('button');
                        btn.type = 'button';
                        btn.setAttribute('data-index', String(index));
                        btn.setAttribute('data-node-id', node.id);
                        btn.setAttribute('data-active', String(index === activeIndex()));
                        btn.setAttribute('role', 'option');
                        btn.setAttribute('aria-selected', String(index === activeIndex()));
                        btn.id = `graph-find-search-option-${index}`;
                        btn.className = 'flex w-full flex-col gap-0.5 px-3 py-1.5 text-left hover:bg-surface-base-hover';
                        
                        const labelSpan = document.createElement('span');
                        labelSpan.className = 'truncate text-12-regular text-text-strong';
                        labelSpan.textContent = node.label;
                        
                        const summarySpan = document.createElement('span');
                        summarySpan.className = 'truncate text-12-regular text-text-weak';
                        summarySpan.textContent = node.summary ?? '';
                        summarySpan.style.display = node.summary ? '' : 'none';
                        
                        btn.appendChild(labelSpan);
                        btn.appendChild(summarySpan);
                        li.appendChild(btn);
                        ul.appendChild(li);

                        btn.onmouseenter = () => setActiveIndex(index);
                        btn.onclick = () => handleSelectResult(node);
                    });
                }
            },
        );

        container.appendChild(resultsContainer);
        return container;
    };

    const createFilterTab = () => {
        ensureTemplates();
        const container = getNextElement(filterTabTemplate!) as HTMLElement;
        const section = getNextElement(filterSectionTemplate!) as HTMLElement;
        const labels = section.querySelectorAll('label');
        const chipContainers = section.querySelectorAll('.flex.flex-wrap.gap-1');

        const addFacetChips = (
            index: number,
            values: readonly string[],
            labelKey: string,
            isActive: (value: string) => boolean,
            text: (value: string) => string,
            onToggle: (value: string) => void,
            isDisabled?: (value: string) => boolean,
        ) => {
            labels[index]!.textContent = props.t(labelKey);
            const chipContainer = chipContainers[index] as HTMLElement;

            for (const value of values) {
                const chip = getNextElement(filterChipTemplate!) as HTMLElement;
                const active = isActive(value);
                chip.className = facetChipClass(active);
                chip.textContent = text(value);
                chip.setAttribute('aria-pressed', String(active));
                if (isDisabled?.(value)) chip.setAttribute('disabled', 'true');
                chip.onclick = () => onToggle(value);
                chipContainer.appendChild(chip);
            }
        };

        addFacetChips(
            0,
            NODE_KINDS,
            'ui.facets.kinds',
            (kind) => props.facets.kinds.has(kind),
            (kind) => props.t(props.vocabularyKeys.kind[kind] ?? kind),
            toggleKind,
        );
        addFacetChips(
            1,
            NODE_STATUSES,
            'ui.facets.statuses',
            (status) => props.facets.statuses.has(status),
            (status) => props.t(props.vocabularyKeys.status[status] ?? status),
            toggleStatus,
        );
        addFacetChips(
            2,
            DOMAINS,
            'ui.facets.domains',
            (domain) => props.facets.domains.has(domain),
            (domain) =>
                `${props.t(props.vocabularyKeys.domain[domain] ?? domain)} (${countLabel(domain, counts().domains)})`,
            toggleDomain,
            (domain) => domain === 'session',
        );

        const clearBtn = getNextElement(clearButtonTemplate!) as HTMLElement;
        insert(clearBtn, () => props.t('ui.facets.clear'));
        clearBtn.onclick = clearFacets;
        section.appendChild(clearBtn);

        container.appendChild(section);
        return container;
    };

    const createOutlineTab = () => {
        ensureTemplates();
        const container = getNextElement(outlineTabTemplate!) as HTMLElement;
        const outlineData = outline();
        
        if (outlineData.length === 0) {
            const noOutline = getNextElement(noOutlineTemplate!) as HTMLElement;
            insert(noOutline, () => props.t('ui.find.noOutline'));
            container.appendChild(noOutline);
            return container;
        }

        const outlineList = getNextElement(outlineItemTemplate!) as HTMLElement;
        const ul = outlineList.querySelector('ul')!;
        ul.innerHTML = '';

        outlineData.forEach((turn) => {
            turn.phases.forEach((phase) => {
                const li = document.createElement('li');
                li.setAttribute('role', 'treeitem');
                
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'flex w-full items-center gap-2 px-2 py-1.5 text-left text-12-regular hover:bg-surface-base-hover';
                btn.setAttribute('aria-expanded', 'false');
                
                const iconSpan = document.createElement('span');
                iconSpan.className = 'shrink-0 text-text-weak';
                insert(iconSpan, () =>
                    createComponent(props.Icon, { name: 'outline-dots', size: 'small' }),
                );
                
                const labelSpan = document.createElement('span');
                labelSpan.className = 'truncate text-text-strong';
                labelSpan.textContent = phase.label;
                
                const categorySpan = document.createElement('span');
                categorySpan.className = 'shrink-0 text-10-regular text-text-weaker uppercase';
                categorySpan.textContent = phase.category;
                
                btn.appendChild(iconSpan);
                btn.appendChild(labelSpan);
                btn.appendChild(categorySpan);
                li.appendChild(btn);
                ul.appendChild(li);

                btn.onclick = () => handleOutlineSelect(phase.id);
            });
        });

        container.appendChild(outlineList);
        return container;
    };

    createEffect(
        () => activeTab(),
        (currentTab: 'search' | 'filters' | 'outline') => {
            if (currentTab === 'search') {
                const results = searchResults();
                if (results.length > 0) {
                    setActiveIndex(Math.min(activeIndex(), results.length - 1));
                } else {
                    setActiveIndex(0);
                }
            }
        },
    );

    // Return memoized render functions (not JSX!) to avoid SSR template hoisting
    return [
        memo(() => {
            const root = createRoot();
            const tabs = createTabs();
            root.appendChild(tabs);
            return root;
        }),
        memo(() => {
            const tab = activeTab();
            if (tab === 'search') return createSearchTab();
            if (tab === 'filters') return createFilterTab();
            if (tab === 'outline') return createOutlineTab();
            return null;
        }),
    ];
};