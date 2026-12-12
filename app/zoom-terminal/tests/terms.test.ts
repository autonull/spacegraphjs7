import { describe, expect, test } from 'vitest';
import type { TerminalTuiSpaceController } from 'spacegraphjs/terminal';
import { createTerms } from '../src/terms';

/** A space that refuses the first registration, then accepts the next. */
const refusingSpace = () => {
    let calls = 0;
    const space = {
        addTerminal: () => {
            calls += 1;
            return calls > 1;
        },
    } as unknown as TerminalTuiSpaceController;
    return { space, calls: () => calls };
};

const termsOn = (space: TerminalTuiSpaceController) =>
    createTerms({
        space: () => space,
        wireScreen: () => undefined,
        setFocused: () => undefined,
        syncChrome: () => undefined,
        saveLayout: () => undefined,
        status: () => undefined,
        fitTerminal: () => undefined,
        relayout: () => undefined,
        viewport: () => undefined,
        onRemoved: () => undefined,
    });

describe('terms launch', () => {
    test('a refused registration keeps no def and leaves the next key free', () => {
        const fake = refusingSpace();
        const terms = termsOn(fake.space);
        terms.useMode('sim');
        expect(terms.addTerminal()).toBeUndefined();
        expect(terms.defs).toHaveLength(0);

        const second = terms.addTerminal();
        expect(second).toBeDefined();
        expect(terms.defs.map((def) => def.key)).toEqual([second!.key]);
        expect(fake.calls()).toBe(2);
    });

    test('a missing space launches nothing', () => {
        const terms = termsOn(undefined as unknown as TerminalTuiSpaceController);
        terms.useMode('sim');
        expect(terms.addTerminal()).toBeUndefined();
        expect(terms.defs).toHaveLength(0);
    });
});
