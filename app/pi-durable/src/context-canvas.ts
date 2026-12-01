import type { UsageSummary } from 'spacegraphjs/a11y';

export const CONTEXT_CANVAS_BANDS = [
    { kind: 'system', label: 'System' },
    { kind: 'tools', label: 'Tools' },
    { kind: 'memory', label: 'Memory' },
    { kind: 'messages', label: 'Messages' },
    { kind: 'tasks', label: 'Tasks' },
    { kind: 'artifacts', label: 'Artifacts' },
] as const;

export type ContextCanvasKind = (typeof CONTEXT_CANVAS_BANDS)[number]['kind'];

export type ContextCanvasNode = {
    readonly id: string;
    readonly label: string;
    readonly kind: string;
    readonly data?: Readonly<Record<string, unknown>> | undefined;
};

export type ContextCanvasSource = {
    readonly nodes: readonly ContextCanvasNode[];
    readonly usage: UsageSummary;
    readonly contextWindow?: number;
};

export type ContextCanvasItem = {
    readonly id: string;
    readonly label: string;
    readonly band: ContextCanvasKind;
    readonly sourceKind: string;
    readonly role?: string;
    readonly status?: string;
    readonly weight: number;
};

export type ContextCanvasBand = {
    readonly kind: ContextCanvasKind;
    readonly label: string;
    readonly items: readonly ContextCanvasItem[];
    readonly weight: number;
};

export type ContextCanvasModel = {
    readonly bands: readonly ContextCanvasBand[];
    readonly total: number;
    readonly usage: UsageSummary;
    readonly contextWindow?: number;
};

export const CONTEXT_CANVAS_SIZE = { width: 1000, height: 700 } as const;

const BAND_BY_KIND: Readonly<Record<string, ContextCanvasKind>> = {
    run: 'system',
    agent: 'system',
    action: 'tools',
    state: 'memory',
    boundary: 'memory',
    message: 'messages',
    unit: 'messages',
    task: 'tasks',
    pending: 'tasks',
    artifact: 'artifacts',
};

const textValue = (value: unknown): string | undefined =>
    typeof value === 'string' && value ? value : undefined;

const weightOf = (label: string): number => Math.max(1, Math.min(24, Math.ceil(label.length / 8)));

export const contextCanvasModel = (source: ContextCanvasSource): ContextCanvasModel => {
    const items = source.nodes.map((node): ContextCanvasItem => {
        const role = textValue(node.data?.['role']);
        const status = textValue(node.data?.['status']);
        return {
            id: node.id,
            label: node.label,
            band: BAND_BY_KIND[node.kind] ?? 'memory',
            sourceKind: node.kind,
            weight: weightOf(node.label),
            ...(role ? { role } : {}),
            ...(status ? { status } : {}),
        };
    });
    const bands = CONTEXT_CANVAS_BANDS.flatMap(({ kind, label }): readonly ContextCanvasBand[] => {
        const bandItems = items.filter((item) => item.band === kind);
        return bandItems.length
            ? [
                  {
                      kind,
                      label,
                      items: bandItems,
                      weight: bandItems.reduce((sum, item) => sum + item.weight, 0),
                  },
              ]
            : [];
    });
    return {
        bands,
        total: items.length,
        usage: source.usage,
        ...(source.contextWindow !== undefined ? { contextWindow: source.contextWindow } : {}),
    };
};

export type ContextCanvasBox = {
    readonly id: string;
    readonly band: ContextCanvasKind;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
};

export type ContextCanvasBandLayout = {
    readonly kind: ContextCanvasKind;
    readonly y: number;
    readonly height: number;
};

export type ContextCanvasLayout = {
    readonly boxes: readonly ContextCanvasBox[];
    readonly bands: readonly ContextCanvasBandLayout[];
};

/** One deterministic layout: bands stack by weight, items fill their band by label weight. */
export const layoutContextCanvas = (model: ContextCanvasModel): ContextCanvasLayout => {
    const totalWeight = model.bands.reduce((sum, band) => sum + band.weight, 0) || 1;
    let y = 0;
    const boxes: ContextCanvasBox[] = [];
    const bands = model.bands.map((band): ContextCanvasBandLayout => {
        const height = Math.max(1, (band.weight / totalWeight) * CONTEXT_CANVAS_SIZE.height);
        let x = 0;
        for (const item of band.items) {
            const width = Math.max(1, (item.weight / band.weight) * CONTEXT_CANVAS_SIZE.width);
            boxes.push({ id: item.id, band: band.kind, x, y, width, height });
            x += width;
        }
        const placed = { kind: band.kind, y, height };
        y += height;
        return placed;
    });
    return { boxes, bands };
};

export type ContextZoomLevel = 'overview' | 'group' | 'item' | 'detail';

export const contextZoomLevel = (zoom: number): ContextZoomLevel =>
    zoom < 0.5 ? 'overview' : zoom < 1 ? 'group' : zoom < 2.5 ? 'item' : 'detail';

export type ContextCanvasOptions = {
    readonly source: () => ContextCanvasSource;
    readonly onReveal?: (id: string) => void;
    readonly onDetail?: (id: string) => void;
    readonly onMute?: (kind: string) => void;
    readonly onResetFilters?: () => void;
    readonly onClose?: () => void;
    readonly reducedMotion?: boolean;
};

export type ContextCanvasHandle = {
    readonly element: HTMLElement;
    render(): void;
    setZoom(zoom: number): void;
    zoomBy(delta: number): void;
    fit(): void;
    focus(id: string): void;
    activeID(): string | undefined;
    dispose(): void;
};

const ZOOM_MIN = 0.2;
const ZOOM_MAX = 4;
const clamp = (value: number, min: number, max: number): number =>
    Math.min(max, Math.max(min, value));

/** One mount for the zoomable context map: DOM zoom surface, keyboard pan and a11y live region. */
export const mountContextCanvas = (
    container: HTMLElement,
    options: ContextCanvasOptions,
): ContextCanvasHandle => {
    const root = document.createElement('section');
    root.className = 'context-canvas';
    root.dataset['reducedMotion'] = String(Boolean(options.reducedMotion));
    root.setAttribute('aria-label', 'Context canvas');

    const head = document.createElement('div');
    head.className = 'canvas-head';
    const title = document.createElement('h2');
    title.textContent = 'Context canvas';
    const usage = document.createElement('span');
    usage.className = 'usage';
    const zoomLabel = document.createElement('span');
    zoomLabel.className = 'zoom';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'action';
    close.textContent = 'Close';
    close.addEventListener('click', () => options.onClose?.());
    head.append(title, usage, zoomLabel, close);

    const viewport = document.createElement('div');
    viewport.className = 'canvas-viewport';
    viewport.tabIndex = 0;
    viewport.setAttribute('role', 'group');
    viewport.setAttribute('aria-label', 'Zoomable context map');
    viewport.setAttribute('aria-describedby', 'context-canvas-keys');
    const keys = document.createElement('p');
    keys.id = 'context-canvas-keys';
    keys.className = 'canvas-live';
    keys.textContent =
        'Zoom with plus and minus, fit with 0, pan with arrow keys, Enter for detail, m mutes the focused kind, r resets filters.';
    const space = document.createElement('div');
    space.className = 'canvas-space';
    const detail = document.createElement('aside');
    detail.className = 'canvas-detail';
    detail.setAttribute('aria-label', 'Focused context');
    detail.hidden = true;
    const detailTitle = document.createElement('b');
    const detailBody = document.createElement('dl');
    const reveal = document.createElement('button');
    reveal.type = 'button';
    reveal.className = 'action';
    reveal.textContent = 'Reveal in graph';
    reveal.addEventListener('click', () => {
        if (active) options.onReveal?.(active);
    });
    detail.append(detailTitle, detailBody, reveal);
    const live = document.createElement('p');
    live.className = 'canvas-live';
    live.setAttribute('aria-live', 'polite');
    live.setAttribute('role', 'status');
    viewport.append(space, detail, live);
    root.append(head, viewport, keys);

    const itemElements = new Map<string, HTMLButtonElement>();
    const bandElements = new Map<ContextCanvasKind, HTMLElement>();
    let model = contextCanvasModel(options.source());
    let layout = layoutContextCanvas(model);
    let zoom = 0.6;
    let offsetX = 0;
    let offsetY = 0;
    let active: string | undefined;
    let dragging = false;
    let moved = false;
    let startX = 0;
    let startY = 0;
    let startOffsetX = 0;
    let startOffsetY = 0;

    const applyTransform = (): void => {
        space.style.transform = `translate(${offsetX}px, ${offsetY}px) scale(${zoom})`;
        root.dataset['level'] = contextZoomLevel(zoom);
        zoomLabel.textContent = `${Math.round(zoom * 100)}%`;
    };

    const announce = (text: string): void => {
        live.textContent = text;
    };

    const detailRow = (label: string, value: string): HTMLElement[] => {
        const term = document.createElement('dt');
        term.textContent = label;
        const description = document.createElement('dd');
        description.textContent = value;
        return [term, description];
    };

    const activeItem = (): ContextCanvasItem | undefined =>
        active
            ? model.bands.flatMap((band) => band.items).find((entry) => entry.id === active)
            : undefined;

    const setActive = (id: string | undefined): void => {
        active = id;
        for (const [key, element] of itemElements) {
            element.setAttribute('aria-current', String(key === id));
        }
        const item = activeItem();
        detail.hidden = !item;
        if (!item) return;
        detailTitle.textContent = item.label;
        detailBody.replaceChildren(
            ...detailRow('Band', item.band),
            ...detailRow('Source', item.sourceKind),
            ...(item.role ? detailRow('Role', item.role) : []),
            ...(item.status ? detailRow('Status', item.status) : []),
            ...detailRow('ID', item.id),
        );
        announce(`${item.band}: ${item.label}. Press Enter for detail.`);
    };

    const anchor = (px: number, py: number, nextZoom: number): void => {
        const worldX = (px - offsetX) / zoom;
        const worldY = (py - offsetY) / zoom;
        zoom = clamp(nextZoom, ZOOM_MIN, ZOOM_MAX);
        offsetX = px - worldX * zoom;
        offsetY = py - worldY * zoom;
        applyTransform();
    };

    const viewportCenter = (): { readonly x: number; readonly y: number } => ({
        x: viewport.clientWidth / 2,
        y: viewport.clientHeight / 2,
    });

    const fit = (): void => {
        const width = viewport.clientWidth || CONTEXT_CANVAS_SIZE.width;
        const height = viewport.clientHeight || CONTEXT_CANVAS_SIZE.height;
        zoom = clamp(
            Math.min(width / CONTEXT_CANVAS_SIZE.width, height / CONTEXT_CANVAS_SIZE.height),
            ZOOM_MIN,
            ZOOM_MAX,
        );
        offsetX = (width - CONTEXT_CANVAS_SIZE.width * zoom) / 2;
        offsetY = (height - CONTEXT_CANVAS_SIZE.height * zoom) / 2;
        applyTransform();
    };

    const focus = (id: string): void => {
        const element = itemElements.get(id);
        const box = layout.boxes.find((entry) => entry.id === id);
        setActive(id);
        if (!box) return;
        zoom = Math.max(zoom, 1);
        offsetX = viewport.clientWidth / 2 - (box.x + box.width / 2) * zoom;
        offsetY = viewport.clientHeight / 2 - (box.y + box.height / 2) * zoom;
        applyTransform();
        element?.focus();
    };

    const render = (): void => {
        model = contextCanvasModel(options.source());
        layout = layoutContextCanvas(model);
        usage.textContent = `${model.total} nodes · ${model.bands.length} bands · ${model.usage.totalTokens} tok · $${model.usage.cost.toFixed(4)}`;
        const seenBands = new Set<ContextCanvasKind>();
        for (const band of layout.bands) {
            const label = bandElements.get(band.kind) ?? document.createElement('div');
            if (!bandElements.has(band.kind)) {
                label.className = 'canvas-band';
                bandElements.set(band.kind, label);
                space.append(label);
            }
            label.style.top = `${band.y}px`;
            label.textContent =
                model.bands.find((entry) => entry.kind === band.kind)?.label ?? band.kind;
            seenBands.add(band.kind);
        }
        for (const [kind, element] of bandElements) {
            if (seenBands.has(kind)) continue;
            element.remove();
            bandElements.delete(kind);
        }
        const itemByID = new Map(
            model.bands.flatMap((band) => band.items.map((item) => [item.id, item] as const)),
        );
        const seenItems = new Set<string>();
        for (const box of layout.boxes) {
            const item = itemByID.get(box.id);
            if (!item) continue;
            const element = itemElements.get(box.id) ?? document.createElement('button');
            if (!itemElements.has(box.id)) {
                element.type = 'button';
                element.className = 'canvas-item';
                element.addEventListener('click', () => {
                    if (moved) return;
                    setActive(box.id);
                    options.onReveal?.(box.id);
                });
                element.addEventListener('dblclick', () => options.onDetail?.(box.id));
                element.addEventListener('focus', () => setActive(box.id));
                itemElements.set(box.id, element);
                space.append(element);
            }
            element.dataset['band'] = box.band;
            element.dataset['id'] = box.id;
            element.style.left = `${box.x}px`;
            element.style.top = `${box.y}px`;
            element.style.width = `${box.width}px`;
            element.style.height = `${box.height}px`;
            element.textContent = item.label;
            element.setAttribute('aria-label', `${box.band}: ${item.label}`);
            element.setAttribute('aria-current', String(box.id === active));
            seenItems.add(box.id);
        }
        for (const [id, element] of itemElements) {
            if (seenItems.has(id)) continue;
            element.remove();
            itemElements.delete(id);
        }
        applyTransform();
        if (active) setActive(active);
        else
            announce(
                `${model.total} nodes in ${model.bands.length} bands. Use arrow keys to pan and plus or minus to zoom.`,
            );
    };

    const onWheel = (event: WheelEvent): void => {
        event.preventDefault();
        const rect = viewport.getBoundingClientRect();
        const factor = Math.exp(-event.deltaY * 0.0015);
        anchor(event.clientX - rect.left, event.clientY - rect.top, zoom * factor);
    };

    const onPointerDown = (event: PointerEvent): void => {
        if (event.button !== 0) return;
        dragging = true;
        moved = false;
        startX = event.clientX;
        startY = event.clientY;
        startOffsetX = offsetX;
        startOffsetY = offsetY;
        viewport.setPointerCapture?.(event.pointerId);
    };

    const onPointerMove = (event: PointerEvent): void => {
        if (!dragging) return;
        const dx = event.clientX - startX;
        const dy = event.clientY - startY;
        if (Math.abs(dx) + Math.abs(dy) > 4) moved = true;
        offsetX = startOffsetX + dx;
        offsetY = startOffsetY + dy;
        applyTransform();
    };

    const onPointerUp = (event: PointerEvent): void => {
        if (!dragging) return;
        dragging = false;
        viewport.releasePointerCapture?.(event.pointerId);
        window.setTimeout(() => {
            moved = false;
        }, 0);
    };

    const onKeyDown = (event: KeyboardEvent): void => {
        const target = event.target as HTMLElement | null;
        if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
        if (event.key === '+' || event.key === '=') {
            event.preventDefault();
            event.stopPropagation();
            const center = viewportCenter();
            anchor(center.x, center.y, zoom * 1.2);
            return;
        }
        if (event.key === '-') {
            event.preventDefault();
            event.stopPropagation();
            const center = viewportCenter();
            anchor(center.x, center.y, zoom / 1.2);
            return;
        }
        if (event.key === '0') {
            event.preventDefault();
            event.stopPropagation();
            fit();
            return;
        }
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            setActive(undefined);
            fit();
            return;
        }
        if (event.key === 'Enter' && active) {
            event.preventDefault();
            event.stopPropagation();
            options.onDetail?.(active);
            return;
        }
        if (event.key === 'm') {
            const item = activeItem();
            if (!item) return;
            event.preventDefault();
            event.stopPropagation();
            options.onMute?.(item.sourceKind);
            return;
        }
        if (event.key === 'r') {
            event.preventDefault();
            event.stopPropagation();
            options.onResetFilters?.();
            return;
        }
        if (!event.key.startsWith('Arrow')) return;
        event.preventDefault();
        event.stopPropagation();
        const step = 60;
        if (event.key === 'ArrowLeft') offsetX -= step;
        if (event.key === 'ArrowRight') offsetX += step;
        if (event.key === 'ArrowUp') offsetY -= step;
        if (event.key === 'ArrowDown') offsetY += step;
        applyTransform();
    };

    viewport.addEventListener('wheel', onWheel, { passive: false });
    viewport.addEventListener('pointerdown', onPointerDown);
    viewport.addEventListener('pointermove', onPointerMove);
    viewport.addEventListener('pointerup', onPointerUp);
    viewport.addEventListener('keydown', onKeyDown);

    container.append(root);
    render();
    fit();

    return {
        element: root,
        render,
        setZoom: (next) => {
            const center = viewportCenter();
            anchor(center.x, center.y, next);
        },
        zoomBy: (delta) => {
            const center = viewportCenter();
            anchor(center.x, center.y, zoom + delta);
        },
        fit,
        focus,
        activeID: () => active,
        dispose: () => {
            viewport.removeEventListener('wheel', onWheel);
            viewport.removeEventListener('pointerdown', onPointerDown);
            viewport.removeEventListener('pointermove', onPointerMove);
            viewport.removeEventListener('pointerup', onPointerUp);
            viewport.removeEventListener('keydown', onKeyDown);
            root.remove();
        },
    };
};
