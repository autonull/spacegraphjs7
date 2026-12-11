import { beforeEach, describe, expect, it } from 'vitest';
import { CursorManager } from '../src/plugins/interaction/CursorManager';

describe('CursorManager', () => {
    let container: HTMLElement;
    let manager: CursorManager;

    beforeEach(() => {
        container = document.createElement('div');
        manager = new CursorManager();
        manager.setContainer(container);
    });

    it('arbitrates by priority across reasons', () => {
        manager.set('grab', 'hover');
        expect(container.style.cursor).toBe('grab');
        manager.set('grabbing', 'drag');
        expect(container.style.cursor).toBe('grabbing');
        manager.clear('drag');
        expect(container.style.cursor).toBe('grab');
    });

    it('treats zoom-in as a first-class hover cursor', () => {
        manager.set('zoom-in', 'affordance');
        expect(container.style.cursor).toBe('zoom-in');
        manager.set('nwse-resize', 'affordance');
        expect(container.style.cursor).toBe('nwse-resize');
        manager.clear('affordance');
        expect(container.style.cursor).toBe('auto');
    });
});
