import { createRoot } from 'solid-js';
import { describe, expect, it } from 'vitest';
import { useManualPositions } from './useManualPositions';

describe('useManualPositions', () => {
    it('reflects manager changes in its accessors', async () => {
        let hook!: ReturnType<typeof useManualPositions>;
        const dispose = createRoot((d) => {
            hook = useManualPositions();
            return d;
        });
        hook.moveNodes([{ id: 'n1', position: [10, 20, 30] }]);
        await Promise.resolve();
        expect(hook.positions().n1).toEqual([10, 20, 30]);
        expect(hook.canUndo()).toBe(true);
        hook.undo();
        await Promise.resolve();
        expect(hook.positions().n1).toBeUndefined();
        expect(hook.canRedo()).toBe(true);
        dispose();
    });
});
