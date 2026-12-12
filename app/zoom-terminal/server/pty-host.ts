/**
 * PTY host: the loopback WebSocket + HTTP front of the session registry
 * (`server/sessions.ts`). It owns no shell, mirror or push loop itself: it
 * authenticates the origin, parses one client message and forwards it to the
 * socket's connection.
 *
 * Dev tool: binds 127.0.0.1 only. Whoever can reach this port can run commands
 * as the user who launched it — never expose it beyond localhost.
 *
 * Protocol: see `src/pty-protocol.ts`.
 */
import { createServer } from 'node:http';
import { hostname, networkInterfaces } from 'node:os';
import { WebSocketServer, type WebSocket } from 'ws';
import { localHosts, localOrigin } from './origin';
import { createSessions, SHELL, type SessionClient } from './sessions';
import type { PtyClientMessage, PtyGrid, PtyHostMessage } from '../src/pty-protocol';

const PORT = Number(process.env.ZOOM_TERMINAL_PTY_PORT ?? 5190);
const HOST = '127.0.0.1';

const sessions = createSessions();

const http = createServer((req, res) => {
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
    verifyClient: ({ origin }: { readonly origin?: string }) => localOrigin(origin, LOCAL_HOSTS),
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
    console.log(`zoom-terminal pty host on http://${HOST}:${PORT} (shell: ${SHELL})`);
});
