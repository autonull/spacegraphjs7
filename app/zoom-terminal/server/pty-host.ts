/**
 * PTY host: the loopback WebSocket + HTTP front of the session registry
 * (`server/sessions.ts`). It owns no shell, mirror or push loop itself: it
 * authenticates the origin (or a sidecar token), parses one client message
 * and forwards it to the socket's connection.
 *
 * Dev tool: binds 127.0.0.1 by default. Whoever can reach this port can run
 * commands as the user who launched it. A sidecar that binds beyond loopback
 * must set `ZOOM_TERMINAL_PTY_TOKEN`: the token then gates the WebSocket
 * handshake and health/stats. Never expose an un-tokenized port.
 *
 * Protocol: see `src/pty-protocol.ts`.
 */
import { createServer } from 'node:http';
import { hostname, networkInterfaces } from 'node:os';
import { WebSocketServer, type WebSocket } from 'ws';
import { localHosts, localOrigin } from './origin';
import { bearerToken, handshakeToken } from './session-rules';
import { createSessions, SHELL, type SessionClient } from './sessions';
import type { PtyClientMessage, PtyGrid, PtyHostMessage } from '../src/pty-protocol';

const PORT = Number(process.env.ZOOM_TERMINAL_PTY_PORT ?? 5190);
/** Loopback by default: a sidecar opts into binding beyond it. */
const HOST = process.env.ZOOM_TERMINAL_PTY_HOST ?? '127.0.0.1';
/** A sidecar token: when set, every handshake and health request must present it. */
const TOKEN = process.env.ZOOM_TERMINAL_PTY_TOKEN?.trim() || undefined;

const sessions = createSessions();

/** The token an HTTP request presents, once the header is normalized. */
const presentedToken = (value: string | string[] | undefined): string | undefined =>
    bearerToken(Array.isArray(value) ? value[0] : value);

const authorized = (authorization: string | string[] | undefined): boolean =>
    !TOKEN || presentedToken(authorization) === TOKEN;

const http = createServer((req, res) => {
    if (TOKEN) {
        // A token-protected sidecar accepts its page's origin, so the health
        // probe can cross ports; no token means same-origin only.
        res.setHeader('access-control-allow-origin', req.headers.origin ?? '*');
        res.setHeader('access-control-allow-headers', 'authorization');
        res.setHeader('access-control-allow-methods', 'GET, OPTIONS');
    }
    if (req.method === 'OPTIONS') {
        res.writeHead(TOKEN ? 204 : 404);
        res.end();
        return;
    }
    if (!authorized(req.headers.authorization)) {
        res.writeHead(401, { 'www-authenticate': 'Bearer' });
        res.end();
        return;
    }
    if (req.url === '/pty-health') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: true, shell: SHELL }));
        return;
    }
    if (req.url === '/pty-stats') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(sessions.stats()));
        return;
    }
    res.writeHead(404);
    res.end();
});

// Browsers always send an Origin on WebSocket handshakes: only this dev
// machine's own pages may open a shell — loopback, its LAN and tailnet
// addresses, and its own name, because a remote browser loads the app at
// one of those. Any other site is refused (a page can dial
// `ws://127.0.0.1` from anywhere). Non-browser clients send no origin and
// are local processes already; the port never leaves loopback.
const LOCAL_HOSTS = localHosts(hostname(), networkInterfaces());

const wss = new WebSocketServer({
    server: http,
    path: '/pty',
    verifyClient: ({
        origin,
        req,
    }: {
        readonly origin?: string;
        readonly req: { headers: Record<string, string | string[] | undefined> };
    }) => {
        // A token is the capability: it authenticates a sidecar or a remote
        // browser whatever its origin. Without one, this machine's own pages
        // are the only allowed origins.
        if (TOKEN) {
            const offered = req.headers['sec-websocket-protocol'];
            return handshakeToken(Array.isArray(offered) ? offered[0] : offered) === TOKEN;
        }
        return localOrigin(origin, LOCAL_HOSTS);
    },
});

const gridOf = (msg: PtyGrid): PtyGrid => ({ cols: msg.cols, rows: msg.rows });

wss.on('connection', (ws: WebSocket) => {
    const client: SessionClient = {
        send: (message: PtyHostMessage) => {
            if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
        },
        close: () => ws.close(),
    };
    const connection = sessions.connect(client);

    ws.on('message', (raw) => {
        let msg: PtyClientMessage;
        try {
            msg = JSON.parse(String(raw)) as PtyClientMessage;
        } catch {
            return;
        }
        switch (msg.type) {
            case 'spawn':
                connection.spawn(msg);
                return;
            case 'attach':
                if (typeof msg.sessionId === 'string')
                    connection.attach(msg.sessionId, gridOf(msg));
                return;
            case 'input':
                connection.input(msg.data ?? '');
                return;
            case 'resize':
                connection.resize(gridOf(msg));
                return;
            case 'scroll':
                connection.scroll(msg.delta ?? 0);
                return;
            case 'bottom':
                connection.bottom();
                return;
            case 'history':
                connection.history();
                return;
            case 'detach':
                connection.detach();
                return;
            case 'kill':
                connection.kill();
                return;
            default:
                return;
        }
    });

    // The socket owns nothing: losing it detaches the session, and the
    // registry keeps the shell for the reattach TTL.
    ws.on('close', () => connection.close());
    ws.on('error', () => connection.close());
});

http.listen(PORT, HOST, () => {
    console.log(
        `zoom-terminal pty host on http://${HOST}:${PORT} (shell: ${SHELL}${
            TOKEN ? ', token required' : ''
        })`,
    );
});
