import { describe, expect, it } from 'vitest';
import { reapable } from '../server/session-ttl';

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
