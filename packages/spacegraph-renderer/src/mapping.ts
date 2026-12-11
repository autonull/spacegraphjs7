import {
    edgeStyleFor,
    parseColor as contractParseColor,
    statusColor as contractStatusColor,
    type RenderEdge,
    type RenderModel,
    type RenderNode,
    type RenderTheme,
} from '@spacegraphjs/renderer';
import type { AccessibleItem } from 'spacegraphjs/a11y';
import type { EdgeSpec, NodeData, NodeSpec, SpaceGraphTheme } from 'spacegraphjs/activity';

// The adapter never interprets host semantics: it maps a render-facing node/edge to a core spec.

const FALLBACK_COLOR = 0x888888;

/**
 * RF.6 — map the renderer-facing theme onto the core theme so selection/focus/hover outlines, edge
 * colours, the edge-label pill, and label typography all follow the host instead of core defaults.
 */
export function spaceGraphTheme(theme: RenderTheme): SpaceGraphTheme {
    return {
        background: theme.background,
        node: { stroke: parseColor(theme.border) },
        edge: {
            color: parseColor(theme.edge),
            labelColor: theme.textMuted,
            labelBackground: theme.surface,
        },
        label: { color: theme.text, fontFamily: theme.fontFamily, fontSize: theme.fontSize },
        selection: parseColor(theme.selection),
        hover: parseColor(theme.focus),
        focus: parseColor(theme.focus),
    };
}

export function statusColor(status: RenderNode['status'], theme: RenderTheme): number {
    return parseColor(contractStatusColor(status, theme));
}

function shapeFor(shape: RenderNode['shape']): string {
    return shape === 'dot' ? 'circle' : 'box';
}

/**
 * RenderNode kinds honoured as native retained widget nodes (`widgetKinds`
 * capability). Only the true core `WidgetNode` family qualifies: the
 * Panel/Dropdown/Meter kinds are DOM (`HtmlNode`) subclasses in core, so
 * mapping them would reintroduce DOM nodes against the `maxDomNodes` goal.
 * Callbacks cannot cross the contract; widget state round-trips through
 * `data` in and click/change events out.
 */
export const WIDGET_TYPES: Readonly<Record<string, string>> = {
    button: 'ButtonNode',
    slider: 'SliderNode',
    toggle: 'ToggleNode',
};

export const WIDGET_KINDS: readonly string[] = Object.keys(WIDGET_TYPES);

/**
 * RenderNode kind for a native chrome frame (head strip + grip over a
 * window's plate). The core `FrameNode` draws the plate from `data` and
 * generates its own hit areas from the same layout, so hosts declare
 * title/items/pip state only — never areas.
 */
export const FRAME_KIND = 'frame';

/**
 * RenderNode kind for a native docked control plate (head + body rows +
 * foot). The core `PlateNode` draws the panel from `data` and generates
 * its hit areas from the same layout, so hosts declare rows/items only —
 * never areas.
 */
export const PLATE_KIND = 'plate';

/**
 * RenderNode kind for a native terminal screen (character-grid glyph runs
 * over exact cell rects). The core `TerminalScreenNode` draws the grid from
 * `data` (rows/cell metrics/font/colours) as one canvas texture, so hosts
 * declare runs only — never markup.
 */
export const TERMINAL_SCREEN_KIND = 'tui-screen';

/** What a mirror-item activation reports back: the node, plus its area when the item names one. */
export type A11yTarget = { id: string; areaId?: string };

/**
 * The screen-reader mirror items for a model: one per native widget node
 * (`button`/`slider`/`toggle`) and per `role: 'button'` hit area. Plain
 * shapes and cards are not mirrored — they carry no widget semantics to
 * lose. Disabled widgets and negative-`tabIndex` areas are listed but not
 * traversable (`interactive: false`); invisible nodes are skipped.
 * `targets` maps each item id back to its node/area activation.
 */
export function a11yItems(model: RenderModel): {
    items: AccessibleItem[];
    targets: ReadonlyMap<string, A11yTarget>;
} {
    const items: AccessibleItem[] = [];
    const targets = new Map<string, A11yTarget>();
    const add = (baseId: string, target: A11yTarget, item: Omit<AccessibleItem, 'id'>): void => {
        let id = baseId;
        while (targets.has(id)) id += '#';
        targets.set(id, target);
        items.push({ ...item, id });
    };
    for (const node of model.nodes) {
        if (node.visible === false) continue;
        const data = node.data ?? {};
        const enabled = node.interactive !== false && data.disabled !== true;
        if (WIDGET_TYPES[node.kind]) {
            const status =
                node.kind === 'toggle' && typeof data.checked === 'boolean'
                    ? data.checked
                        ? 'on'
                        : 'off'
                    : node.kind === 'slider' && typeof data.value === 'number'
                      ? `value ${data.value}`
                      : undefined;
            add(
                node.id,
                { id: node.id },
                {
                    label:
                        typeof data.ariaLabel === 'string' && data.ariaLabel
                            ? data.ariaLabel
                            : node.label,
                    kind: node.kind,
                    ...(status !== undefined ? { status } : {}),
                    interactive: enabled,
                },
            );
        }
        if (node.kind === FRAME_KIND) {
            // Frame buttons exist as core-generated areas, not model hitAreas:
            // derive their mirror items from the declared head items/pip.
            const items = [
                ...((data.left as readonly Record<string, unknown>[] | undefined) ?? []),
                ...((data.right as readonly Record<string, unknown>[] | undefined) ?? []),
            ];
            for (const item of items) {
                if (item.type !== 'button' || typeof item.act !== 'string') continue;
                add(
                    `${node.id}#${item.act}`,
                    { id: node.id, areaId: item.act },
                    {
                        label:
                            typeof item.ariaLabel === 'string'
                                ? item.ariaLabel
                                : typeof item.label === 'string'
                                  ? item.label
                                  : item.act,
                        kind: 'button',
                        interactive: enabled,
                    },
                );
            }
            const pip = data.pip as { tone?: string; text?: string } | undefined;
            if (pip?.tone) {
                add(
                    `${node.id}#pip`,
                    { id: node.id, areaId: 'pip' },
                    {
                        label:
                            pip.tone === 'back'
                                ? (pip.text ?? 'Scrolled back')
                                : pip.tone === 'unread'
                                  ? 'Unread output'
                                  : 'Producing output',
                        kind: 'button',
                        interactive: enabled,
                    },
                );
            }
        }
        if (node.kind === TERMINAL_SCREEN_KIND) {
            // The screen is text, not a control: list it (title known to SR)
            // but never traverse/activate it. Glyph content is not mirrored
            // row-by-row — the mirror would churn on every output frame.
            add(
                node.id,
                { id: node.id },
                {
                    label: node.label,
                    kind: TERMINAL_SCREEN_KIND,
                    interactive: false,
                },
            );
        }
        if (node.kind === PLATE_KIND) {
            // Plate buttons exist as core-generated areas, not model hitAreas:
            // derive mirror items from the declared title/head/row/foot items.
            // A `pressed` item is a toggle: its state rides the item text.
            const addButton = (areaId: string, label: string, pressed?: unknown): void => {
                const toggle = typeof pressed === 'boolean';
                add(
                    `${node.id}#${areaId}`,
                    { id: node.id, areaId },
                    {
                        label,
                        kind: toggle ? 'toggle' : 'button',
                        ...(toggle ? { status: pressed ? 'on' : 'off' } : {}),
                        interactive: enabled,
                    },
                );
            };
            if (typeof data.titleAct === 'string') {
                addButton(
                    'title',
                    typeof data.titleAriaLabel === 'string'
                        ? data.titleAriaLabel
                        : typeof data.title === 'string'
                          ? data.title
                          : node.label,
                );
            }
            const headItems =
                (data.headItems as readonly Record<string, unknown>[] | undefined) ?? [];
            for (const item of headItems) {
                if (typeof item.act !== 'string') continue;
                addButton(
                    item.act,
                    typeof item.ariaLabel === 'string'
                        ? item.ariaLabel
                        : typeof item.label === 'string'
                          ? item.label
                          : item.act,
                    item.pressed,
                );
            }
            const rowItems = [
                ...(
                    (data.rows as
                        readonly { items?: readonly Record<string, unknown>[] }[] | undefined) ?? []
                ).flatMap((row) => row.items ?? []),
                ...((data.foot as readonly Record<string, unknown>[] | undefined) ?? []),
            ];
            for (const item of rowItems) {
                if (item.type !== 'button' || typeof item.act !== 'string') continue;
                addButton(
                    item.act,
                    typeof item.ariaLabel === 'string'
                        ? item.ariaLabel
                        : typeof item.label === 'string'
                          ? item.label
                          : item.act,
                    item.pressed,
                );
            }
        }
        for (const area of node.hitAreas ?? []) {
            if (area.role !== 'button') continue;
            add(
                `${node.id}#${area.id}`,
                { id: node.id, areaId: area.id },
                {
                    label: area.ariaLabel ?? `${node.label} ${area.id}`,
                    kind: 'button',
                    interactive: enabled && (area.tabIndex ?? 0) >= 0,
                },
            );
        }
    }
    return { items, targets };
}

function directionalHtml(html: string, theme: RenderTheme): string {
    return theme.direction
        ? `<div dir="${theme.direction}" style="width:100%;height:100%">${html}</div>`
        : html;
}

function groupHtml(node: RenderNode, theme: RenderTheme): string {
    return `<div style="width:100%;height:100%;box-sizing:border-box;border:1px solid ${theme.border};border-radius: 0;background:${theme.surfaceMuted};opacity:.55;font-family:${theme.fontFamily};color:${theme.text};padding:12px"><span style="font-size:11px;font-weight:600;line-height:16px">${node.label}</span></div>`;
}

export function nodeSpec(node: RenderNode, theme: RenderTheme): NodeSpec {
    const color = statusColor(node.status, theme);
    const position: [number, number, number] = [
        node.position[0],
        node.position[1],
        node.position[2],
    ];
    // A backdrop (a swimlane band, a lane label) is drawn, not lived in: it does not answer the pointer.
    const interactive = node.interactive !== false;
    const hitAreas = node.hitAreas?.length ? { hitAreas: [...node.hitAreas] } : {};
    if (node.shape === 'group') {
        const data: NodeData = {
            ...node.data,
            ...hitAreas,
            html: directionalHtml(node.html ?? groupHtml(node, theme), theme),
            pointerEvents: interactive ? 'auto' : 'none',
            width: node.size?.[0] ?? 320,
            height: node.size?.[1] ?? 220,
            group: true,
            interactive,
            useRawHtml: true,
            showControls: false,
            className: 'spacegraph-group-node',
            style: { overflow: 'visible' },
            ...(node.affordances ? { affordances: [...node.affordances] } : {}),
            ...(node.parent ? { parent: node.parent } : {}),
        };
        return { id: node.id, type: 'HtmlNode', label: node.label, position, data };
    }
    if (node.kind === TERMINAL_SCREEN_KIND) {
        const data: NodeData = {
            ...node.data,
            width: node.size?.[0] ?? (node.data?.width as number | undefined) ?? 200,
            height: node.size?.[1] ?? (node.data?.height as number | undefined) ?? 100,
            interactive,
            ...(node.affordances ? { affordances: [...node.affordances] } : {}),
            ...(node.parent ? { parent: node.parent } : {}),
        };
        return { id: node.id, type: 'TerminalScreenNode', label: node.label, position, data };
    }
    if (node.kind === PLATE_KIND) {
        const data: NodeData = {
            ...node.data,
            width: node.size?.[0] ?? (node.data?.width as number | undefined) ?? 200,
            height: node.size?.[1] ?? (node.data?.height as number | undefined) ?? 100,
            interactive,
            ...(node.affordances ? { affordances: [...node.affordances] } : {}),
            ...(node.parent ? { parent: node.parent } : {}),
        };
        return { id: node.id, type: 'PlateNode', label: node.label, position, data };
    }
    if (node.kind === FRAME_KIND) {
        const data: NodeData = {
            ...node.data,
            width: node.size?.[0] ?? (node.data?.width as number | undefined) ?? 200,
            height: node.size?.[1] ?? (node.data?.height as number | undefined) ?? 100,
            headH: (node.data?.headH as number | undefined) ?? 24,
            interactive,
            ...(node.affordances ? { affordances: [...node.affordances] } : {}),
            ...(node.parent ? { parent: node.parent } : {}),
        };
        return { id: node.id, type: 'FrameNode', label: node.label, position, data };
    }
    const widgetType = WIDGET_TYPES[node.kind];
    if (widgetType) {
        const data: NodeData = {
            ...node.data,
            ...hitAreas,
            label: node.label,
            color,
            interactive,
            role:
                (node.data?.role as string | undefined) ??
                (node.kind === 'button'
                    ? 'button'
                    : node.kind === 'slider'
                      ? 'slider'
                      : 'checkbox'),
            ariaLabel: (node.data?.ariaLabel as string | undefined) ?? node.label,
            ...(node.affordances ? { affordances: [...node.affordances] } : {}),
            ...(node.parent ? { parent: node.parent } : {}),
            ...(node.size ? { width: node.size[0], height: node.size[1] } : {}),
        };
        return { id: node.id, type: widgetType, label: node.label, position, data };
    }
    if (node.html || node.data?.editable === true) {
        // Markup draws its own surface; an editable node without markup is the
        // same surface, with the text the reader types into it.
        const html = node.html ? directionalHtml(node.html, theme) : undefined;
        const data: NodeData = {
            ...node.data,
            ...hitAreas,
            ...(html !== undefined ? { html } : {}),
            pointerEvents: interactive ? 'auto' : 'none',
            width: node.size?.[0] ?? 220,
            height: node.size?.[1] ?? 72,
            // Host markup draws its own surface; the node's box stays neutral so status reads as an accent.
            color: parseColor(theme.surface),
            // T1.10: markup that inherits its colour (lane labels) must follow the host text token, not the
            // core's hard-coded white, which vanishes on the light canvas.
            // Lane labels use textMuted for sufficient contrast in both light and dark.
            // A host's own inline style is merged over this one, never dropped by it.
            style: {
                color: node.data?.colorToken === 'textMuted' ? theme.textMuted : theme.text,
                ...(node.data?.style as Record<string, string> | undefined),
            },
            interactive,
            ...(node.affordances ? { affordances: [...node.affordances] } : {}),
            ...(node.parent ? { parent: node.parent } : {}),
        };
        return { id: node.id, type: 'HtmlNode', label: node.label, position, data };
    }
    const data: NodeData = {
        ...node.data,
        ...hitAreas,
        shape: (node.data?.shape as string | undefined) ?? shapeFor(node.shape),
        color,
        interactive,
        ...(node.affordances ? { affordances: [...node.affordances] } : {}),
        ...(node.parent ? { parent: node.parent } : {}),
    };
    // Only override the core's default shape size when the host supplied one; forcing 1 renders a
    // sub-pixel node (and edges to it look like they dangle).
    if (node.size) data.size = node.size[0];
    return { id: node.id, type: 'ShapeNode', label: node.label, position, data };
}

export function edgeSpec(edge: RenderEdge, theme: RenderTheme): EdgeSpec {
    const style = edgeStyleFor(edge, theme);
    // Emphasis is additive: a causal ribbon (writes/delegates) widens with its score without changing
    // the confidence-derived colour or dash decision.
    const thickness = style.width * (1 + (edge.emphasis ?? 0));
    const ribbon = edge.data?.ribbon as
        | {
              weight?: number;
              minRadius?: number;
              maxRadius?: number;
              segments?: number;
              color?: string;
              fluid?: boolean;
              curve?: number;
              inset?: number;
              halo?: number;
              collar?: number;
              sheath?: number;
              path?: unknown;
          }
        | undefined;
    const data = {
        color: parseColor(
            typeof edge.data?.['color'] === 'string'
                ? edge.data['color']
                : (ribbon?.color ?? style.color),
        ),
        ...(typeof edge.data?.['arrowheadInset'] === 'number'
            ? { arrowheadInset: edge.data['arrowheadInset'] }
            : {}),
        ...(typeof edge.data?.['arrowheadSize'] === 'number'
            ? { arrowheadSize: edge.data['arrowheadSize'] }
            : {}),
        ...(typeof edge.data?.['arrowheadColor'] === 'string'
            ? { arrowheadColor: parseColor(edge.data['arrowheadColor']) }
            : {}),
        thickness,
        dashed: style.dashed,
        ...(edge.label !== undefined ? { label: edge.label } : {}),
        labelColor: theme.textMuted,
        opacity: style.opacity,
        arrowhead:
            style.arrowhead || edge.data?.arrowhead === 'target'
                ? ('target' as const)
                : (false as const),
        ...(ribbon
            ? {
                  weight: ribbon.weight ?? 0.5,
                  minRadius: ribbon.minRadius ?? 1,
                  maxRadius: ribbon.maxRadius ?? 8,
                  segments: ribbon.segments ?? 3,
                  curve: ribbon.curve ?? 0.1,
                  inset: ribbon.inset ?? 0.08,
                  halo: ribbon.halo ?? 0.45,
                  ...(ribbon.collar === undefined ? {} : { collar: ribbon.collar }),
                  ...(ribbon.sheath === undefined ? {} : { sheath: ribbon.sheath }),
                  ...(ribbon.path === undefined ? {} : { path: ribbon.path }),
              }
            : {}),
    };
    return {
        id: edge.id,
        source: edge.source,
        target: edge.target,
        type: ribbon?.fluid
            ? 'FluxEdge'
            : ribbon
              ? 'TaperedEdge'
              : edge.label
                ? 'LabeledEdge'
                : 'CurvedEdge',
        data,
    };
}

export function parseColor(value: string | undefined): number {
    return contractParseColor(value) ?? FALLBACK_COLOR;
}
