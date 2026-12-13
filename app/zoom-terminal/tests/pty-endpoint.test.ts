import { describe, expect, it } from 'vitest';
import { ptyAuth, ptyEndpoint, ptyProtocols } from '../src/pty-endpoint';

const ORIGIN = 'http://localhost:5188';

describe('ptyEndpoint', () => {
    it('uses the dev proxy and puts the token in the handshake', () => {
        expect(ptyEndpoint('?token=abc', ORIGIN)).toEqual({
            http: '',
            ws: 'ws://localhost:5188/pty',
            token: 'abc',
        });
        expect(ptyProtocols('abc')).toEqual(['zt', 'abc']);
        expect(ptyProtocols(undefined)).toEqual(['zt']);
        expect(ptyAuth('abc')).toEqual({ authorization: 'Bearer abc' });
        expect(ptyAuth(undefined)).toBeUndefined();
    });

    it('points at a sidecar host and port', () => {
        expect(ptyEndpoint('?host=127.0.0.1:5191', ORIGIN)).toEqual({
            http: 'http://127.0.0.1:5191',
            ws: 'ws://127.0.0.1:5191/pty',
        });
    });

    it('accepts a full WebSocket or HTTPS URL and keeps its path', () => {
        expect(ptyEndpoint('?host=wss://box.example/zt', ORIGIN)).toEqual({
            http: 'https://box.example/zt',
            ws: 'wss://box.example/zt/pty',
        });
        expect(ptyEndpoint('?host=https://box.example/', ORIGIN).ws).toBe('wss://box.example/pty');
    });

    it('follows the page into a secure origin', () => {
        expect(ptyEndpoint('', 'https://localhost:5188').ws).toBe('wss://localhost:5188/pty');
    });

    it('falls back to the dev proxy for a malformed host', () => {
        expect(ptyEndpoint('?host=::bad::', ORIGIN)).toEqual({
            http: 'http://localhost:5188',
            ws: 'ws://localhost:5188/pty',
        });
    });
});
