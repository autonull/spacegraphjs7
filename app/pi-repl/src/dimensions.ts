/**
 * Presentation dimensions: the single source of truth for every
 * value-picker in the hybrid UI. Each descriptor generates — from one
 * declaration — the select's options, its per-value feature toggles
 * (`<prefix>-<value>`), its change wiring, persistence, and its façade
 * setter. Adding a value or a whole dimension is now a one-line change
 * here instead of five coordinated edits across HTML, registry, wiring,
 * gating, and the debug façade.
 */
export type DimensionDef = {
    readonly id: string;
    /** Element id of the `<select>` in the DOM. */
    readonly selectId: string;
    readonly label: string;
    readonly ariaLabel: string;
    readonly featurePrefix: string;
    readonly fallback: string;
    readonly values: readonly string[];
    readonly valueLabels: Readonly<Record<string, string>>;
    readonly storageKey: string;
    /** Façade setter name exposed on `__piHybrid`. */
    readonly setter: string;
    /** Refit the camera after changing (layout-affecting dimensions). */
    readonly fitOnSet?: boolean;
};

const dim = (def: DimensionDef): DimensionDef => def;

export const DIMENSIONS: readonly DimensionDef[] = [
    dim({
        id: 'layout',
        selectId: 'layout-mode',
        label: 'Layout',
        ariaLabel: 'Transcript layout',
        featurePrefix: 'layout',
        fallback: 'spine',
        values: [
            'spine',
            'segments',
            'grid',
            'cascade',
            'wave',
            'organic',
            'focus',
            'lanes',
            'radial',
            'composite',
        ],
        valueLabels: {
            spine: 'Spine',
            segments: 'Segments',
            grid: 'Grid',
            cascade: 'Cascade',
            wave: 'Wave',
            organic: 'Organic',
            focus: 'Focus',
            lanes: 'Lanes',
            radial: 'Radial',
            composite: 'Composite',
        },
        storageKey: 'pi-repl:hybrid-layout',
        setter: 'setLayout',
    }),
    dim({
        id: 'expand',
        selectId: 'expand-style',
        label: 'Expand',
        ariaLabel: 'Expansion presentation',
        featurePrefix: 'expand',
        fallback: 'inline',
        values: ['below', 'inline', 'column', 'sheet', 'satellites'],
        valueLabels: {
            below: 'Below line',
            inline: 'Inline',
            column: 'Side column',
            sheet: 'Bottom sheet',
            satellites: 'Satellites',
        },
        storageKey: 'pi-repl:hybrid-expand-style',
        setter: 'setStyle',
        fitOnSet: true,
    }),
    dim({
        id: 'density',
        selectId: 'density-mode',
        label: 'Density',
        ariaLabel: 'Line density',
        featurePrefix: 'density',
        fallback: 'comfortable',
        values: ['auto', 'compact', 'comfortable', 'roomy'],
        valueLabels: {
            auto: 'Auto',
            compact: 'Compact',
            comfortable: 'Comfortable',
            roomy: 'Roomy',
        },
        storageKey: 'pi-repl:hybrid-density',
        setter: 'setDensity',
        fitOnSet: true,
    }),
    dim({
        id: 'nodes',
        selectId: 'node-style',
        label: 'Nodes',
        ariaLabel: 'Line node style',
        featurePrefix: 'nodes',
        fallback: 'rows',
        values: ['rows', 'cards', 'minimal'],
        valueLabels: { rows: 'Rows', cards: 'Cards', minimal: 'Minimal' },
        storageKey: 'pi-repl:hybrid-node-style',
        setter: 'setNodeStyle',
    }),
    dim({
        id: 'depth',
        selectId: 'depth-mode',
        label: 'Depth',
        ariaLabel: 'Subgraph depth',
        featurePrefix: 'depth',
        fallback: 'neighbours',
        values: ['facts', 'neighbours', 'deep'],
        valueLabels: { facts: 'Facts', neighbours: 'Neighbours', deep: 'Deep' },
        storageKey: 'pi-repl:hybrid-depth',
        setter: 'setDepth',
        fitOnSet: true,
    }),
    dim({
        id: 'salience',
        selectId: 'salience-mode',
        label: 'Salience',
        ariaLabel: 'Size salience',
        featurePrefix: 'salience',
        fallback: 'uniform',
        values: ['uniform', 'role', 'wrapped'],
        valueLabels: { uniform: 'Uniform', role: 'By role', wrapped: 'Wrapped' },
        storageKey: 'pi-repl:hybrid-salience',
        setter: 'setSalience',
        fitOnSet: true,
    }),
    dim({
        id: 'edges',
        selectId: 'edges-mode',
        label: 'Edges',
        ariaLabel: 'Edge visibility',
        featurePrefix: 'edges',
        fallback: 'relations',
        values: ['relations', 'all', 'none'],
        valueLabels: { relations: 'Relations', all: 'All', none: 'None' },
        storageKey: 'pi-repl:hybrid-edges',
        setter: 'setEdges',
    }),
    dim({
        id: 'theme',
        selectId: 'theme-mode',
        label: 'Theme',
        ariaLabel: 'Color theme',
        featurePrefix: 'theme',
        fallback: 'midnight',
        values: ['midnight', 'paper', 'mono', 'aurora', 'ember', 'lagoon'],
        valueLabels: {
            midnight: 'Midnight',
            paper: 'Paper',
            mono: 'Mono',
            aurora: 'Aurora',
            ember: 'Ember',
            lagoon: 'Lagoon',
        },
        storageKey: 'pi-repl:hybrid-theme',
        setter: 'setTheme',
    }),
    dim({
        id: 'paint',
        selectId: 'paint-mode',
        label: 'Paint',
        ariaLabel: 'Line paint',
        featurePrefix: 'paint',
        fallback: 'flat',
        values: ['flat', 'vivid', 'wash'],
        valueLabels: { flat: 'Flat', vivid: 'Vivid', wash: 'Wash' },
        storageKey: 'pi-repl:hybrid-paint',
        setter: 'setPaint',
    }),
    dim({
        id: 'fade',
        selectId: 'fade-mode',
        label: 'Fade',
        ariaLabel: 'Age fading',
        featurePrefix: 'fade',
        fallback: 'uniform',
        values: ['uniform', 'age'],
        valueLabels: { uniform: 'Uniform', age: 'By age' },
        storageKey: 'pi-repl:hybrid-fade',
        setter: 'setFade',
    }),
];

export const dimensionById = (id: string): DimensionDef | undefined =>
    DIMENSIONS.find((dimension) => dimension.id === id);
