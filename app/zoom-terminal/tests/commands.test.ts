import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { commandAt, commandSpecs, gestureRows, helpRows, type Stroke } from '../src/commands';

const stroke = (over: Partial<Stroke> = {}): Stroke => ({
    key: '',
    code: '',
    ctrlKey: true,
    shiftKey: true,
    altKey: false,
    metaKey: false,
    ...over,
});

const idOf = (event: Stroke): string | undefined => commandAt(commandSpecs, event)?.command.id;

const controls = (): readonly (readonly [string, string])[] => {
    const readme = readFileSync(resolve(import.meta.dirname, '../README.md'), 'utf8');
    const start = readme.indexOf('| Input');
    const table = readme.slice(start, readme.indexOf('\n\n', start));
    return table
        .split('\n')
        .filter((line) => line.startsWith('| '))
        .slice(2)
        .map(
            (line) =>
                line
                    .split('|')
                    .slice(1, -1)
                    .map((cell) => cell.trim()) as [string, string],
        );
};

const plain = (cell: string): string => cell.replaceAll('`', '').replaceAll(' ', '');

describe('commandAt', () => {
    test('matches a layout key, a physical code and both help chords', () => {
        expect(idOf(stroke({ key: 't', code: 'KeyT' }))).toBe('new-terminal');
        expect(idOf(stroke({ key: '+', code: 'Equal' }))).toBe('font-up');
        expect(idOf(stroke({ key: '-', code: 'Minus' }))).toBe('font-down');
        expect(idOf(stroke({ key: '?', code: 'Slash' }))).toBe('help');
        expect(idOf(stroke({ key: 'a', code: 'Slash' }))).toBe('help');
    });

    test('returns the focus index for the digit row', () => {
        const digit = commandAt(commandSpecs, stroke({ key: '3', code: 'Digit3' }));
        expect(digit?.command.id).toBe('focus-window');
        expect(digit?.argument).toBe(3);
        expect(idOf(stroke({ key: '0', code: 'Digit0' }))).toBe('fit-all');
        expect(idOf(stroke({ key: 'ArrowRight', code: 'ArrowRight' }))).toBe('focus-next');
        expect(idOf(stroke({ key: 'ArrowLeft', code: 'ArrowLeft' }))).toBe('focus-prev');
    });

    test('requires Ctrl+Shift with no other modifier', () => {
        expect(idOf(stroke({ key: 't', shiftKey: false }))).toBeUndefined();
        expect(idOf(stroke({ key: 't', ctrlKey: false }))).toBeUndefined();
        expect(idOf(stroke({ key: 't', altKey: true }))).toBeUndefined();
        expect(idOf(stroke({ key: 't', metaKey: true }))).toBeUndefined();
        expect(idOf(stroke({ key: 'q', code: 'KeyQ' }))).toBeUndefined();
    });
});

describe('command table', () => {
    test('ids are unique', () => {
        const ids = commandSpecs.map((command) => command.id);
        expect(new Set(ids).size).toBe(ids.length);
    });

    test('the help card shows every chord command beside its gestures', () => {
        const rows = helpRows();
        for (const { keys } of commandSpecs.filter((command) => command.keys))
            expect(rows.some(([key]) => key.includes(keys ?? ''))).toBe(true);
        expect(rows).toHaveLength(
            commandSpecs.filter((command) => command.keys).length + gestureRows.length,
        );
    });

    test('the README controls table names every chord and no stale chord', () => {
        const rows = controls();
        const chords = commandSpecs.filter((command) => command.keys);
        for (const { keys } of chords)
            expect(
                rows.some(([input]) => plain(input).includes(keys ?? '')),
                `README is missing ${keys}`,
            ).toBe(true);
        const chordRows = rows.filter(([input]) => plain(input).startsWith('Ctrl+Shift'));
        expect(chordRows).not.toHaveLength(0);
        for (const [input] of chordRows)
            expect(
                chords.some(({ keys }) => plain(input).includes(keys ?? '')),
                `README names an unknown chord: ${plain(input)}`,
            ).toBe(true);
    });
});
