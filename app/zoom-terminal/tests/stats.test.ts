import { describe, expect, test } from 'vitest';
import {
    countDockRemember,
    measureDefsDesc,
    measureProjection,
    measureSyncChrome,
    stats,
} from '../src/stats';

describe('stats', () => {
    test('counts one call per measure and resets on the next snapshot', () => {
        stats();
        measureSyncChrome(() => 1);
        measureSyncChrome(() => 2);
        measureProjection(() => 3);
        measureDefsDesc(() => 4);
        countDockRemember();
        const first = stats();
        expect(first.syncChrome.count).toBe(2);
        expect(first.projection.count).toBe(1);
        expect(first.defsDesc.count).toBe(1);
        expect(first.dockRemember.count).toBe(1);
        const second = stats();
        expect(second.syncChrome.count).toBe(0);
        expect(second.projection.count).toBe(0);
        expect(second.dockRemember.count).toBe(0);
    });

    test('returns the measured value untouched, even when it throws', () => {
        stats();
        expect(measureProjection(() => 'value')).toBe('value');
        expect(() =>
            measureProjection(() => {
                throw new Error('boom');
            }),
        ).toThrow('boom');
        expect(stats().projection.count).toBe(2);
    });
});
