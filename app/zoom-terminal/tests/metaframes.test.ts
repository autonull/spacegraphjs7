import { describe, expect, test } from 'vitest';
import { affordanceOf } from '../src/metaframes';

describe('affordanceOf', () => {
    test('declares move and resize plates', () => {
        expect(affordanceOf({ id: 'shell:screen', areaId: 'move' })).toBe('move');
        expect(affordanceOf({ id: 'shell:screen', areaId: 'resize' })).toBe('resize');
    });

    test('frame chrome is movable, activatable over a button, absent over content', () => {
        expect(affordanceOf({ id: 'shell:frame' })).toBe('move');
        expect(affordanceOf({ id: 'shell:frame', areaId: 'close' })).toBe('activate');
        expect(affordanceOf({ id: 'shell:screen' })).toBe('select');
    });

    test('notes select and backdrop rows declare nothing', () => {
        expect(affordanceOf({ id: 'note:3' })).toBe('select');
        expect(affordanceOf({ id: 'backdrop:1' })).toBeUndefined();
        expect(affordanceOf({})).toBeUndefined();
    });
});
