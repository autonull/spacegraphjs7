import { beforeEach, describe, expect, test } from 'vitest';
import { zoomBand } from '../src/page-sink';
import { dropView, permalinkOf, viewAt } from '../src/permalink';

const searchOf = (link: string): string => new URL(link).search;

describe('permalink', () => {
    beforeEach(() => history.replaceState(null, '', '/?mode=sim&workspace=two'));

    test('round-trips a view and drops the stale workspace param', () => {
        const link = permalinkOf({ slug: 'two', zoom: 1.5, center: [120, -40, 0], focus: 'shell' });
        expect(link).not.toContain('workspace=');
        expect(link).toContain('mode=sim');
        expect(viewAt(searchOf(link))).toEqual({
            slug: 'two',
            zoom: 1.5,
            center: [120, -40, 0],
            focus: 'shell',
        });
        expect(viewAt(searchOf(permalinkOf({ slug: 'two', zoom: 1, center: [0, 0, 0] })))).toEqual({
            slug: 'two',
            zoom: 1,
            center: [0, 0, 0],
        });
    });

    test('the band follows the zoom', () => {
        expect(zoomBand(0.2)).toBe('dot');
        expect(zoomBand(0.36)).toBe('glyph');
        expect(zoomBand(1)).toBe('card');
    });

    test('a missing, corrupt or future link is no view', () => {
        expect(viewAt('')).toBeUndefined();
        expect(viewAt('?at=')).toBeUndefined();
        expect(viewAt('?at=nonsense')).toBeUndefined();
        // The library owns the version: a future one is refused whole.
        const future = encodeURIComponent(btoa('version=2&layout=two&zoom=1&fcenter=0,0,0'));
        expect(viewAt(`?at=${future}`)).toBeUndefined();
    });

    test('a hand-edited camera is clamped and a switch drops the link', () => {
        const link = permalinkOf({ slug: 'two', zoom: 999, center: [0, 0, 0] });
        expect(viewAt(searchOf(link))).toMatchObject({ zoom: 8 });

        const url = new URL(link);
        history.replaceState(null, '', `${url.pathname}${url.search}`);
        dropView();
        expect(location.search).toBe('?mode=sim');
    });
});
