import type { SpaceGraph } from '../../SpaceGraph';
import { calculateDistance, calculateMidpoint } from '../../utils/GestureManager';
import { clientToNdc } from '../../utils/projection';
import type { Finger, Fingering } from '../Fingering';

/**
 * Two-finger touch fingering: pinch to zoom and drag to pan.
 *
 * It never claims a single finger (`start` returns false), so it is only engaged by the input
 * manager when a second pointer arrives. The pinch anchors at the fingers' midpoint, like the
 * wheel anchors at the pointer: zooming about the previous midpoint first, then panning by the
 * midpoint's move, keeps the content under the fingers under the fingers.
 */
export class PinchZoomFingering implements Fingering {
    private sg: SpaceGraph;
    private lastDistance = 0;
    private lastMid = { x: 0, y: 0 };
    private active = false;

    constructor(sg: SpaceGraph) {
        this.sg = sg;
    }

    start(_finger: Finger): boolean {
        return false;
    }

    update(_finger: Finger): boolean {
        return false;
    }

    stop(_finger: Finger): void {}

    defer(_finger: Finger): boolean {
        return false;
    }

    startMultiTouch(finger1: Finger, finger2: Finger): boolean {
        if (!this.sg?.cameraControls) return false;
        this.lastDistance = calculateDistance(finger1.position, finger2.position);
        this.lastMid = calculateMidpoint(finger1.position, finger2.position);
        this.active = true;
        return true;
    }

    updateMultiTouch(finger1: Finger, finger2: Finger): boolean {
        if (!this.active || !this.sg.cameraControls) return false;

        const distance = calculateDistance(finger1.position, finger2.position);
        if (this.lastDistance > 0 && distance > 0) {
            const rect = this.sg.renderer.renderer.domElement.getBoundingClientRect();
            this.sg.cameraControls.zoomAt(
                clientToNdc(this.lastMid.x, this.lastMid.y, rect),
                this.lastDistance / distance,
            );
        }
        this.lastDistance = distance;

        const mid = calculateMidpoint(finger1.position, finger2.position);
        this.sg.cameraControls.pan(mid.x - this.lastMid.x, mid.y - this.lastMid.y);
        this.lastMid = mid;

        return true;
    }

    stopMultiTouch(): void {
        this.active = false;
    }
}
