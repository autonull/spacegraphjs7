// Lean embedding entry. The default `spacegraphjs` entry re-exports the full node/plugin surface, including
// vision, Monaco, Chart, Math, and media nodes. Embedders that only need the graph canvas should import this.
export { SpaceGraph } from './SpaceGraph';
export { Graph } from './core/Graph';
export { EventEmitter } from './core/EventEmitter';
export { ShapeNode } from './nodes/ShapeNode';
export { HtmlNode } from './nodes/HtmlNode';
export { DOMNode } from './nodes/DOMNode';
export { NoteNode } from './nodes/NoteNode';
export { PanelNode } from './nodes/PanelNode';
export { TextMeshNode } from './nodes/TextMeshNode';
export { GroupNode } from './nodes/GroupNode';
export { CurvedEdge } from './edges/CurvedEdge';
export { LabeledEdge } from './edges/LabeledEdge';
export { TaperedEdge } from './edges/TaperedEdge';
export { GridLayout } from './plugins/layouts/GridLayout';
export { HierarchicalLayout } from './plugins/layouts/HierarchicalLayout';
export { TimelineLayout } from './plugins/layouts/TimelineLayout';
export { LODPlugin } from './plugins/LODPlugin';
export { ZoomBandsPlugin } from './plugins/ZoomBandsPlugin';
export { ZoomUIPlugin } from './plugins/ZoomUIPlugin';
export { DEPTH_MODES, depthFade, depthTreatment } from './depth/DepthCues';
export type { DepthTreatment } from './depth/DepthCues';
export * from './types';
