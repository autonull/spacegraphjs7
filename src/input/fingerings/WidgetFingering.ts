import type { Node } from '../../nodes/Node';
import { hasMethod } from '../../utils/record';
import type { Finger } from '../Fingering';
import { BaseFingering } from './BaseFingering';

/** The widget surface a fingering drives; widget nodes implement whichever parts they need. */
interface WidgetSurface extends Node {
    onPointerDown: () => void;
    onPointerMove?: (x: number) => void;
    onPointerUp?: () => void;
}

const isWidgetSurface = (node: Node): node is WidgetSurface => hasMethod(node, 'onPointerDown');

export class WidgetFingering extends BaseFingering {
    private widgetNode: WidgetSurface | null = null;
    private isButtonDown = false;

    defer(_finger: Finger): boolean {
        return true;
    }

    start(finger: Finger): boolean {
        if (finger.buttons !== 1) return false;

        const result = this.pickNode(finger);
        if (!result?.node || !isWidgetSurface(result.node)) return false;

        result.node.onPointerDown();
        this.widgetNode = result.node;
        this.isButtonDown = true;
        return true;
    }

    update(finger: Finger): boolean {
        if (!this.isButtonDown || !this.widgetNode) return true;

        const result = this.pickNode(finger);
        if (result?.node === this.widgetNode) {
            const localPoint = this.widgetNode.object.worldToLocal(result.point.clone());
            this.widgetNode.onPointerMove?.(localPoint.x);
        }

        return true;
    }

    stop(finger: Finger): void {
        if (this.isButtonDown && this.widgetNode) {
            const result = this.pickNode(finger);
            if (result?.node === this.widgetNode) {
                this.widgetNode.onPointerUp?.();
            }
        }
        this.isButtonDown = false;
        this.widgetNode = null;
    }
}
