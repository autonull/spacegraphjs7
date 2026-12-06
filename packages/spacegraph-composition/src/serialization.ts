/** GraphML/GEXF/Cytoscape interchange — core already exports JSON and SVG. */

export interface GraphData {
    nodes: Array<Record<string, unknown> & { id: string }>;
    edges: Array<Record<string, unknown> & { id: string; source: string; target: string }>;
    metadata?: Record<string, unknown>;
}

export type InterchangeFormat = 'graphml' | 'gexf' | 'cytoscape';

const escapeXml = (value: string): string =>
    value.replace(
        /[<>&"']/g,
        (char) =>
            ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[char] ??
            char,
    );

export function serializeInterchange(graph: GraphData, format: InterchangeFormat): string {
    if (format === 'cytoscape') {
        return JSON.stringify([
            ...graph.nodes.map((node) => ({
                group: 'nodes',
                data: { ...node, id: String(node.id) },
            })),
            ...graph.edges.map((edge) => ({
                group: 'edges',
                data: {
                    ...edge,
                    id: String(edge.id),
                    source: String(edge.source),
                    target: String(edge.target),
                },
            })),
        ]);
    }

    if (format === 'graphml') {
        const nodes = graph.nodes
            .map(
                (node) =>
                    `  <node id="${escapeXml(String(node.id))}"><data key="label">${escapeXml(String(node.label ?? node.id))}</data></node>`,
            )
            .join('\n');
        const edges = graph.edges
            .map(
                (edge) =>
                    `  <edge id="${escapeXml(String(edge.id))}" source="${escapeXml(String(edge.source))}" target="${escapeXml(String(edge.target))}"/>`,
            )
            .join('\n');
        return `<?xml version="1.0" encoding="UTF-8"?>\n<graphml xmlns="http://graphml.graphdrawing.org/xmlns">\n  <graph edgedefault="directed">\n${nodes}\n${edges}\n  </graph>\n</graphml>`;
    }

    const nodes = graph.nodes
        .map(
            (node) =>
                `    <node id="${escapeXml(String(node.id))}" label="${escapeXml(String(node.label ?? node.id))}"/>`,
        )
        .join('\n');
    const edges = graph.edges
        .map(
            (edge) =>
                `    <edge id="${escapeXml(String(edge.id))}" source="${escapeXml(String(edge.source))}" target="${escapeXml(String(edge.target))}"/>`,
        )
        .join('\n');
    return `<?xml version="1.0" encoding="UTF-8"?>\n<gexf xmlns="http://www.gexf.net/1.2draft" version="1.2">\n  <graph mode="static" defaultedgetype="directed">\n    <nodes>\n${nodes}\n    </nodes>\n    <edges>\n${edges}\n    </edges>\n  </graph>\n</gexf>`;
}

export function deserializeInterchange(text: string, format: InterchangeFormat): GraphData {
    if (format === 'cytoscape') {
        const elements = JSON.parse(text) as Array<{
            group: string;
            data: GraphData['nodes'][number] & { source?: string; target?: string };
        }>;
        return {
            nodes: elements.filter((el) => el.group === 'nodes').map((el) => el.data),
            edges: elements
                .filter((el) => el.group === 'edges')
                .map((el) => ({
                    ...el.data,
                    source: String(el.data.source),
                    target: String(el.data.target),
                })),
        };
    }

    const nodes: GraphData['nodes'] = [];
    const edges: GraphData['edges'] = [];
    for (const match of text.matchAll(/<node\s+id="([^"]+)"(?:\s+label="([^"]*)")?/g)) {
        nodes.push({ id: match[1], label: match[2] ?? match[1] });
    }
    for (const match of text.matchAll(
        /<edge\s+id="([^"]+)"\s+source="([^"]+)"\s+target="([^"]+)"/g,
    )) {
        edges.push({ id: match[1], source: match[2], target: match[3] });
    }
    return { nodes, edges };
}
