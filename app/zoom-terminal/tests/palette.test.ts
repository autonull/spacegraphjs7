import { describe, expect, test } from 'vitest';
import { fuzzyScore, parseInput } from '../src/palette';

describe('parseInput', () => {
    test('defaults to commands and strips the prefix', () => {
        expect(parseInput('')).toEqual({ prefix: '>', query: '' });
        expect(parseInput('close')).toEqual({ prefix: '>', query: 'close' });
        expect(parseInput('> close')).toEqual({ prefix: '>', query: 'close' });
    });

    test('reads the window, note and text prefixes after leading space', () => {
        expect(parseInput('@logs')).toEqual({ prefix: '@', query: 'logs' });
        expect(parseInput('  #ship')).toEqual({ prefix: '#', query: 'ship' });
        expect(parseInput('?needle')).toEqual({ prefix: '?', query: 'needle' });
    });
});

describe('fuzzyScore', () => {
    test('matches a subsequence and rejects a missing order', () => {
        expect(fuzzyScore('command palette', 'cp')).toBeDefined();
        expect(fuzzyScore('command palette', 'cpl')).toBeDefined();
        expect(fuzzyScore('command palette', 'pc')).toBeUndefined();
    });

    test('scores an adjacent word start above a scattered match', () => {
        expect(fuzzyScore('close focused terminal', 'close')!).toBeGreaterThan(
            fuzzyScore('close focused terminal', 'cft')!,
        );
    });

    test('an empty query matches everything with zero', () => {
        expect(fuzzyScore('anything', '')).toBe(0);
    });
});
