import type { Node } from '../../nodes/Node';
import type { SpaceGraph } from '../../SpaceGraph';
import { hasMethod } from '../../utils/record';
import { createLogger } from '../../utils/logger';

const logger = createLogger('FocusManager');

export interface FocusableNode extends Node {
    focusable: boolean;
    focused: boolean;

    focus(): void;

    blur(): void;
}

export class FocusManager {
    readonly sg: SpaceGraph;
    private focusedNode: FocusableNode | null = null;

    constructor(sg: SpaceGraph) {
        this.sg = sg;
    }

    getFocusedNode(): FocusableNode | null {
        return this.focusedNode;
    }

    focus(node: FocusableNode): void {
        if (!node.focusable || isDisabled(node)) {
            logger.warn(`Cannot focus non-focusable node: ${node.id}`);
            return;
        }

        if (this.focusedNode === node) return;

        this.blur();

        this.focusedNode = node;
        node.focus();

        this.sg.events.emit('focus:changed', { node, focused: true });
        logger.debug(`Focused node: ${node.id}`);
    }

    blur(): void {
        if (!this.focusedNode) return;

        const node = this.focusedNode;
        this.focusedNode = null;
        node.blur();

        this.sg.events.emit('focus:changed', { node, focused: false });
        logger.debug(`Blurred node: ${node.id}`);
    }

    focusNext(): void {
        const focusableNodes = this.getFocusableNodes();
        if (focusableNodes.length === 0) return;

        const currentIndex = this.focusedNode ? focusableNodes.indexOf(this.focusedNode) : -1;
        const nextIndex = (currentIndex + 1) % focusableNodes.length;
        this.focus(focusableNodes[nextIndex]);
    }

    focusPrevious(): void {
        const focusableNodes = this.getFocusableNodes();
        if (focusableNodes.length === 0) return;

        const currentIndex = this.focusedNode ? focusableNodes.indexOf(this.focusedNode) : 0;
        const prevIndex = (currentIndex - 1 + focusableNodes.length) % focusableNodes.length;
        this.focus(focusableNodes[prevIndex]);
    }

    /**
     * Press-and-release the focused node through the same pointer lifecycle
     * the widget fingering drives. Answers whether anything handled it, so
     * the keyboard owner keeps its fallback (Space zooms the hovered node).
     */
    activateFocused(): boolean {
        const node = this.focusedNode;
        if (!node || isDisabled(node) || !hasMethod(node, 'onPointerDown')) return false;
        node.onPointerDown();
        if (hasMethod(node, 'onPointerUp')) node.onPointerUp();
        return true;
    }

    /** Adjust the focused node by keyboard (sliders), when it accepts adjustment. */
    adjustFocused(delta: 1 | -1): boolean {
        const node = this.focusedNode;
        if (!node || isDisabled(node) || !hasMethod(node, 'onKeyboardAdjust')) return false;
        node.onKeyboardAdjust(delta);
        return true;
    }

    dispose(): void {
        this.blur();
    }

    /**
     * Tab traversal order: `data.tabIndex` ascending (negative excluded from
     * traversal, still programmatically focusable), graph order within a
     * value. Disabled nodes never enter traversal.
     */
    getFocusableNodes(): FocusableNode[] {
        const allNodes = Array.from(this.sg.graph.nodes.values());
        return allNodes
            .filter(
                (n): n is FocusableNode =>
                    'focusable' in n &&
                    (n as FocusableNode).focusable &&
                    !isDisabled(n) &&
                    tabIndexOf(n) >= 0,
            )
            .map((node, index) => ({ node, index, tabIndex: tabIndexOf(node) }))
            .sort((a, b) => a.tabIndex - b.tabIndex || a.index - b.index)
            .map(({ node }) => node) as FocusableNode[];
    }
}

function tabIndexOf(node: Node): number {
    const tabIndex = (node.data as { tabIndex?: unknown } | undefined)?.tabIndex;
    return typeof tabIndex === 'number' && Number.isFinite(tabIndex) ? tabIndex : 0;
}

function isDisabled(node: Node): boolean {
    return (node.data as { disabled?: unknown } | undefined)?.disabled === true;
}
