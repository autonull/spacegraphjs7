import { emptyResult, result } from '../helpers';
import type {
    DiagramCluster,
    DiagramEdge,
    DiagramNode,
    DiagramParseResult,
    EdgeStyle,
} from '../types';

/** Raw JSON shapes the parser accepts; alternate key spellings resolve to the canonical field. */
interface RawNode {
    id?: string;
    label?: string;
    text?: string;
    name?: string;
    shape?: string;
    type?: string;
    cluster?: string;
    group?: string;
    parent?: string;
    color?: string;
    fill?: string;
    width?: number;
    height?: number;
}

interface RawEdge {
    id?: string;
    source?: string;
    from?: string;
    src?: string;
    target?: string;
    to?: string;
    dst?: string;
    label?: string;
    text?: string;
    style?: EdgeStyle;
    dashed?: boolean;
    dotted?: boolean;
    color?: string;
    stroke?: string;
    arrow?: boolean;
}

interface RawCluster {
    id?: string;
    name?: string;
    label?: string;
    color?: string;
    style?: string;
}

interface RawDiagram {
    nodes?: RawNode[];
    vertices?: RawNode[];
    edges?: RawEdge[];
    links?: RawEdge[];
    connections?: RawEdge[];
    clusters?: RawCluster[];
    groups?: RawCluster[];
    suggestedLayout?: string;
    directed?: boolean;
    metadata?: Record<string, unknown>;
}

export class JSONDiagramParser {
    parse(jsonCode: string): DiagramParseResult {
        try {
            const data = JSON.parse(jsonCode) as RawDiagram;

            const nodes: DiagramNode[] = (data.nodes || data.vertices || []).map((n, i) => {
                const cluster = n.cluster || n.group || n.parent;
                const color = n.color || n.fill;
                return {
                    id: n.id || `node-${i}`,
                    label: n.label || n.text || n.name || n.id || `Node ${i}`,
                    shape: n.shape || n.type || 'rect',
                    ...(cluster !== undefined ? { cluster } : {}),
                    ...(color !== undefined ? { color } : {}),
                    ...(n.width !== undefined ? { width: n.width } : {}),
                    ...(n.height !== undefined ? { height: n.height } : {}),
                };
            });

            const edges: DiagramEdge[] = (data.edges || data.links || data.connections || []).map(
                (e, i) => {
                    const label = e.label || e.text;
                    const color = e.color || e.stroke;
                    return {
                        id: e.id || `edge-${i}`,
                        source: e.source || e.from || e.src || '',
                        target: e.target || e.to || e.dst || '',
                        ...(label !== undefined ? { label } : {}),
                        style: e.style || (e.dashed ? 'dashed' : e.dotted ? 'dotted' : 'solid'),
                        ...(color !== undefined ? { color } : {}),
                        arrowhead: e.arrow !== false ? 'normal' : 'none',
                    } as DiagramEdge;
                },
            );

            const clusters: DiagramCluster[] = (data.clusters || data.groups || []).map((c) => ({
                id: c.id || c.name || '',
                label: c.label || c.name || c.id || '',
                ...(c.color !== undefined ? { color: c.color } : {}),
                ...(c.style !== undefined ? { style: c.style } : {}),
            }));

            return result(
                'json',
                nodes,
                edges,
                clusters,
                data.suggestedLayout || (data.directed !== false ? 'hierarchical' : 'force'),
                data.metadata,
            );
        } catch {
            return emptyResult('json');
        }
    }
}
