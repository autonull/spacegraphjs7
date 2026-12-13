/**
 * Layout history: snapshot states, not text. A commit follows a completed
 * gesture (a drag settle, a close, a tile), so typing in a terminal never
 * enters this stack and keeps the shell's own undo. `max` caps the stack
 * and the signature drops a commit that would not change the layout.
 */
export type History<T> = {
    /** Record the current state, unless it matches the current one. */
    commit(): void;
    /** The previous state, when there is one. */
    undo(): T | undefined;
    /** The next state, when an undo left one. */
    redo(): T | undefined;
    canUndo(): boolean;
    canRedo(): boolean;
    /** Throw the stack away and start from the current state. */
    reset(): void;
};
export type HistoryOptions<T> = {
    readonly max?: number;
    readonly signature?: (state: T) => string;
};
const json = (state: unknown): string => JSON.stringify(state);
export const createHistory = <T>(
    capture: () => T,
    { max = 50, signature = json }: HistoryOptions<T> = {},
): History<T> => {
    let states: T[] = [];
    let index = -1;
    const current = (): T | undefined => (index >= 0 ? states[index] : undefined);
    return {
        commit: () => {
            const next = capture();
            const previous = current();
            if (previous !== undefined && signature(previous) === signature(next)) return;
            states = states.slice(0, index + 1);
            states.push(next);
            if (states.length > max) states.shift();
            index = states.length - 1;
        },
        undo: () => {
            if (index <= 0) return undefined;
            index -= 1;
            return states[index];
        },
        redo: () => {
            if (index < 0 || index >= states.length - 1) return undefined;
            index += 1;
            return states[index];
        },
        canUndo: () => index > 0,
        canRedo: () => index >= 0 && index < states.length - 1,
        reset: () => {
            states = [capture()];
            index = 0;
        },
    };
};
