import { describe, expect, test } from 'vitest';
import { createHistory } from '../src/history';

describe('createHistory', () => {
    const setup = (max = 50) => {
        let state = 0;
        const history = createHistory(() => state, {
            max,
            signature: (value) => String(value),
        });
        history.reset();
        const set = (next: number): void => {
            state = next;
            history.commit();
        };
        return { history, set };
    };

    test('undoes and redoes committed states', () => {
        const { history, set } = setup();
        set(1);
        set(2);
        expect(history.canUndo()).toBe(true);
        expect(history.undo()).toBe(1);
        expect(history.undo()).toBe(0);
        expect(history.undo()).toBeUndefined();
        expect(history.redo()).toBe(1);
        expect(history.redo()).toBe(2);
        expect(history.redo()).toBeUndefined();
    });

    test('drops a commit that does not change the layout', () => {
        const { history, set } = setup();
        set(0);
        expect(history.canUndo()).toBe(false);
        set(1);
        set(1);
        expect(history.undo()).toBe(0);
    });

    test('a new commit after undo clears the redo path', () => {
        const { history, set } = setup();
        set(1);
        set(2);
        history.undo();
        set(7);
        expect(history.canRedo()).toBe(false);
        expect(history.undo()).toBe(1);
    });

    test('keeps at most max states', () => {
        const { history, set } = setup(3);
        set(1);
        set(2);
        set(3);
        set(4);
        expect(history.undo()).toBe(3);
        expect(history.undo()).toBe(2);
        expect(history.undo()).toBeUndefined();
    });
});
