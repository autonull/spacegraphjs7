// The demo host: plain TypeScript. It maps a release-pipeline model to a RenderModel, mounts one of
// three renderers, and runs each library capability against that model.

import { createPatchPainter } from '@spacegraphjs/adapter';
import { SvgRenderer } from '@spacegraphjs/svg-renderer';
import { CytoscapeRenderer } from '@spacegraphjs/cytoscape-renderer';
import { SpaceGraphRenderer } from '@spacegraphjs/spacegraph-renderer';
import { DEFAULT_THEME, resolveTheme, type GraphRenderer } from '@spacegraphjs/renderer';
import type { RenderTheme, RenderModel } from '@spacegraphjs/composition';
import { a11y, control, layout, levels, motion, zoom } from '@spacegraphjs/composition';
import type { DepthMode } from '@spacegraphjs/composition';
import { Navigation } from '@spacegraphjs/composition';
import { extractSubgraph, type ScopedSubgraph, ScopedOverlay } from 'spacegraphjs/overlays';
import { isEditableTarget } from 'spacegraphjs/utils';
import { computeFocusOverlay, getFocusOpacity, type FocusOverlay } from '@spacegraphjs/overlays';
import { renderCodeDiff } from 'spacegraphjs/overlays/codeDiff';
import { elementGetter, renderTrail as paintTrail, round } from './dom';
import { markSgDemoReady, publishApi } from './boot';
import { CAPABILITIES, type Capability } from './gallery';
import { DemoHost } from './host';
import { HOST_VIEWS, searchableFields, type BuildNode, type HostView } from './model';

type RendererID = 'spacegraph' | 'cytoscape' | 'svg';
type ThemeName = 'dark' | 'light';

const MINIMAP = { width: 220, height: 140 };
/** The gap between the minimap and the stage's edges (`inset-block-end: 12px`). */
const MINIMAP_GAP = 12;
const DEPTHS: readonly DepthMode[] = ['flat', 'layered', 'depth-stack', 'orbit'];

const TOKENS = {
    background: '--sh-background',
    surface: '--sh-surface',
    surfaceMuted: '--sh-surface-muted',
    text: '--sh-text',
    textMuted: '--sh-text-muted',
    border: '--sh-border',
    accent: '--sh-accent',
    success: '--sh-success',
    warning: '--sh-warning',
    error: '--sh-error',
    edge: '--sh-edge',
    edgeMuted: '--sh-edge-muted',
    selection: '--sh-selection',
    focus: '--sh-focus',
} as const;

const el = elementGetter('demo host');

function svgEl(id: string): SVGSVGElement {
    const found = document.getElementById(id);

    if (!(found instanceof SVGSVGElement)) throw new Error(`demo host: missing <svg id="${id}">`);

    return found;
}

const host = new DemoHost();

const PICKERS = {
    renderer: () => rendererID,
    theme: () => themeName,
    depth: () => host.depth,
} as const;

let rendererID: RendererID = 'spacegraph';
let themeName: ThemeName = 'dark';
let renderer: GraphRenderer | undefined;
let painter: ReturnType<typeof createPatchPainter> | undefined;
let mirror: a11y.AccessibilityLayer | undefined;
let scope: ScopedOverlay | undefined;
let diffScope: ScopedOverlay | undefined;
let currentFocusOverlay: FocusOverlay | undefined;

function readTheme(): RenderTheme {
    const styles = getComputedStyle(document.documentElement);

    return resolveTheme(TOKENS, (variable) => styles.getPropertyValue(variable), DEFAULT_THEME);
}

function select(ids: readonly string[]) {
    host.select(ids);
    renderer?.setSelection(ids);
}

function viewportOf() {
    const viewport = renderer?.getViewport?.();
    if (!viewport?.extent) return undefined;

    return { center: [viewport.center[0], viewport.center[1]] as const, extent: viewport.extent };
}

let minimapProjection: ReturnType<typeof Navigation.project> | undefined;

function renderMinimap() {
    const svg = svgEl('minimap');
    const layout = host.layout();
    const viewport = viewportOf();
    const projection = Navigation.project({
        positions: layout.positions,
        box: MINIMAP,
        padding: 8,
        ...(viewport !== undefined ? { viewport } : {}),
    });
    minimapProjection = projection;

    const dots = host.model.nodes.flatMap((node) => {
        const position = layout.positions.get(node.id);
        if (!position) return [];
        const point = projection.project(position);
        const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        dot.setAttribute('cx', String(round(point.x)));
        dot.setAttribute('cy', String(round(point.y)));
        dot.setAttribute('r', '3');
        dot.setAttribute('class', `dot dot--${node.status}`);
        dot.setAttribute('data-id', node.id);
        return [dot];
    });

    const viewRect = projection.viewRect;
    const frame = viewRect
        ? (() => {
              const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
              rect.setAttribute('x', String(round(viewRect.x)));
              rect.setAttribute('y', String(round(viewRect.y)));
              rect.setAttribute('width', String(round(viewRect.width)));
              rect.setAttribute('height', String(round(viewRect.height)));
              rect.setAttribute('class', 'view');
              return rect;
          })()
        : undefined;

    svg.replaceChildren(...(frame ? [frame] : []), ...dots);
}

let searchResults: readonly BuildNode[] = [];
let searchIndex = -1;

function paintSearchCursor(): void {
    const input = el<HTMLInputElement>('search');
    const buttons = [...el('results').querySelectorAll<HTMLButtonElement>('.result')];
    buttons.forEach((button, index) => {
        const active = index === searchIndex;
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-selected', String(active));
    });
    if (buttons[searchIndex]) input.setAttribute('aria-activedescendant', buttons[searchIndex]!.id);
    else input.removeAttribute('aria-activedescendant');
    buttons[searchIndex]?.scrollIntoView({ block: 'nearest' });
}

function renderSearch(query: string, reset = false): void {
    const results = el('results');
    const input = el<HTMLInputElement>('search');
    const status = el('search-status');
    const activeId = reset ? undefined : searchResults[searchIndex]?.id;

    if (!query.trim()) {
        searchResults = [];
        searchIndex = -1;
        results.replaceChildren();
        status.textContent = '';
        input.setAttribute('aria-expanded', 'false');
        input.removeAttribute('aria-activedescendant');
        return;
    }

    searchResults = Navigation.search(host.model, query, searchableFields);
    searchIndex = activeId ? searchResults.findIndex((hit) => hit.id === activeId) : -1;
    results.replaceChildren(
        ...searchResults.map((hit, index) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.id = `sg-search-result-${index}`;
            button.className = 'result';
            button.setAttribute('role', 'option');
            button.dataset.id = hit.id;
            button.textContent = `${hit.label} · ${hit.summary ?? hit.outcome}`;
            button.addEventListener('click', () => {
                searchIndex = index;
                paintSearchCursor();
                select([hit.id]);
            });
            return button;
        }),
    );
    status.textContent = searchResults.length
        ? `${searchResults.length} ${searchResults.length === 1 ? 'match' : 'matches'} · ↑↓ Enter`
        : 'No matches';
    input.setAttribute('aria-expanded', 'true');
    paintSearchCursor();
}

function renderEvidence(capability: Capability, evidence: readonly string[]) {
    el('evidence-title').textContent = capability.title;
    el('evidence-summary').textContent = capability.summary;
    el('evidence-modules').textContent = capability.modules.join(' · ');
    el('evidence').replaceChildren(
        ...evidence.map((line) => {
            const row = document.createElement('div');
            row.className = 'evidence-line';
            row.textContent = line;
            return row;
        }),
    );
}

function openOverlay(nodeID: string) {
    const dialog = el<HTMLElement>('overlay');
    const scoped = extractSubgraph(host.model, nodeID, { childEdgeKind: 'part-of' });

    el('overlay-title').textContent = scoped.root?.label ?? nodeID;
    el('overlay-body').replaceChildren(
        ...scoped.nodes.map((node) => {
            const row = document.createElement('div');
            row.className = 'overlay-node';
            row.dataset.id = node.id;
            row.textContent = `${node.label} · ${node.status}`;
            return row;
        }),
    );

    dialog.hidden = false;
    scope?.dispose();
    scope = new ScopedOverlay({ container: dialog, onClose: () => closeOverlay() });
}

function closeOverlay() {
    scope?.dispose();
    scope = undefined;
    el('overlay').hidden = true;
}

function openDiff() {
    const dialog = el<HTMLElement>('diff');
    dialog.hidden = false;
    renderCodeDiff(el('diff-body'), host.diffs(), {
        toneClass: (tone: string) => `diff-line diff-line--${tone}`,
        fileClass: 'diff-file',
    });
    diffScope?.dispose();
    const initialFocus = dialog.querySelector<HTMLElement>('button');
    diffScope = new ScopedOverlay({
        container: dialog,
        ...(initialFocus !== null ? { initialFocus } : {}),
        onClose: () => closeDiff(),
    });
}

function closeDiff() {
    diffScope?.dispose();
    diffScope = undefined;
    el('diff').hidden = true;
}

function applyFocusOverlay(model: RenderModel, overlay: FocusOverlay | undefined): RenderModel {
    if (!overlay) return model;

    return {
        ...model,
        nodes: model.nodes.map((node) => {
            const opacity = getFocusOpacity(overlay.get(node.id) ?? Infinity);
            if (opacity === 1) return node;
            return {
                ...node,
                data: {
                    ...node.data,
                    style: {
                        ...((node.data?.style as Record<string, string> | undefined) ?? {}),
                        filter: `brightness(${opacity})`,
                        opacity: String(opacity),
                    },
                },
            };
        }),
    };
}

function paint() {
    const renderModel = host.renderModel();
    const modelWithFocus = applyFocusOverlay(renderModel, currentFocusOverlay);

    painter?.paint(modelWithFocus);

    mirror?.setItems(
        host.model.nodes.map((node) => ({
            id: node.id,
            label: node.label,
            kind: node.kind,
            status: node.status,
        })),
    );
    mirror?.setEdges(
        host.model.edges.map((edge) => ({
            id: edge.id,
            source: edge.source,
            target: edge.target,
            kind: edge.kind,
            label: `${edge.kind} → ${edge.target}`,
        })),
    );
    mirror?.setSelected(host.controller.selection);

    el('state').textContent =
        `${host.view} · ${host.level} · ${host.depth} · ${rendererID}` +
        (rendererID === 'svg' ? ' (static — no pan, zoom or selection)' : '');
    paintTrail(
        el('trail'),
        host.controller.trail,
        () => host.controller.back(),
        (id) => select([id]),
    );
    renderMinimap();
    updateZoomReadout();
}

function syncPickers(): void {
    for (const [prefix, current] of Object.entries(PICKERS)) {
        for (const button of document.querySelectorAll<HTMLButtonElement>(`[id^="${prefix}-"]`))
            button.setAttribute('aria-pressed', String(button.id === `${prefix}-${current()}`));
    }
}

/**
 * The camera follows the content: a view change replaces the model, so the camera is framed again.
 * The floor keeps a card legible — half its natural size, which is what the lane views are read at.
 * The minimap is drawn over the canvas, so the frame keeps the content clear of it (T6.10).
 */
let wasNarrow = window.innerWidth <= 1000;

function fitCamera(ids?: readonly string[]) {
    const narrow = window.innerWidth <= 1000;
    renderer?.fit(ids, {
        minScale: narrow ? 0.25 : 0.5,
        insets: narrow
            ? {}
            : { right: MINIMAP.width + MINIMAP_GAP, bottom: MINIMAP.height + MINIMAP_GAP },
    });
}

function fitReadable(): void {
    renderer?.fit(
        host.model.nodes.slice(0, 6).map((node) => node.id),
        {
            minScale: 1,
            insets: { right: MINIMAP.width + MINIMAP_GAP, bottom: MINIMAP.height + MINIMAP_GAP },
        },
    );
}

let viewportUnsubscribe: (() => void) | undefined;

/** The renderer's own zoom scale: normalized 0..1 for SpaceGraph, a raw range for Cytoscape. */
function zoomRange(): { min: number; max: number } {
    return renderer?.capabilities?.zoomRange ?? { min: 0, max: 1 };
}

/**
 * The header readout follows every camera move (wheel, keys, minimap, fit), so zooming never
 * happens silently. The percentage is the position in the renderer's zoom range; activating it
 * fits all nodes, like the Fit button. The static SVG renderer has no zoom to show.
 */
function updateZoomReadout(): void {
    const value = el<HTMLButtonElement>('zoom-value');
    const zoomOut = el<HTMLButtonElement>('zoom-out');
    const zoomIn = el<HTMLButtonElement>('zoom-in');
    const viewport = rendererID === 'svg' ? undefined : renderer?.getViewport?.();
    if (!viewport) {
        value.textContent = '—';
        value.setAttribute('aria-label', 'Zoom unavailable for the static renderer');
        value.disabled = true;
        zoomOut.disabled = true;
        zoomIn.disabled = true;
        return;
    }
    const { min, max } = zoomRange();
    const percent = round(((viewport.zoom - min) / (max - min || 1)) * 100);
    value.disabled = false;
    value.textContent = `${percent}%`;
    value.setAttribute('aria-label', `Zoom ${percent} percent. Activate to fit all nodes.`);
    zoomOut.disabled = viewport.zoom <= min + 1e-9;
    zoomIn.disabled = viewport.zoom >= max - 1e-9;
}

/** One button step: a fixed fraction of the renderer's zoom range, clamped at both ends. */
function applyZoom(direction: 1 | -1): void {
    const viewport = renderer?.getViewport?.();
    if (!viewport || rendererID === 'svg') return;
    const { min, max } = zoomRange();
    const zoom = Math.min(max, Math.max(min, viewport.zoom + direction * (max - min) * 0.15));
    renderer?.setViewport({ ...viewport, zoom });
    updateZoomReadout();
}

async function mountRenderer(id: RendererID): Promise<void> {
    host.controller.unbind();
    viewportUnsubscribe?.();
    viewportUnsubscribe = undefined;
    renderer?.dispose();
    renderer = undefined;
    painter = undefined;
    el('canvas').replaceChildren();
    el('svg').replaceChildren();
    rendererID = id;

    const svg = id === 'svg';
    el('stage').dataset.renderer = id;
    el('canvas').hidden = svg;
    el('svg').hidden = !svg;

    const next: GraphRenderer = svg
        ? new SvgRenderer()
        : id === 'cytoscape'
          ? new CytoscapeRenderer()
          : new SpaceGraphRenderer();
    renderer = next;
    painter = createPatchPainter(next);
    await next.mount(svg ? el('svg') : el('canvas'), { theme: readTheme(), projection: '2d' });
    if (!svg) {
        host.controller.bind(next);
        viewportUnsubscribe = next.on('viewportChange', () => updateZoomReadout());
    }
    paint();
    if (!svg) {
        fitCamera();
        updateZoomReadout();
    }
}

function runCapability(capability: Capability) {
    if (capability.status === 'stub') {
        renderEvidence(capability, [
            `Not implemented yet — ${capability.reason ?? 'this capability has no subject in the pipeline model.'}`,
        ]);
        for (const button of el('gallery').querySelectorAll<HTMLButtonElement>(
            '[data-capability]',
        )) {
            button.setAttribute(
                'aria-pressed',
                String(button.dataset.capability === capability.id),
            );
        }
        return;
    }

    const reframed = capability.view !== undefined || capability.level !== undefined;

    if (capability.view) host.view = capability.view;
    if (capability.level) host.level = capability.level;
    if (capability.depth) {
        host.depth = capability.depth;
        renderer?.setDepth(capability.depth);
    }

    if (capability.select) host.select(capability.select);

    const context = host.context(readTheme(), {
        rendererName: rendererName(),
        ...(renderer?.capabilities !== undefined ? { capabilities: renderer.capabilities } : {}),
    });

    if (capability.id === 'focus') {
        currentFocusOverlay = computeFocusOverlay({
            model: context.model,
            selection: context.selection,
            maxDistance: 3,
        });
    } else {
        currentFocusOverlay = undefined;
    }

    syncViews();
    syncPickers();
    paint();
    if (reframed) fitCamera();

    renderEvidence(capability, capability.run(context));

    if (capability.overlay) openOverlay(capability.overlay);
    if (capability.diff) openDiff();

    for (const button of el('gallery').querySelectorAll<HTMLButtonElement>('[data-capability]')) {
        button.setAttribute('aria-pressed', String(button.dataset.capability === capability.id));
    }
}

function rendererName(): string {
    if (rendererID === 'svg') return 'Static SVG';
    if (rendererID === 'cytoscape') return 'Cytoscape';
    return 'SpaceGraph';
}

function emptyState(message: string): HTMLElement {
    const row = document.createElement('p');
    row.className = 'empty-state';
    row.textContent = message;
    return row;
}

function renderGallery(query = '') {
    const needle = query.trim().toLowerCase();
    const matches = needle
        ? CAPABILITIES.filter((capability) =>
              `${capability.title} ${capability.summary} ${capability.modules.join(' ')}`
                  .toLowerCase()
                  .includes(needle),
          )
        : CAPABILITIES;
    el('gallery').replaceChildren(
        ...(matches.length
            ? matches.map((capability) => {
                  const button = document.createElement('button');
                  button.type = 'button';
                  button.className = 'capability';
                  button.dataset.capability = capability.id;
                  button.setAttribute('aria-pressed', 'false');
                  button.title = `${capability.title} — ${capability.summary}\n${capability.modules.join(' · ')}`;
                  if (capability.status === 'stub') {
                      button.dataset.status = 'stub';
                      button.title += `\n\nNot implemented yet — ${capability.reason ?? ''}`;
                  }

                  const title = document.createElement('span');
                  title.className = 'capability-title';
                  title.textContent = capability.title;

                  button.append(title);
                  if (capability.status === 'stub') {
                      const badge = document.createElement('span');
                      badge.className = 'capability-stub';
                      badge.textContent = 'Not implemented yet';
                      button.append(badge);
                  }
                  button.addEventListener('click', () => runCapability(capability));
                  return button;
              })
            : [emptyState('No capabilities match — clear the filter.')]),
    );
}

/** The layout picker: the same model in every shape the host can draw. */
function renderViews() {
    el('views').replaceChildren(
        ...HOST_VIEWS.map((view) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.dataset.view = view;
            button.textContent = view;
            button.addEventListener('click', () => setView(view));
            return button;
        }),
    );

    syncViews();
}

function syncViews() {
    for (const button of el('views').querySelectorAll<HTMLButtonElement>('[data-view]')) {
        button.setAttribute('aria-pressed', String(button.dataset.view === host.view));
    }
}

function setView(view: HostView) {
    host.view = view;
    syncViews();
    paint();
    fitCamera();
}

async function main(): Promise<void> {
    document.documentElement.dataset.theme = themeName;

    mirror = new a11y.AccessibilityLayer(el('a11y'), {
        label: 'Pipeline nodes (keyboard)',
        onSelect: (id) => select([id]),
        onEscape: () => select([]),
        formatSelection: (labels) =>
            labels.length ? `Selected ${labels.join(', ')}` : 'Selection cleared',
        edgeAnnouncer: (edges) =>
            `Connections: ${edges.map((edge) => edge.label ?? edge.kind).join('; ')}`,
    });

    host.controller.onChange(() => {
        paint();
        renderSearch(el<HTMLInputElement>('search').value);
    });

    renderGallery();
    renderViews();

    const bindPicker = <T extends string>(
        prefix: string,
        ids: readonly T[],
        apply: (id: T) => void,
    ) => {
        for (const id of ids)
            el(`${prefix}-${id}`).addEventListener('click', () => {
                apply(id);
                syncPickers();
            });
    };

    el('fit-all').addEventListener('click', () => fitCamera());
    el('fit-read').addEventListener('click', () => fitReadable());
    el('zoom-in').addEventListener('click', () => applyZoom(1));
    el('zoom-out').addEventListener('click', () => applyZoom(-1));
    el('zoom-value').addEventListener('click', () => fitCamera());
    const minimapEl = el('minimap');
    let minimapDragging = false;
    const navigateMinimap = (event: PointerEvent) => {
        if (!minimapProjection || !renderer) return;
        const svg = svgEl('minimap');
        const rect = svg.getBoundingClientRect();
        const point = minimapProjection.unproject({
            x: ((event.clientX - rect.left) / rect.width) * MINIMAP.width,
            y: ((event.clientY - rect.top) / rect.height) * MINIMAP.height,
        });
        const viewport = renderer.getViewport?.();
        if (!viewport) return;
        renderer.setViewport({
            ...viewport,
            center: [point.x, point.y, viewport.center[2] ?? 0],
        });
    };
    minimapEl.addEventListener('pointerdown', (event) => {
        minimapDragging = true;
        minimapEl.setPointerCapture?.(event.pointerId);
        navigateMinimap(event);
    });
    minimapEl.addEventListener('pointermove', (event) => {
        if (minimapDragging) navigateMinimap(event);
    });
    minimapEl.addEventListener('pointerup', () => (minimapDragging = false));
    minimapEl.addEventListener('pointercancel', () => (minimapDragging = false));
    el('minimap').addEventListener('keydown', (event) => {
        if (!minimapProjection || !renderer) return;
        const dx = event.key === 'ArrowRight' ? 20 : event.key === 'ArrowLeft' ? -20 : 0;
        const dy = event.key === 'ArrowDown' ? 20 : event.key === 'ArrowUp' ? -20 : 0;
        if (!dx && !dy) return;
        const viewport = renderer.getViewport?.();
        if (!viewport) return;
        event.preventDefault();
        const center = minimapProjection.unproject({
            x: MINIMAP.width / 2,
            y: MINIMAP.height / 2,
        });
        const next = minimapProjection.unproject({
            x: MINIMAP.width / 2 + dx,
            y: MINIMAP.height / 2 + dy,
        });
        renderer.setViewport({
            ...viewport,
            center: [
                viewport.center[0] + next.x - center.x,
                viewport.center[1] + next.y - center.y,
                viewport.center[2] ?? 0,
            ],
        });
    });
    bindPicker(
        'renderer',
        ['spacegraph', 'cytoscape', 'svg'] as const,
        (id) => void mountRenderer(id),
    );
    bindPicker('theme', ['dark', 'light'] as const, (id) => {
        themeName = id;
        document.documentElement.dataset.theme = id;
        const theme = readTheme();
        renderer?.setTheme(theme);
        paint();
    });
    bindPicker('depth', DEPTHS, (mode) => {
        host.depth = mode;
        renderer?.setDepth(mode);
        paint();
    });

    const searchInput = el<HTMLInputElement>('search');
    searchInput.addEventListener('input', (event) =>
        renderSearch((event.target as HTMLInputElement).value, true),
    );
    searchInput.addEventListener('keydown', (event) => {
        if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && searchResults.length) {
            event.preventDefault();
            const step = event.key === 'ArrowDown' ? 1 : -1;
            searchIndex = (searchIndex + step + searchResults.length) % searchResults.length;
            paintSearchCursor();
        } else if (event.key === 'Enter' && searchResults.length) {
            event.preventDefault();
            const index = searchIndex < 0 ? 0 : searchIndex;
            searchIndex = index;
            paintSearchCursor();
            select([searchResults[index]!.id]);
        } else if (event.key === 'Escape') {
            searchInput.value = '';
            renderSearch('', true);
        }
    });
    el<HTMLInputElement>('gallery-filter').addEventListener('input', (event) =>
        renderGallery((event.target as HTMLInputElement).value),
    );
    el('overlay-close').addEventListener('click', () => closeOverlay());
    el('diff-close').addEventListener('click', () => closeDiff());
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && (scope || diffScope)) {
            if (scope) closeOverlay();
            else closeDiff();
            return;
        }
        if (event.ctrlKey || event.metaKey || event.altKey || isEditableTarget(event.target))
            return;
        if (event.key === 'f') {
            event.preventDefault();
            fitCamera();
        }
        if (event.key === 'F') {
            event.preventDefault();
            const selected = host.controller.selection;
            fitCamera(selected.length > 0 ? selected : undefined);
        }
        if (event.key === '+' || event.key === '=') {
            event.preventDefault();
            applyZoom(1);
        }
        if (event.key === '-') {
            event.preventDefault();
            applyZoom(-1);
        }
        if (event.key === '/') {
            event.preventDefault();
            el<HTMLInputElement>('search').focus();
        }
    });
    window.addEventListener('resize', () => {
        renderer?.resize();
        paint();
        const narrow = window.innerWidth <= 1000;
        if (narrow !== wasNarrow) {
            wasNarrow = narrow;
            fitCamera();
        }
    });

    await mountRenderer('spacegraph');
    const requested = new URLSearchParams(location.search).get('capability');
    runCapability(CAPABILITIES.find((entry) => entry.id === requested) ?? CAPABILITIES[0]!);

    publishApi('demo', {
        capabilities: () => CAPABILITIES.map((capability) => capability.id),
        run: (id: string) => {
            const capability = CAPABILITIES.find((entry) => entry.id === id);
            if (capability) runCapability(capability);
        },
        evidence: () => [...el('evidence').children].map((child) => child.textContent ?? ''),
        renderer: () => rendererID,
        view: () => host.view,
        views: () => [...HOST_VIEWS],
        setView: (view: string) => {
            if ((HOST_VIEWS as readonly string[]).includes(view)) setView(view as HostView);
        },
        level: () => host.level,
        selection: () => host.controller.selection,
        overlayOpen: () => !el('overlay').hidden,
        diffOpen: () => !el('diff').hidden,
        search: (query: string) =>
            Navigation.search(host.model, query, searchableFields).map((hit) => hit.id),
        viewport: () => renderer?.getViewport?.(),
    });
    markSgDemoReady();
}

void main();
