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

/**
 * The working directory in an OSC 7 payload (`file://<host><path>`, which
 * prompts with shell integration emit), or undefined when the payload
 * carries no usable path.
 */
export const cwdFromOsc7 = (data: string): string | undefined => {
    if (!data.startsWith('file://')) return undefined;
    const slash = data.indexOf('/', 'file://'.length);
    if (slash < 0) return undefined;
    try {
        return decodeURIComponent(data.slice(slash)) || undefined;
    } catch {
        // A malformed escape is not a path: the caller keeps its last cwd.
        return undefined;
    }
};

/** The token a WebSocket handshake offers after `zt`, when any. */
export const handshakeToken = (protocols: string | undefined): string | undefined => {
    const parts = protocols?.split(',').map((part) => part.trim()) ?? [];
    return parts[0] === 'zt' ? parts[1] : undefined;
};

/** The bearer token an HTTP request presents, when it presents one. */
export const bearerToken = (authorization: string | undefined): string | undefined =>
    authorization?.startsWith('Bearer ') ? authorization.slice('Bearer '.length).trim() : undefined;
