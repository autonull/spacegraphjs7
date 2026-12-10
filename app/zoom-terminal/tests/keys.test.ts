import { describe, expect, test } from 'vitest';
import {
    applicationCursorSequence,
    controlCharacter,
    sequenceForToken,
    shortcutSequence,
} from '../src/keys';

describe('sequenceForToken', () => {
    test('names a special key by its byte sequence, in any case', () => {
        expect(sequenceForToken('Escape')).toBe('\x1b');
        expect(sequenceForToken('ArrowUp')).toBe('\x1b[A');
        expect(sequenceForToken('PageDown')).toBe('\x1b[6~');
        expect(sequenceForToken('Space')).toBe(' ');
    });

    test('an unlisted token sends itself', () => {
        expect(sequenceForToken('q')).toBe('q');
        expect(sequenceForToken('F1')).toBe('F1');
    });
});

describe('shortcutSequence', () => {
    test('maps bridge names and arrow aliases alike', () => {
        expect(shortcutSequence('enter')).toBe('\r');
        expect(shortcutSequence('up')).toBe('\x1b[A');
        expect(shortcutSequence('left')).toBe('\x1b[D');
        expect(shortcutSequence('home')).toBe('\x1b[H');
    });

    test('answers undefined for names that are not keys', () => {
        expect(shortcutSequence('ctrl+c')).toBeUndefined();
        expect(shortcutSequence('alt+x')).toBeUndefined();
    });
});

describe('controlCharacter', () => {
    test('maps a letter to its control code, case-insensitively', () => {
        expect(controlCharacter('c')).toBe('\x03');
        expect(controlCharacter('C')).toBe('\x03');
        expect(controlCharacter('m')).toBe('\r');
    });
});

describe('applicationCursorSequence', () => {
    test('rewrites bare CSI cursor and seek keys to SS3', () => {
        expect(applicationCursorSequence('\x1b[A')).toBe('\x1bOA');
        expect(applicationCursorSequence('\x1b[F')).toBe('\x1bOF');
    });

    test('leaves every other sequence untouched', () => {
        expect(applicationCursorSequence('\x1b[5~')).toBe('\x1b[5~');
        expect(applicationCursorSequence('hello')).toBe('hello');
    });
});
