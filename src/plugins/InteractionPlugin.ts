import { Vector2, Vector3 } from 'three';
import { FingeringPriority } from '../core/constants';
import type { Edge } from '../edges/Edge';
import { PinchZoomFingering, ResizeFingering, WidgetFingering } from '../input/fingerings';
import type { KeyEventData, PointerEventData } from '../input/InputManager';
import type { PickResult } from '../input/interfaces/Tangible';
import { Node } from '../nodes/Node';
import type { InteractionInputConfig } from '../types';
import { calculateFitView, focusNodeCamera, focusRadiusOf } from '../utils/CameraUtils';
import { isEditableTarget } from '../utils/DOMUtils';
import { clientToNdc } from '../utils/projection';
import { BaseSystemPlugin, hasMethod } from './BaseSystemPlugin';
import { ConnectionHandler } from './interaction/ConnectionHandler';
import { CursorManager, type CursorMode } from './interaction/CursorManager';
import { DragHandler } from './interaction/DragHandler';
import { FocusManager } from './interaction/FocusManager';
import { HoverManager, type HoverPointer } from './interaction/HoverManager';
import { KeyboardShortcuts } from './interaction/KeyboardShortcuts';
import { InteractionRaycaster } from './interaction/RaycasterHelper';
import { SelectionManager } from './interaction/SelectionManager';

const CLICK_MOVE_THRESHOLD = 5;

/** Payloads the default input config emits on `input:interaction:*`; see DefaultInputConfig. */
type PointerPayload = PointerEventData & { originalEvent?: PointerEvent };
type MousePayload = PointerEventData & { originalEvent?: MouseEvent };
type KeyPayload = KeyEventData & { originalEvent?: KeyboardEvent };

export class InteractionPlugin extends BaseSystemPlugin {
    readonly id = 'interaction';
    readonly name = 'Interaction Controls';

    private raycaster!: InteractionRaycaster;
    private cursorManager!: CursorManager;
    private hoverManager!: HoverManager;
    private selectionManager!: SelectionManager;
    private dragHandler!: DragHandler;
    private connectionHandler!: ConnectionHandler;
    private keyboardShortcuts!: KeyboardShortcuts;
    private focusManager!: FocusManager;
    private copiedNodes: Node[] = [];
    private pointerDownPosition = new Vector2();
    readonly #pointerPosition = new Vector2();
    private lastZoomedId: string | null = null;
    private lastPressedNode: Node | null = null;
    private pointerDownNode: Node | null = null;
    private pointerDownEdge: Edge | null = null;
    /** The hit area the press landed on, when the picked node declared areas. */
    private pointerDownAreaId: string | undefined = undefined;
    /** Where a background pan started, and the last point it reached. */
    private backgroundPan: { x: number; y: number } | null = null;

    private _mode: 'default' | 'select' | 'connect' = 'default';

    /** The host's input options. Every one of them is read; none of them is a promise. */
    private get input(): InteractionInputConfig {
        return this.sg.options.input?.interaction ?? {};
    }

    get mode(): 'default' | 'select' | 'connect' {
        return this._mode;
    }

    set mode(newMode: 'default' | 'select' | 'connect') {
        this._mode = newMode;
        if (newMode !== 'connect' && this.connectionHandler.isConnectingMode()) {
            this.connectionHandler.cancelConnection();
        }
    }

    protected onInit(): void {
        this.raycaster = new InteractionRaycaster(this.sg);
        this.cursorManager = new CursorManager();
        this.hoverManager = new HoverManager(this.sg);
        this.selectionManager = new SelectionManager(this.sg);
        this.dragHandler = new DragHandler(this.sg, this.raycaster);
        this.connectionHandler = new ConnectionHandler(this.sg, this.raycaster);
        this.keyboardShortcuts = new KeyboardShortcuts(this.sg);
        this.focusManager = new FocusManager(this.sg);

        this.cursorManager.setContainer(this.sg.renderer.renderer.domElement);
        this.keyboardShortcuts.setSelectionChangeHandler(() => {
            this.selectionManager.clear();
        });

        this.registerFingerings();
        this.initInputHandlers();
    }

    dispose(): void {
        this.selectionManager.dispose();
        this.connectionHandler.dispose();
        super.dispose();
    }

    private registerFingerings(): void {
        const inputManager = this.sg.input;

        const widgetFingering = new WidgetFingering(this.sg, this.raycaster);
        inputManager.registerFingering(widgetFingering, FingeringPriority.WIDGET);

        const resizeFingering = new ResizeFingering(this.sg, this.raycaster);
        inputManager.registerFingering(resizeFingering, FingeringPriority.RESIZE);

        const pinchZoomFingering = new PinchZoomFingering(this.sg);
        inputManager.registerFingering(pinchZoomFingering, FingeringPriority.PINCH_ZOOM);
    }

    private initInputHandlers(): void {
        this.on('input:interaction:pointerdown', (e: PointerPayload) => this.handlePointerDown(e));
        this.on('input:interaction:pointermove', (e: PointerPayload) => this.handlePointerMove(e));
        this.on('input:interaction:pointerup', (e: PointerPayload) => this.handlePointerUp(e));
        this.on('input:interaction:keydown', (e: KeyPayload) => this.handleKeyDown(e));
        this.on('input:interaction:dblclick', (e: MousePayload) => this.handleDblClick(e));
        this.on('input:interaction:contextmenu', (e: MousePayload) => this.handleContextMenu(e));
    }

    private handlePointerDown(e: PointerPayload): void {
        this.pointerDownPosition.set(e.x, e.y);
        this.raycaster.updateMousePosition(e.x, e.y);

        if (e.button === 2 || e.shiftKey) {
            e.originalEvent?.preventDefault();
        }

        if (this.connectionHandler.isConnectingMode()) {
            return;
        }

        const { node: nodeResult, edge: edgeResult } = this.raycastBoth();
        this.pointerDownNode = nodeResult?.node ?? null;
        this.pointerDownEdge = edgeResult?.edge ?? null;
        this.pointerDownAreaId = nodeResult?.areaId;

        if (nodeResult?.node) {
            this.sg.events.emit('node:pointerdown', {
                node: nodeResult.node,
                event: e.originalEvent as MouseEvent,
                pointerId: e.originalEvent?.pointerId ?? 0,
                ...(nodeResult.areaId !== undefined ? { areaId: nodeResult.areaId } : {}),
                timestamp: Date.now(),
            });
        }

        // A declared non-move act (resize grip, button, …) owns the press: no
        // drag, box-select, or background pan starts from it. Click synthesis
        // on release still names the area.
        if (
            e.button === 0 &&
            nodeResult?.area &&
            nodeResult.area.act !== undefined &&
            nodeResult.area.act !== 'move'
        )
            return;

        if (e.button === 2 && nodeResult?.node) {
            // The context menu is the host's; the plugin only claims the gesture.
            return;
        }

        if (e.shiftKey && e.button === 0) {
            if (this.input.enableBoxSelect === false) return;
            this._handleBoxSelectionStart(e);
            return;
        }

        if (nodeResult?.node && e.button === 0) {
            this._handleLeftClick(nodeResult);
            return;
        }

        // A left drag over the void pans the view. Over the background the left button has nothing
        // else to do, and a hand on the mouse expects the map to follow; a click still clears the
        // selection, because a click is not a drag.
        if (e.button === 0 && !edgeResult?.edge && this.input.enableBackgroundPan !== false) {
            this.backgroundPan = { x: e.x, y: e.y };
            this.cursorManager.set('grabbing', 'pan');
        }
    }

    private _handleBoxSelectionStart(e: PointerPayload): void {
        this.selectionManager.startBoxSelection(e.x, e.y);
        this.cursorManager.set('crosshair', 'box-select');
    }

    private _handleLeftClick(nodeResult: { node: Node; point: Vector3 }): void {
        if (this._mode === 'connect') {
            this.connectionHandler.startConnection(nodeResult.node);
            this.cursorManager.set('crosshair', 'connection');
            return;
        }

        const node = nodeResult.node;
        if (hasMethod(node, 'onPressStart')) {
            node.onPressStart({ node, point: nodeResult.point, distance: 0 } satisfies PickResult);
            this.lastPressedNode = node;
        }

        if (this.input.enableDrag === false) return;

        this.dragHandler.startDrag(nodeResult.node, { hitPoint: nodeResult.point });
        this.cursorManager.set('grabbing', 'drag');
    }

    private _handleMiddleClick(node: Node, e: PointerPayload): void {
        e.originalEvent?.preventDefault();
        if (hasMethod(node, 'isZoomable') && node.isZoomable() && hasMethod(node, 'onZoomStart')) {
            node.onZoomStart();
        }
        focusNodeCamera(this.sg, node);
    }

    private hoverPointer(e: PointerPayload, areaId?: string): HoverPointer {
        return {
            pointerId: e.originalEvent?.pointerId ?? 0,
            event: e.originalEvent,
            ...(areaId !== undefined ? { areaId } : {}),
        };
    }

    private handlePointerMove(e: PointerPayload): void {
        this.raycaster.updateMousePosition(e.x, e.y);

        // A background pan owns the pointer: the map follows the hand, and the hover does not flicker
        // over the cards the reader is dragging past.
        if (this.backgroundPan) {
            this.#panBackground(e);
            return;
        }

        if (this.dragHandler.isDraggingNode()) {
            const state = this.sg.input.getState();
            const enableZAxis = state.keysPressed.has('Alt');
            this.dragHandler.updateDrag(enableZAxis);
            return;
        }

        if (this.selectionManager.isBoxSelectingActive()) {
            this.selectionManager.updateBoxSelection(e.x, e.y);
            return;
        }

        if (this.connectionHandler.isConnectingMode()) {
            this.connectionHandler.updateConnection();
            const hoverResult = this.raycaster.raycastNode();
            this.hoverManager.updateHover(
                hoverResult?.node ?? null,
                null,
                this.hoverPointer(e, hoverResult?.areaId),
            );
            return;
        }

        const { node: nodeResult, edge: edgeResult } = this.raycastBoth();
        if (this.input.enableHover !== false) {
            this.hoverManager.updateHover(
                nodeResult?.node ?? null,
                edgeResult?.edge ?? null,
                this.hoverPointer(e, nodeResult?.areaId),
            );
        }

        let cursorMode: CursorMode = 'auto';
        if (nodeResult?.node) {
            cursorMode = nodeResult.node.isTouchable ? 'pointer' : 'grab';
        }
        this.cursorManager.set(cursorMode, 'hover');
    }

    /** The camera follows the hand: the pointer's delta, in pixels, is the camera's delta. */
    #panBackground(e: PointerPayload): void {
        const start = this.backgroundPan!;
        this.backgroundPan = { x: e.x, y: e.y };
        this.sg.cameraControls?.pan(e.x - start.x, e.y - start.y);
    }

    private handlePointerUp(e: PointerPayload): void {
        const original = e.originalEvent;
        if (original && original.pointerType !== 'mouse') {
            this.hoverManager.clearPointer(original.pointerId ?? 0);
        }
        if (this.pointerDownNode) {
            this.sg.events.emit('node:pointerup', {
                node: this.pointerDownNode,
                event: original as MouseEvent,
                pointerId: original?.pointerId ?? 0,
                ...(this.pointerDownAreaId !== undefined ? { areaId: this.pointerDownAreaId } : {}),
                timestamp: Date.now(),
            });
        }
        const wasBoxSelecting = this.selectionManager.isBoxSelectingActive();
        const wasConnecting = this.connectionHandler.isConnectingMode();
        if (this.backgroundPan) {
            this.backgroundPan = null;
            this.cursorManager.clear('pan');
        }

        if (this.lastPressedNode) {
            const pickResult: PickResult = {
                node: this.lastPressedNode,
                point: new Vector3(),
                distance: 0,
            };
            if (hasMethod(this.lastPressedNode, 'onPressStop')) {
                this.lastPressedNode.onPressStop(pickResult);
            }
            this.lastPressedNode = null;
        }

        if (this.dragHandler.isDraggingNode()) {
            this.dragHandler.endDrag();
            this.cursorManager.clear('drag');
        }

        if (this.selectionManager.isBoxSelectingActive()) {
            this.selectionManager.endBoxSelection();
            this.cursorManager.clear('box-select');
        }

        if (this.connectionHandler.isConnectingMode()) {
            const hoverResult = this.raycaster.raycastNode();
            const targetNode = hoverResult?.node ?? null;
            const completed = this.connectionHandler.completeConnection(targetNode);

            if (!completed && targetNode && targetNode !== this.connectionHandler.getSourceNode()) {
                this.connectionHandler.startConnection(targetNode);
            }

            this.cursorManager.clear('connection');
        }

        this.cursorManager.clear('hover');

        const suppressed = wasBoxSelecting || wasConnecting;
        if (!suppressed && this.wasClick(e)) {
            // The middle button is the camera's: a click on a node frames it, a drag orbits.
            if (e.button === 1 && this.pointerDownNode)
                this._handleMiddleClick(this.pointerDownNode, e);
            else this.#emitClick(e);
        }
        this.pointerDownNode = null;
        this.pointerDownEdge = null;
        this.pointerDownAreaId = undefined;
    }

    #emitClick(e: PointerPayload): void {
        const node = this.pointerDownNode;
        const edge = this.pointerDownEdge;
        if (node) {
            if (!e.shiftKey && !e.ctrlKey && !e.metaKey) this.sg.selection.select(node.id);
            this.sg.events.emit('node:click', {
                id: node.id,
                ...(this.pointerDownAreaId !== undefined ? { areaId: this.pointerDownAreaId } : {}),
                ...(e.originalEvent?.pointerId !== undefined
                    ? { pointerId: e.originalEvent.pointerId }
                    : {}),
                ...(e.originalEvent !== undefined ? { originalEvent: e.originalEvent } : {}),
            });
            return;
        }
        if (edge) {
            this.sg.events.emit('edge:click', {
                id: edge.id,
                ...(e.originalEvent !== undefined ? { originalEvent: e.originalEvent } : {}),
            });
            return;
        }
        this.sg.events.emit('background:click', {
            ...(e.originalEvent !== undefined ? { originalEvent: e.originalEvent } : {}),
        });
    }

    private handleKeyDown(e: KeyPayload): void {
        if (isEditableTarget(document.activeElement) && e.key !== 'Escape') return;

        const selectedNodes = Array.from(this.selectionManager.getSelectedNodes());
        const selectedEdges = Array.from(this.selectionManager.getSelectedEdges());
        const mod = e.ctrlKey || e.metaKey;

        switch (e.key) {
            case 'Escape':
                if (this.connectionHandler.isConnectingMode()) {
                    this.connectionHandler.cancelConnection();
                } else {
                    this.focusManager.blur();
                    this.sg.selection.clear();
                }
                break;

            case 'Delete':
            case 'Backspace':
                this.keyboardShortcuts.handleDelete(selectedNodes, selectedEdges);
                break;

            case 'a':
                if (mod) {
                    e.originalEvent?.preventDefault();
                    const allNodes = Array.from(this.sg.graph.nodes.values());
                    this.keyboardShortcuts.handleSelectAll(allNodes);
                }
                break;

            case 'c':
                if (mod && selectedNodes.length > 0) {
                    e.originalEvent?.preventDefault();
                    this.copiedNodes = [...selectedNodes];
                }
                break;

            case 'v':
                if (mod && this.copiedNodes.length > 0) {
                    e.originalEvent?.preventDefault();
                    this._handlePaste();
                }
                break;

            case 'z':
                if (mod) {
                    e.originalEvent?.preventDefault();
                    this.emit('history:undo', {});
                }
                break;

            case 'y':
                if (mod) {
                    e.originalEvent?.preventDefault();
                    this.emit('history:redo', {});
                }
                break;

            case ' ':
            case 'Enter': {
                // A focused widget owns Space/Enter (press-and-release through
                // its pointer lifecycle); with no focus, Space keeps its
                // legacy meaning: zoom the hovered node.
                if (this.focusManager.activateFocused()) {
                    e.originalEvent?.preventDefault();
                    break;
                }
                if (e.key !== ' ') break;
                e.originalEvent?.preventDefault();
                const hoveredNode = this.hoverManager.getHoveredNode();
                if (hoveredNode) this.keyboardShortcuts.handleZoomIn(hoveredNode);
                break;
            }

            case 'ArrowLeft': {
                if (this.focusManager.adjustFocused(-1)) e.originalEvent?.preventDefault();
                break;
            }

            case 'ArrowRight': {
                if (this.focusManager.adjustFocused(1)) e.originalEvent?.preventDefault();
                break;
            }

            case 'Tab': {
                const target = e.originalEvent?.target;
                const canvas = this.sg.renderer?.renderer?.domElement;
                if (!(target instanceof globalThis.Node) || !canvas?.contains(target)) return;
                e.originalEvent?.preventDefault();
                if (e.shiftKey) this.focusManager.focusPrevious();
                else this.focusManager.focusNext();
                break;
            }
        }
    }

    private raycastBoth() {
        return { node: this.raycaster.raycastNode(), edge: this.raycaster.raycastEdge() };
    }

    private emitTarget(
        e: { x: number; y: number },
        onEdge: (edge: Edge) => void,
        onNode: (node: Node) => void,
        onBackground?: () => void,
    ): void {
        this.raycaster.updateMousePosition(e.x, e.y);
        const { node, edge } = this.raycastBoth();
        if (edge) return onEdge(edge.edge);
        if (node) return onNode(node.node);
        onBackground?.();
    }

    private handleDblClick(e: MousePayload): void {
        // Nodes win over edges here, unlike a plain click: edges converge on a node's centre, so
        // an edge-first pick would zoom to a neighbour when the reader double-clicks the very
        // node they framed to zoom back out. The toggle in handleZoomNavigation depends on it.
        this.raycaster.updateMousePosition(e.x, e.y);
        const nodeHit = this.raycaster.raycastNode();
        if (nodeHit) {
            this.sg.events.emit('node:dblclick', {
                node: nodeHit.node,
                ...(nodeHit.areaId !== undefined ? { areaId: nodeHit.areaId } : {}),
            });
            this.handleZoomNavigation(nodeHit.node, nodeHit.node.id);
            return;
        }
        this.emitTarget(
            e,
            (edge) => {
                this.sg.events.emit('edge:dblclick', { edge, timestamp: Date.now() });
                this.handleZoomNavigation(edge.target, `edge:${edge.id}`);
            },
            (node) => {
                this.sg.events.emit('node:dblclick', { node });
                this.handleZoomNavigation(node, node.id);
            },
            // On the void a double-click zooms about the pointer (Ctrl/Cmd reverses it), the
            // gesture every map reader already knows. This is camera-only, so it is not part of
            // `doubleClickFocus` (which a host may turn off to own node framing itself).
            () => {
                if (this.input.enableDoubleClickZoom === false) return;
                const canvas = this.sg.renderer.renderer.domElement;
                const ndc = clientToNdc(e.x, e.y, canvas.getBoundingClientRect());
                const zoomOut = e.ctrlKey || e.metaKey;
                this.sg.cameraControls?.animateZoomAt(ndc, zoomOut ? 1.4 : 1 / 1.4, 0.4);
            },
        );
    }

    private wasClick(e: { x: number; y: number }): boolean {
        const moved = this.pointerDownPosition.distanceTo(this.#pointerPosition.set(e.x, e.y));
        return moved <= (this.input.clickThreshold ?? CLICK_MOVE_THRESHOLD);
    }

    private handleContextMenu(e: MousePayload): void {
        e.originalEvent?.preventDefault();
        if (!this.wasClick(e)) return;

        const payload = { event: e.originalEvent!, timestamp: Date.now() };
        this.emitTarget(
            e,
            (edge) => this.sg.events.emit('edge:contextmenu', { edge, ...payload }),
            (node) => this.sg.events.emit('node:contextmenu', { node, ...payload }),
            () => this.sg.events.emit('graph:contextmenu', payload),
        );
    }

    private handleZoomNavigation(target: Node | Edge, zoomId: string): void {
        if (!target || !this.sg.cameraControls) return;
        if (this.sg.options.doubleClickFocus === false) return;

        const isNode = target instanceof Node;
        const targetPos = isNode ? target.position.clone() : target.target.position.clone();
        const width = isNode ? (target.data as Record<string, unknown>).width : undefined;
        const targetRadius = focusRadiusOf({ data: { width } });

        const controls = this.sg.cameraControls;
        if (this.lastZoomedId === zoomId && controls.hasZoomHistory) {
            controls.zoomOut();
            this.lastZoomedId = null;
        } else {
            // Frame the node, not just its centre: an ortho view needs the fit zoom to magnify.
            const fit = isNode
                ? calculateFitView([target], this.sg.renderer.camera, 100, 200)
                : undefined;
            controls.zoomTo(targetPos, targetRadius, undefined, fit?.zoom);
            this.lastZoomedId = zoomId;
        }
    }

    private _handlePaste(): void {
        const addedNodes: Node[] = [];
        for (const sourceNode of this.copiedNodes) {
            const sourceSpec = sourceNode.toJSON();
            sourceSpec.id = `${sourceSpec.id}_copy_${Date.now()}`;
            sourceSpec.position = [
                (sourceSpec.position![0] ?? 0) + 20,
                (sourceSpec.position![1] ?? 0) + 20,
                sourceSpec.position![2] ?? 0,
            ];
            const newNode = this.sg.graph.addNode(sourceSpec);
            if (newNode) {
                addedNodes.push(newNode);
            }
        }
        if (addedNodes.length > 0) {
            this.selectionManager.clear();
            for (const node of addedNodes) {
                this.selectionManager.addNode(node);
            }
        }
    }
}
