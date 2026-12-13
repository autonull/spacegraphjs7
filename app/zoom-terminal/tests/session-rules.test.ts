import { describe, expect, it } from 'vitest';
import { bearerToken, cwdFromOsc7, handshakeToken, reapable } from '../server/session-rules';

const TTL = 60_000;
const MAX = 8;
const now = 1_000_000;

describe('reapable', () => {
    it('retires a detached session past the TTL and keeps a fresh one', () => {
        expect(
            reapable(
                [
                    { id: 'fresh', detachedAt: now - 10_000 },
                    { id: 'stale', detachedAt: now - TTL },
                ],
                now,
                TTL,
                MAX,
            ),
        ).toEqual(['stale']);
    });

    it('retires the oldest while more than the cap wait', () => {
        const detached = Array.from({ length: 10 }, (_, index) => ({
            id: `s${index}`,
            detachedAt: now - index * 1_000,
        }));
        expect(reapable(detached, now, TTL, MAX)).toEqual(['s9', 's8']);
    });

    it('retires every detached session at a zero TTL', () => {
        expect(
            reapable(
                [
                    { id: 'a', detachedAt: now },
                    { id: 'b', detachedAt: now - 1 },
                ],
                now,
                0,
                MAX,
            ),
        ).toEqual(['b', 'a']);
    });
});

describe('handshakeToken', () => {
    it('reads the token offered after zt', () => {
        expect(handshakeToken('zt,abc')).toBe('abc');
        expect(handshakeToken(' zt , abc ')).toBe('abc');
    });

    it('rejects a list without zt or without a token', () => {
        expect(handshakeToken(undefined)).toBeUndefined();
        expect(handshakeToken('zt')).toBeUndefined();
        expect(handshakeToken('abc,zt')).toBeUndefined();
    });
});

describe('bearerToken', () => {
    it('reads a bearer header', () => {
        expect(bearerToken('Bearer abc')).toBe('abc');
    });

    it('rejects another scheme or none', () => {
        expect(bearerToken(undefined)).toBeUndefined();
        expect(bearerToken('Basic abc')).toBeUndefined();
    });
});

describe('cwdFromOsc7', () => {
    it('reads the path a shell-integration prompt reports', () => {
        expect(cwdFromOsc7('file://xyz/home/me/src')).toBe('/home/me/src');
        expect(cwdFromOsc7('file://xyz/home/me/my%20dir')).toBe('/home/me/my dir');
        expect(cwdFromOsc7('file://xyz/')).toBe('/');
    });

    it('rejects a payload without a usable path', () => {
        expect(cwdFromOsc7('file://xyz')).toBeUndefined();
        expect(cwdFromOsc7('not a directory report')).toBeUndefined();
        expect(cwdFromOsc7('file://xyz/%E0%A4%A')).toBeUndefined();
    });
});
