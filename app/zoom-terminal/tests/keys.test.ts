import { describe, expect, test } from 'vitest';
import { sequenceForShortcut, sequenceForToken } from '../src/keys';

describe('sequenceForToken', () => {
    test('names a special key by its byte sequence, in any case', () => {
        expect(sequenceForToken('Escape')).toBe('\x1b');
        expect(sequenceForToken('ArrowUp')).toBe('\x1b[A');
        expect(sequenceForToken('PageDown')).toBe('\x1b[6~');
        expect(sequenceForToken('Space')).toBe(' ');
    });

    test('an unlisted token sends itself, and F-keys use the library table', () => {
        expect(sequenceForToken('q')).toBe('q');
        expect(sequenceForToken('F1')).toBe('\x1bOP');
    });

    test('shift takes the shifted face; ctrl takes the control code', () => {
        expect(sequenceForToken('q', { shift: true })).toBe('Q');
        expect(sequenceForToken('1', { shift: true })).toBe('!');
        expect(sequenceForToken('\\', { shift: true })).toBe('|');
        expect(sequenceForToken('[', { shift: true })).toBe('{');
        expect(sequenceForToken(';', { shift: true })).toBe(':');
        expect(sequenceForToken('`', { shift: true })).toBe('~');
        expect(sequenceForToken('c', { ctrl: true })).toBe('\x03');
        expect(sequenceForToken('Space', { ctrl: true })).toBe('\x00');
        // Ctrl wins over shift, and Shift+Tab is backtab, not a tab.
        expect(sequenceForToken('c', { ctrl: true, shift: true })).toBe('\x03');
        expect(sequenceForToken('Tab', { shift: true })).toBe('\x1b[Z');
    });

    test('alt prefixes ESC, named keys included; alt+ctrl keeps it on control chars', () => {
        expect(sequenceForToken('x', { alt: true })).toBe('\x1bx');
        expect(sequenceForToken('ArrowUp', { alt: true })).toBe('\x1b\x1b[A');
        expect(sequenceForToken('Enter', { alt: true })).toBe('\x1b\r');
        expect(sequenceForToken('c', { alt: true, ctrl: true })).toBe('\x1b\x03');
    });
});

describe('sequenceForShortcut', () => {
    test('maps bridge names and arrow aliases alike', () => {
        expect(sequenceForShortcut('enter')).toBe('\r');
        expect(sequenceForShortcut('up')).toBe('\x1b[A');
        expect(sequenceForShortcut('left')).toBe('\x1b[D');
        expect(sequenceForShortcut('home')).toBe('\x1b[H');
        expect(sequenceForShortcut('x')).toBe('x');
    });

    test('parses ctrl/alt/shift prefixes onto the key that follows', () => {
        expect(sequenceForShortcut('ctrl+c')).toBe('\x03');
        expect(sequenceForShortcut('ctrl+shift+c')).toBe('\x03');
        expect(sequenceForShortcut('alt+up')).toBe('\x1b\x1b[A');
        expect(sequenceForShortcut('shift+tab')).toBe('\x1b[Z');
        expect(sequenceForShortcut('shift+a')).toBe('A');
    });
});
