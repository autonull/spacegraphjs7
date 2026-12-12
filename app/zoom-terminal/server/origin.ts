import type { networkInterfaces } from 'node:os';

type Interfaces = ReturnType<typeof networkInterfaces>;

/**
 * Browser origins that may open the local PTY: loopback, this machine's own
 * name, and its LAN/tailnet addresses. A remote browser loads the app at one
 * of those addresses; every other site is refused.
 */
export const localHosts = (host: string, interfaces: Interfaces): Set<string> => {
    const hosts = new Set(['localhost', '127.0.0.1', '::1', '[::1]', host.toLowerCase()]);
    for (const entries of Object.values(interfaces))
        for (const entry of entries ?? []) {
            if (entry.internal) continue;
            hosts.add(entry.address);
            if (entry.family === 'IPv6') hosts.add(`[${entry.address}]`);
        }
    return hosts;
};

/**
 * Browsers always send an Origin on WebSocket handshakes; non-browser clients
 * send none and are already local processes. A malformed origin is refused.
 */
export const localOrigin = (origin: string | undefined, hosts: ReadonlySet<string>): boolean => {
    if (!origin) return true;
    try {
        return hosts.has(new URL(origin).hostname.toLowerCase());
    } catch {
        return false;
    }
};
