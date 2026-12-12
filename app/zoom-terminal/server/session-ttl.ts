/** One detached session: its id and when its client left. */
export type DetachedSession = { readonly id: string; readonly detachedAt: number };

/**
 * The detached sessions to end now: every one past the TTL, and the oldest
 * while more than `max` wait. Attached sessions never appear here, and a
 * zero TTL retires every detached session on the next sweep.
 */
export const reapable = (
    detached: readonly DetachedSession[],
    now: number,
    ttl: number,
    max: number,
): string[] => {
    const sorted = [...detached].sort((a, b) => a.detachedAt - b.detachedAt);
    const expired = sorted.filter((session) => now - session.detachedAt >= ttl);
    const waiting = sorted.filter((session) => now - session.detachedAt < ttl);
    const overflow = waiting.slice(0, Math.max(0, waiting.length - Math.max(0, max)));
    return [...expired, ...overflow].map((session) => session.id);
};
