import { describe, expect, test } from 'vitest';
import { summonQuery } from '../src/shell-pwa';

describe('summonQuery', () => {
    test('reads the palette query a shortcut carries', () => {
        expect(summonQuery('?palette=%40')).toBe('@');
        expect(summonQuery('?mode=sim&palette=%3Ffind')).toBe('?find');
        expect(summonQuery('?palette=')).toBe('');
    });

    test('a bare summon opens the empty palette and nothing else summons', () => {
        expect(summonQuery('?summon=1')).toBe('');
        expect(summonQuery('?summon')).toBe('');
        expect(summonQuery('?mode=sim')).toBeUndefined();
        expect(summonQuery('')).toBeUndefined();
    });
});
