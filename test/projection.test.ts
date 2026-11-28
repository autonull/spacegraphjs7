import { OrthographicCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { screenToWorld, worldToScreen } from 'spacegraphjs/utils';

const camera = new OrthographicCamera(-10, 10, 10, -10, 0.1, 100);
camera.position.z = 10;
camera.updateMatrixWorld();
const canvas = { clientWidth: 800, clientHeight: 600 };

describe('screenToWorld', () => {
    it('inverts worldToScreen at the same depth', () => {
        const point = new Vector3(2, -3, 0);
        const screen = worldToScreen(point, camera, canvas);
        const restored = screenToWorld(screen, camera, canvas);
        expect(restored.x).toBeCloseTo(2);
        expect(restored.y).toBeCloseTo(-3);
    });

    it('maps the canvas centre to the camera centre', () => {
        const centre = screenToWorld({ x: 400, y: 300 }, camera, canvas);
        expect(centre.x).toBeCloseTo(0);
        expect(centre.y).toBeCloseTo(0);
    });
});
