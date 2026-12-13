/**
 * Where this page reaches its PTY host: the dev server's proxy by default,
 * or an explicit `?host=` sidecar (a full URL, or `host[:port]`). A
 * `?token=` travels in the WebSocket handshake and in the health/stats
 * request, so a sidecar can leave loopback without being open to any page.
 */

export type PtyEndpoint = {
    /** The health/stats base: empty for the same origin, so the proxy answers. */
    readonly http: string;
    /** The WebSocket URL for the host's `/pty` path. */
    readonly ws: string;
    /** The launch token, when the URL carries one. */
    readonly token?: string;
};

/** The subprotocol carrying the token: `zt`, then the token itself. */
export const PTY_PROTOCOL = 'zt';

export const ptyEndpoint = (search: string, origin: string): PtyEndpoint => {
    const params = new URLSearchParams(search);
    const token = params.get('token')?.trim() || undefined;
    const host = params.get('host')?.trim();
    const url = parseHost(host, origin);
    const secure = url.protocol === 'https:' || url.protocol === 'wss:';
    const path = url.pathname.replace(/\/+$/, '');
    return {
        http: host ? `${secure ? 'https' : 'http'}://${url.host}${path}` : '',
        ws: `${secure ? 'wss' : 'ws'}://${url.host}${path}/pty`,
        ...(token ? { token } : {}),
    };
};

/** The protocol list a token-protected handshake offers (`zt` and the token). */
export const ptyProtocols = (token: string | undefined): readonly string[] =>
    token ? [PTY_PROTOCOL, token] : [PTY_PROTOCOL];

/** The Authorization header a token-protected health/stats endpoint wants. */
export const ptyAuth = (token: string | undefined): Record<string, string> | undefined =>
    token ? { authorization: `Bearer ${token}` } : undefined;

const parseHost = (host: string | undefined, origin: string): URL => {
    if (!host) return new URL(origin);
    try {
        return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(host) ? host : `http://${host}`);
    } catch {
        // A malformed `?host=` falls back to the dev proxy, matching no
        // host argument at all; the page then reports the transport it found.
        return new URL(origin);
    }
};
