// Event types - all event payloads and event maps

import type { Node } from '../nodes/Node';
import type { Edge } from '../edges/Edge';
import type { KeyEventData, PointerEventData } from '../input/InputManager';
import type { ErgonomicsConfig } from '../plugins/ErgonomicsPlugin';
import type { VisionReport } from '../vision/types';
import type { CameraViewport, Projection, DepthMode } from './core';
import type { GraphSpec } from './spec';

export type GraphEvent =
    'node:added' | 'node:removed' | 'node:updated' | 'edge:added' | 'edge:removed' | 'edge:updated';
export type NodeEvent = 'node:updated' | 'node:destroying';
export type EdgeEvent = 'edge:updated' | 'edge:destroying';

/**
 * The payload of a `selection:changed` event. The ids are the selection; the node and edge sets
 * split it, so a consumer can count either without walking the ids.
 */
export interface SelectionChangedPayload {
    /** Every selected id, nodes and edges together. */
    ids: string[];
    /** The ids of the selected nodes. */
    nodes: Set<string>;
    /** The ids of the selected edges. */
    edges: Set<string>;
    timestamp: number;
}

export interface SpaceGraphEvents {
    'node:added': { node: Node; timestamp: number };
    'node:removed': { id: string; timestamp: number };
    'node:updated': { node: Node; changes: Partial<import('./spec').NodeSpec>; timestamp: number };
    'edge:added': { edge: Edge; timestamp: number };
    'edge:removed': { id: string; timestamp: number };
    'edge:updated': { edge: Edge; changes: Partial<import('./spec').EdgeSpec>; timestamp: number };
    'graph:cleared': { timestamp: number };
    'selection:changed': SelectionChangedPayload;
    'focus:changed': { node: Node; focused: boolean };
    'node:selection-changed': { id: string; selected: boolean };
    'node:click':
        | { id: string; areaId?: string; pointerId?: number; originalEvent?: MouseEvent }
        | { node: Node; areaId?: string; pointerId?: number };
    'edge:click': { id: string; originalEvent?: MouseEvent };
    'background:click': { originalEvent?: MouseEvent };
    'node:dblclick': { node: Node; areaId?: string };
    'camera:change': CameraViewport;
    'zoom:change': { zoom: number; previous: number };
    'zoomband:change': {
        band: string;
        normalized: number;
        zoom: number;
        label?: string;
        timestamp: number;
    };
    'fractal:level-change': { from: number; to: number; label?: string; timestamp: number };
    'projection:change': { projection: Projection };
    'depth:change': { depth: DepthMode; previous: DepthMode };
    // Additional events used by plugins and core
    ready: { timestamp: number };
    'input:camera:wheel': { originalEvent: WheelEvent; timestamp: number } & {
        x: number;
        y: number;
        deltaX: number;
        deltaY: number;
        deltaZ: number;
        deltaMode: number;
    };
    'camera:move': {
        position: [number, number, number];
        target: [number, number, number];
        timestamp: number;
    };
    'interaction:selection': { nodes: string[]; edges: string[]; timestamp: number };
    'interaction:edgecreate': { source: string; target: string; timestamp: number };
    'graph:click': { originalEvent?: MouseEvent; timestamp: number };
    'edge:dblclick': { edge: Edge; originalEvent?: MouseEvent; timestamp: number };
    'node:contextmenu': { node: Node; event: MouseEvent; timestamp: number };
    'edge:contextmenu': { edge: Edge; event: MouseEvent; timestamp: number };
    'graph:contextmenu': { event: MouseEvent; timestamp: number };
    'node:pointerenter': {
        node: Node;
        event: MouseEvent;
        pointerId: number;
        areaId?: string;
        timestamp: number;
    };
    'node:pointerleave': {
        node: Node;
        event: MouseEvent;
        pointerId: number;
        areaId?: string;
        timestamp: number;
    };
    'node:pointerdown': {
        node: Node;
        event: MouseEvent;
        pointerId: number;
        areaId?: string;
        timestamp: number;
    };
    'node:pointerup': {
        node: Node;
        event: MouseEvent;
        pointerId: number;
        areaId?: string;
        timestamp: number;
    };
    'edge:pointerenter': { edge: Edge; event: MouseEvent; pointerId: number; timestamp: number };
    'edge:pointerleave': { edge: Edge; event: MouseEvent; pointerId: number; timestamp: number };
    'camera:fly:progress': number;
    'camera:fly:end': Record<string, never>;
    'connection:start': { node: Node };
    'connection:drag': {
        source: Node;
        target: Node | null;
        position: { x: number; y: number; z: number };
    };
    'connection:complete': { source: Node; target: Node };
    'connection:cancelled': Record<string, never>;
    'ergonomics:calibrated': {
        winner: Partial<ErgonomicsConfig>;
        scores: {
            A: { efficiency: number; jitter: number };
            B: { efficiency: number; jitter: number };
        };
    };
    'fractal:transition-progress': number;
    'history:undo': { state?: GraphSpec };
    'history:redo': { state?: GraphSpec };
    'input:interaction:pointerdown': PointerEventData & { originalEvent?: PointerEvent };
    'input:interaction:pointermove': PointerEventData & { originalEvent?: PointerEvent };
    'input:interaction:pointerup': PointerEventData & { originalEvent?: PointerEvent };
    'input:interaction:dblclick': PointerEventData & { originalEvent?: MouseEvent };
    'input:interaction:contextmenu': PointerEventData & { originalEvent?: MouseEvent };
    'input:interaction:keydown': KeyEventData & { originalEvent?: KeyboardEvent };
    'input:interaction:keyup': KeyEventData & { originalEvent?: KeyboardEvent };
    'interaction:dragstart': NodeDragPayload;
    'interaction:drag': NodeDragPayload;
    'interaction:dragend': NodeDragPayload;
    'layout:applied': { layout: string; duration: number; timestamp: number };
    'node:delete': { node: Node };
    'node:loaded': { id: string };
    'node:metaaction': { node: Node; action: string };
    'node:pressed': { node: Node };
    'node:released': { node: Node | null };
    'node:resizestart': { node: Node };
    'node:resized': { node: Node; size: { width: number; height: number } };
    'node:resizeend': { node: Node; finalSize: { width: number; height: number } };
    'node:dataChanged': { node: Node; property: string; value: unknown };
    'resize:start': { node: Node };
    'resize:update': { node: Node | null; width: number; height: number };
    'resize:end': { node: Node };
    'slider:change': { node: Node; value: number };
    'ui:request:confirm': { message: string; onConfirm: () => void };
    'vision:analysis-complete': VisionReport;
}

/** The payload of a node drag event: the node being dragged, its position, and every moved node. */
export interface NodeDragPayload {
    node: Node;
    position: [number, number, number];
    nodes: { id: string; position: [number, number, number] }[];
}
