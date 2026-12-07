import type { CameraControls } from '../core';
import { clamp } from '../utils/math';
import { clientToNdc } from '../utils/projection';
import type { WheelEventData } from './InputManager';

/** How much one wheel pixel zooms. A factor above one moves the camera away. */
const ZOOM_PER_PIXEL = 0.0015;

/** The largest zoom a single wheel event may apply, so a fast flick stays controllable. */
const MAX_PIXELS_PER_EVENT = 400;

/**
 * The wheel's delta in pixels, whatever unit the browser reported. With Shift held the browser
 * swaps the axes, so a horizontal-only delta is the vertical wheel the reader meant.
 */
export function wheelPixels(
    deltaY: number,
    deltaMode: number,
    deltaX = 0,
    shiftKey = false,
): number {
    const vertical = deltaY !== 0 || !shiftKey ? deltaY : deltaX;
    const pixels = deltaMode === 1 ? vertical * 16 : deltaMode === 2 ? vertical * 400 : vertical;
    return clamp(pixels, -MAX_PIXELS_PER_EVENT, MAX_PIXELS_PER_EVENT);
}

/**
 * The wheel's camera gesture: zoom about the point under the pointer, so the content the reader
 * points at stays where it is. Scrolling up zooms in.
 */
export function zoomCameraOnWheel(
    camera: CameraControls,
    canvas: {
        getBoundingClientRect(): { left: number; top: number; width: number; height: number };
    },
    event: WheelEventData,
): void {
    const pixels = wheelPixels(event.deltaY, event.deltaMode, event.deltaX, event.shiftKey);
    if (!pixels) return;

    const ndc = clientToNdc(event.x, event.y, canvas.getBoundingClientRect());
    camera.zoomAt(ndc, Math.exp(pixels * ZOOM_PER_PIXEL));
}
