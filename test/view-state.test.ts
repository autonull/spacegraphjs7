// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
    formatViewCenter,
    parseViewCenter,
    VIEW_STATE_VERSION,
    viewStateCodec,
    type ViewStateRecord,
} from '../src/view-state';

type HostState = {
    readonly title: string;
    readonly tags?: readonly string[];
};

const flatten = (state: HostState): ViewStateRecord => ({
    version: VIEW_STATE_VERSION,
    view: state.title,
    band: 'execution',
    focus: 'turn-3',
    zoom: 1.25,
    ...state,
});

const parse = (record: ViewStateRecord): HostState | undefined =>
    typeof record.title === 'string'
        ? {
              title: record.title,
              ...(record.tags ? { tags: record.tags as readonly string[] } : {}),
          }
        : undefined;

const json = viewStateCodec<HostState>({ format: 'json', flatten, parse });
const compact = viewStateCodec<HostState>({
    format: 'compact',
    flatten,
    parse,
    keys: ['version', 'view', 'band', 'focus', 'zoom', 'title', 'tags'],
});

describe('view-state codecs', () => {
    it('round-trips host fields through both URL formats', () => {
        const state: HostState = { title: 'map' };
        for (const codec of [json, compact]) {
            expect(codec.decode(codec.encode(state))).toEqual(state);
        }
        const nested: HostState = { title: 'map', tags: ['a', 'b'] };
        expect(json.decode(json.encode(nested))).toEqual(nested);
    });

    it('round-trips an empty textual field instead of rejecting the link', () => {
        expect(compact.decode(compact.encode({ title: '' }))).toEqual({ title: '' });
        expect(compact.decode(btoa('title=&version=1'))).toEqual({ title: '' });
    });

    it('normalises the version for legacy records without one', () => {
        const legacy = json.decode(encodeURIComponent(JSON.stringify({ title: 'map' })));
        expect(legacy).toEqual({ title: 'map' });
    });

    it('rejects invalid shared fields in both formats', () => {
        expect(
            json.decode(encodeURIComponent(JSON.stringify({ title: 'map', version: 2 }))),
        ).toBeUndefined();
        expect(
            json.decode(encodeURIComponent(JSON.stringify({ title: 'map', focus: 3 }))),
        ).toBeUndefined();
        expect(json.decode('not-json')).toBeUndefined();
        expect(compact.decode(btoa('secret=1'))).toBeUndefined();
        expect(compact.decode('not-base64!!')).toBeUndefined();
        expect(compact.decode(btoa('zoom=NaN'))).toBeUndefined();
    });

    it('refuses to encode a host projection with an invalid shared field', () => {
        const broken = viewStateCodec<HostState>({
            format: 'json',
            parse,
            flatten: (state) => ({ ...flatten(state), zoom: Number.NaN }),
        });
        expect(() => broken.encode({ title: 'map' })).toThrow(/invalid shared field/);
    });

    it('keeps unknown keys out of the compact allowlist', () => {
        expect(compact.decode(btoa('title=map&secret=1'))).toBeUndefined();
    });
});

type FractalCamera = { readonly zoom: number; readonly center: readonly [number, number, number] };

const cameraFlatten = (camera: FractalCamera): ViewStateRecord => ({
    version: VIEW_STATE_VERSION,
    fzoom: camera.zoom,
    fcenter: formatViewCenter(camera.center),
});

const cameraParse = (record: ViewStateRecord): FractalCamera | undefined => {
    const zoom = record.fzoom;
    const center = parseViewCenter(record.fcenter);
    return typeof zoom === 'number' && center ? { zoom, center } : undefined;
};

const cameraJSON = viewStateCodec<FractalCamera>({
    format: 'json',
    flatten: cameraFlatten,
    parse: cameraParse,
});
const cameraCompact = viewStateCodec<FractalCamera>({
    format: 'compact',
    keys: ['version', 'fzoom', 'fcenter'],
    flatten: cameraFlatten,
    parse: cameraParse,
});

describe('fractal camera view state', () => {
    it('formats and parses the one centre encoding', () => {
        expect(formatViewCenter([1, -2, 3])).toBe('1,-2,3');
        expect(parseViewCenter('1,-2,3')).toEqual([1, -2, 3]);
        for (const bad of ['1,2', '1,,3', 'a,2,3', '1,2,3,4', undefined, 0])
            expect(parseViewCenter(bad)).toBeUndefined();
    });

    it('round-trips zoom and centre through both codec formats', () => {
        const camera: FractalCamera = { zoom: 0.5, center: [12.5, -3, 0] };
        for (const codec of [cameraJSON, cameraCompact])
            expect(codec.decode(codec.encode(camera))).toEqual(camera);
    });

    it('rejects invalid shared camera fields', () => {
        expect(cameraCompact.decode(btoa('fzoom=NaN&fcenter=1,2,3'))).toBeUndefined();
        expect(cameraCompact.decode(btoa('fzoom=1&fcenter=1,,3'))).toBeUndefined();
        expect(
            cameraJSON.decode(encodeURIComponent(JSON.stringify({ fzoom: 1, fcenter: 'x,y,z' }))),
        ).toBeUndefined();
    });
});
