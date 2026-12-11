import { describe, expect, test } from 'vitest';
import { initialDefs } from '../src/initial-defs';
import { createTerms, type TermsHost } from '../src/terms';

const host: TermsHost = {
    space: () => undefined,
    wireScreen: () => undefined,
    setFocused: () => undefined,
    syncChrome: () => undefined,
    saveLayout: () => undefined,
    status: () => undefined,
    fitTerminal: () => undefined,
    relayout: () => undefined,
    viewport: () => undefined,
    onRemoved: () => undefined,
};

describe('initialDefs', () => {
    test('seeds every window and gives only the first the URL program', () => {
        const terms = createTerms(host);
        const defs = initialDefs({
            makeDef: terms.makeDef,
            saved: [],
            program: '/usr/bin/python3',
            args: ['-u'],
        });
        expect(defs).toHaveLength(4);
        expect(defs[0]).toMatchObject({ command: '/usr/bin/python3', args: ['-u'] });
        expect(defs[1]?.command).toBeUndefined();
        expect(defs.every((def) => def.title.length > 0)).toBe(true);
    });

    test('a saved layout wins and keeps its saved program on any index', () => {
        const terms = createTerms(host);
        const defs = initialDefs({
            makeDef: terms.makeDef,
            saved: [
                {
                    key: 'sh',
                    title: 'sh',
                    columns: 60,
                    rows: 18,
                    scale: 1,
                    offset: [0, 0],
                    command: '/bin/sh',
                    args: ['-i'],
                },
                {
                    key: 'top',
                    title: 'top',
                    columns: 80,
                    rows: 24,
                    scale: 1,
                    offset: [100, 100],
                },
            ],
            program: '/usr/bin/python3',
        });
        expect(defs).toHaveLength(2);
        expect(defs[0]).toMatchObject({ command: '/bin/sh', args: ['-i'] });
        expect(defs[1]?.command).toBeUndefined();
    });
});
