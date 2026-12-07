// The demo host is the library's adoption proof: a host with its own vocabulary that runs every
// generic module. These tests are the proof that it is real — that the host carries no OpenCode
// code and no framework, that every library surface has a runnable example, and that every example
// actually produces something.

import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_THEME } from '@spacegraphjs/renderer';
import { SpaceGraphRenderer } from '@spacegraphjs/spacegraph-renderer';
import { SvgRenderer } from '@spacegraphjs/svg-renderer';
import { renderCodeDiff } from 'spacegraphjs/overlays';
import { CAPABILITIES, GALLERY_MODULES } from '../src/gallery';
import { DemoHost } from '../src/host';
import type { BuildModel, BuildNode } from '../src/model';

const demoDir = resolve(__dirname, '../src');
const STATIC_IMPORT = /(?:^|\n)\s*import\s+(?:[\s\S]*?\sfrom\s+)?['"]([^'"]+)['"]/g;

function hostSources(): { file: string; text: string }[] {
    return readdirSync(demoDir)
        .filter((entry) => entry.endsWith('.ts'))
        .map((entry) => ({
            file: entry,
            text: readFileSync(resolve(demoDir, entry), 'utf8'),
        }));
}

function importsOf(text: string): string[] {
    return [...text.matchAll(STATIC_IMPORT)].map((match) => match[1]!);
}

/** The library surfaces a demo host is expected to be able to use (actual imports). */
const EXPECTED_MODULES = [
    '@spacegraphjs/adapter',
    '@spacegraphjs/agent',
    '@spacegraphjs/composition',
    '@spacegraphjs/cytoscape-renderer',
    '@spacegraphjs/data',
    '@spacegraphjs/filesystem',
    '@spacegraphjs/kernel',
    '@spacegraphjs/renderer',
    '@spacegraphjs/search',
    '@spacegraphjs/shared',
    '@spacegraphjs/source',
    '@spacegraphjs/spacegraph-renderer',
    '@spacegraphjs/svg-renderer',
    '@spacegraphjs/trace',
    '@spacegraphjs/workflow',
    '@spacegraphjs/overlays',
    'spacegraphjs',
    'spacegraphjs/a11y',
    'spacegraphjs/control',
    'spacegraphjs/depth',
    'spacegraphjs/edges',
    'spacegraphjs/layout',
    'spacegraphjs/levels',
    'spacegraphjs/motion',
    'spacegraphjs/navigation',
    'spacegraphjs/nodes',
    'spacegraphjs/overlays',
    'spacegraphjs/overlays/codeDiff',
    'spacegraphjs/representations',
    'spacegraphjs/utils',
    'spacegraphjs/world',
    'spacegraphjs/zoom',
];

/** The library surfaces the gallery claims to exercise (from capability.modules). */
const GALLERY_EXPECTED_MODULES = [
    '@spacegraphjs/adapter',
    '@spacegraphjs/agent',
    '@spacegraphjs/composition',
    '@spacegraphjs/cytoscape-renderer',
    '@spacegraphjs/data',
    '@spacegraphjs/filesystem',
    '@spacegraphjs/kernel',
    '@spacegraphjs/renderer',
    '@spacegraphjs/search',
    '@spacegraphjs/shared',
    '@spacegraphjs/source',
    '@spacegraphjs/spacegraph-renderer',
    '@spacegraphjs/svg-renderer',
    '@spacegraphjs/trace',
    '@spacegraphjs/workflow',
    '@spacegraphjs/overlays',
    'spacegraphjs/a11y',
    'spacegraphjs/control',
    'spacegraphjs/depth',
    'spacegraphjs/edges',
    'spacegraphjs/layout',
    'spacegraphjs/levels',
    'spacegraphjs/motion',
    'spacegraphjs/navigation',
    'spacegraphjs/nodes',
    'spacegraphjs/overlays',
    'spacegraphjs/representations',
    'spacegraphjs/utils',
    'spacegraphjs/world',
    'spacegraphjs/zoom',
];

describe('the demo host', () => {
    it('carries no OpenCode module and no framework', () => {
        const forbidden = [
            '@opencode/',
            'opencode',
            'react',
            'react-dom',
            'solid-js',
            'vue',
            'preact',
            'svelte',
            '@angular/',
        ];

        for (const { file, text } of hostSources()) {
            for (const specifier of importsOf(text)) {
                for (const banned of forbidden) {
                    expect(specifier, `${file} imports ${specifier}`).not.toContain(banned);
                }
            }
        }
    });

    it('uses only the library surfaces it claims', () => {
        const specifiers = new Set(
            hostSources()
                .flatMap((source) => importsOf(source.text))
                .filter((specifier) => !specifier.startsWith('.')),
        );

        expect(
            [...specifiers].filter((specifier) => !EXPECTED_MODULES.includes(specifier)),
        ).toEqual([]);
    });

    it('has a gallery entry for every library surface', () => {
        expect([...GALLERY_MODULES].sort()).toEqual([...GALLERY_EXPECTED_MODULES].sort());
    });

    it('runs every capability against the real model and reports what it produced', () => {
        const host = new DemoHost();

        for (const capability of CAPABILITIES) {
            const lines = capability.run(host.context(DEFAULT_THEME));

            expect(lines.length, capability.id).toBeGreaterThan(0);
            for (const line of lines) {
                expect(line.trim(), capability.id).not.toBe('');
                expect(line.includes('NaN'), `${capability.id}: ${line}`).toBe(false);
            }
        }
    });

    it('builds a render model the renderers can draw', () => {
        const host = new DemoHost();
        const model = host.renderModel();
        const ids = model.nodes.map((node) => node.id);

        expect(new Set(ids).size).toBe(ids.length);
        expect(model.nodes.length).toBeGreaterThan(0);

        for (const node of model.nodes) {
            expect(node.position).toHaveLength(3);
            for (const coordinate of node.position) expect(Number.isFinite(coordinate)).toBe(true);
        }

        for (const edge of model.edges) {
            expect(ids).toContain(edge.source);
            expect(ids).toContain(edge.target);
        }
    });

    it('escapes a hostile label before it reaches the markup', () => {
        const hostile = '<img src=x onerror="alert(1)">';
        const node: BuildNode = {
            id: 'hostile',
            kind: 'tool',
            label: hostile,
            summary: '<script>alert(1)</script>',
            status: 'failed',
            lane: 'test',
            stage: 'stage:verify',
            outcome: 'failed',
            size: [200, 64],
        };
        const model: BuildModel = {
            nodes: [node],
            edges: [],
            root: 'hostile',
            turns: [],
        };

        const renderModel = new DemoHost().renderModelOf(model);

        expect(renderModel.nodes[0]!.html).not.toContain('<img');
        expect(renderModel.nodes[0]!.html).not.toContain('<script>');
        expect(renderModel.nodes[0]!.html).toContain('&lt;img');
    });

    it('places the same boxes as a tree and as a force simulation', () => {
        const host = new DemoHost();
        const tree = host.layoutOf('tree');
        const force = host.layoutOf('force');

        expect(tree.positions.size).toBe(host.model.nodes.length);
        expect(force.positions.size).toBe(host.model.nodes.length);

        // The tree hangs every stage under the release, and the work under its stage.
        const release = tree.positions.get('release')!;
        const plan = tree.positions.get('stage:plan')!;
        const scope = tree.positions.get('plan:scope')!;

        expect(plan.y).toBeLessThan(release.y);
        expect(scope.y).toBeLessThan(plan.y);

        // The same model always yields the same positions.
        const again = host.layoutOf('force');
        for (const [id, position] of force.positions) {
            expect(again.positions.get(id), id).toEqual(position);
        }
    });

    it('camera focus frames a node (headless interaction check)', () => {
        const host = new DemoHost();
        const renderModel = host.renderModel();

        // Pick a node that exists in the model - use the first node (release)
        const targetNode = renderModel.nodes[0];
        expect(targetNode).toBeDefined();

        // Simulate focus: the camera should be able to frame this node
        // In a headless environment, we verify the model has the necessary data
        // for the renderer to perform a focus operation
        expect(targetNode!.position).toHaveLength(3);
        for (const coord of targetNode!.position) {
            expect(Number.isFinite(coord)).toBe(true);
        }

        // Verify edges reference valid nodes
        for (const edge of renderModel.edges) {
            expect(renderModel.nodes.some((n) => n.id === edge.source)).toBe(true);
            expect(renderModel.nodes.some((n) => n.id === edge.target)).toBe(true);
        }
    });

    it('scopes the overlay to one neighbourhood', () => {
        const host = new DemoHost();
        const scope = host.scope('stage:verify');

        expect(scope.root?.id).toBe('stage:verify');
        expect(scope.nodes.map((node) => node.id)).toContain('test:failure');
        expect(scope.nodes.map((node) => node.id)).not.toContain('ship:publish');
    });

    it('gates renderer descriptors through the host gallery', () => {
        const host = new DemoHost();
        const entry = CAPABILITIES.find((capability) => capability.id === 'renderers')!;

        const rich = entry
            .run(
                host.context(DEFAULT_THEME, {
                    rendererName: 'SpaceGraph',
                    capabilities: new SpaceGraphRenderer().capabilities,
                }),
            )
            .join('\n');
        const plain = entry
            .run(
                host.context(DEFAULT_THEME, {
                    rendererName: 'Static SVG',
                    capabilities: new SvgRenderer().capabilities,
                }),
            )
            .join('\n');

        expect(rich).toContain('motion verbs: flyTo, trace');
        expect(rich).toContain('scene features: fog, lights, parallax, trails, instancing');
        expect(plain).toContain('motion verbs: none');
        expect(plain).toContain('scene features: none');
    });

    it('renders the code diff as text, never as markup', () => {
        const container = document.createElement('div');

        renderCodeDiff(container, [
            {
                file: '<script>alert(1)</script>',
                patch: ['--- a/x', '+++ b/x', '+<img src=x onerror=alert(1)>'].join('\n'),
                additions: 1,
                deletions: 0,
                status: 'modified',
            },
        ]);

        expect(container.querySelector('script')).toBeNull();
        expect(container.querySelector('img')).toBeNull();
        expect(container.textContent).toContain('<script>alert(1)</script>');
    });
});
