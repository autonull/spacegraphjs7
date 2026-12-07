import type { GraphSpec } from 'spacegraphjs';
import { SpaceGraph } from 'spacegraphjs';

export { SpaceGraph };

/** Deterministic LCG shared by the demo scenes; one implementation so every scene keeps its layout. */
export function seededRandom(seed: number): () => number {
    let x = seed;
    return () => {
        x = (x * 1664525 + 1013904223) >>> 0;
        return x / 0x100000000;
    };
}

declare global {
    interface Window {
        /** The demo host's live graph, published for tuning scripts and debugging; set by createDemo. */
        _sg: SpaceGraph;
        /** Set once the demo host has mounted and run its first capability. */
        __ready?: boolean;
        /** The demo host's test/debug surface, published for browser checks. */
        __demo?: {
            capabilities(): string[];
            evidence(): string[];
            [key: string]: unknown;
        };
    }
}

export async function createDemo(
    spec: GraphSpec,
    options?: Record<string, unknown>,
): Promise<SpaceGraph> {
    let container = document.getElementById('app');
    if (!container) {
        container = document.getElementById('container');
    }
    if (!container) {
        console.error("Could not find container 'app' or 'container'");
    }
    const sg = await SpaceGraph.create(container!, spec, options);
    window._sg = sg;
    return sg;
}

const demoNode = (
    id: string,
    type: string,
    position: [number, number, number] = [0, 0, 0],
    data: Record<string, unknown> = {},
) => ({ id, type, position, data });

export async function createDemoWithNodes(
    nodes: any[],
    edges: any[] = [],
    options?: Record<string, unknown>,
): Promise<SpaceGraph> {
    return createDemo(
        {
            nodes: nodes.map((node) =>
                demoNode(
                    node.id,
                    node.type ?? 'ShapeNode',
                    node.position ?? [0, 0, 0],
                    node.data ?? {},
                ),
            ),
            edges: edges.map((edge) => ({
                ...edge,
                type: edge.type ?? 'CurvedEdge',
            })),
        },
        options,
    );
}

const HINT_STYLE = `
.demo-hint {
  position: absolute;
  bottom: 20px;
  left: 50%;
  transform: translateX(-50%);
  background: rgba(0,0,0,0.7);
  color: #fff;
  padding: 12px 20px;
  border-radius: 8px;
  font-family: system-ui, sans-serif;
  font-size: 13px;
  z-index: 100;
}
.demo-hint kbd {
  background: #333;
  padding: 2px 6px;
  border-radius: 4px;
  margin: 0 2px;
}`;

export function createDemoHint(sg: SpaceGraph, keyboardHtml: string): void {
    const style = document.createElement('style');
    style.textContent = HINT_STYLE;
    document.head.appendChild(style);
    const hint = document.createElement('div');
    hint.className = 'demo-hint';
    hint.innerHTML = keyboardHtml;
    sg.container.appendChild(hint);
}

export function addOverlayPanel(
    sg: SpaceGraph,
    position: 'top-right' | 'bottom-left' = 'bottom-left',
    cssProps: Record<string, string> = {},
    innerHTML = '',
): void {
    const panel = document.createElement('div');
    Object.assign(panel.style, {
        position: 'absolute',
        background: 'rgba(0,0,0,0.7)',
        color: '#ffffff',
        padding: '15px',
        borderRadius: '8px',
        fontSize: '13px',
        fontFamily: 'sans-serif',
        zIndex: '1000',
        backdropFilter: 'blur(10px)',
        border: '1px solid rgba(255,255,255,0.1)',
        maxWidth: '300px',
        ...(position === 'top-right'
            ? { top: '20px', right: '20px' }
            : { bottom: '20px', left: '20px' }),
        ...cssProps,
    });
    if (innerHTML) panel.innerHTML = innerHTML;
    sg.container.appendChild(panel);
}

export function shapeNode(
    id: string,
    position: [number, number, number] = [0, 0, 0],
    data: Record<string, unknown> = {},
) {
    return demoNode(id, 'ShapeNode', position, data);
}

export function htmlNode(
    id: string,
    position: [number, number, number] = [0, 0, 0],
    data: Record<string, unknown> = {},
) {
    return demoNode(id, 'HtmlNode', position, { width: 200, height: 100, ...data });
}

export function edge(
    source: string,
    target: string,
    type = 'CurvedEdge',
): { id: string; source: string; target: string; type: string } {
    return { id: `e_${source}_${target}`, source, target, type };
}
