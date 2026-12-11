import { createTestApp, Input, ScrollArea, split } from 'tui';
import { terminalTuiPaste } from 'spacegraphjs/terminal';
import type { ScreenCause, TermSession } from './session';

/**
 * A shell as a headless `tui` app: ScrollArea of lines + Input prompt, the
 * hybrid-terminal.ts shape grown into a small deterministic shell with a
 * virtual filesystem and host-ticked background jobs. The host mutates
 * `state` (submit/jobs) and re-projects through the bridge.
 */
export type ShellJob = {
    readonly kind: 'queue' | 'worker';
    readonly everyMs: number;
    queue: readonly string[];
    nextAt: number;
    beats: number;
};

export type ShellState = {
    cwd: string;
    draft: string;
    lines: string[];
    dirs: Map<string, string[]>;
    files: Map<string, string>;
    history: string[];
    job: ShellJob | undefined;
    exited: boolean;
    /** First output row in view; undefined follows the newest row. */
    scroll: number | undefined;
    /** A scroll moved the view since the last tick. */
    redraw: boolean;
};

export type ShellHandle = TermSession & {
    readonly state: ShellState;
};

const HOME = '/home/dev';

const seedFs = (): Pick<ShellState, 'dirs' | 'files'> => ({
    dirs: new Map([
        ['/', ['home/']],
        ['/home', ['dev/']],
        [HOME, ['README.md', 'notes.txt', 'package.json', 'src/', 'logs/']],
        [`${HOME}/src`, ['main.ts', 'shell.ts']],
        [`${HOME}/logs`, ['build.log']],
    ]),
    files: new Map([
        [
            `${HOME}/README.md`,
            [
                '# zoom-terminal',
                '',
                'Every shell is a window in one zoomable space.',
                'Hover a window: amber head moves it, green corner resizes it.',
                'Click inside to type; Esc releases the keyboard to the camera.',
                'Double-click dives the camera into that window.',
            ].join('\n'),
        ],
        [
            `${HOME}/notes.txt`,
            [
                '- watch the logs terminal: its worker heartbeats glow here',
                '- try: build, top, worker',
            ].join('\n'),
        ],
        [`${HOME}/package.json`, '{\n  "name": "zoom-terminal",\n  "private": true\n}'],
        [`${HOME}/src/main.ts`, "// entry\nconsole.log('zoom');"],
        [`${HOME}/src/shell.ts`, '// shell app lives in src/shell-app.ts'],
        [`${HOME}/logs/build.log`, 'last build: ok (2.1s)'],
    ]),
});

const shortCwd = (cwd: string): string =>
    cwd === HOME ? '~' : cwd.startsWith(`${HOME}/`) ? `~${cwd.slice(HOME.length)}` : cwd;

const BUILD_LINES: readonly string[] = [
    '$ make',
    '  lint      ok',
    '  typecheck ok',
    '  compile   src/main.ts → dist',
    '  compile   src/shell-app.ts → dist',
    '  bundle    412 kB',
    '✓ build complete in 2.1s',
];

const TOP_LINES: readonly string[] = [
    '    PID %CPU %MEM COMMAND',
    '  1012 38.0  4.1 shell',
    '  1044 12.5  2.0 tui-host',
    '   991  3.2  0.8 kernel',
    '  1057  0.4  0.3 zoom-agent',
    'top: sample complete — try `worker` for a live one',
];

export const createShellApp = (
    key: string,
    columns: number,
    rows: number,
    opts: {
        readonly boot?: readonly string[];
        readonly onExit?: () => void;
        readonly worker?: boolean;
    } = {},
): ShellHandle => {
    const state: ShellState = {
        cwd: HOME,
        draft: '',
        lines: [...(opts.boot ?? [])],
        ...seedFs(),
        history: [],
        job: undefined,
        exited: false,
        scroll: undefined,
        redraw: false,
    };
    const screenListeners = new Set<(cause: ScreenCause) => void>();
    // The scroll view reads its lines by identity: a push replaces the array.
    const push = (...lines: readonly string[]): void => {
        state.lines = [...state.lines, ...lines];
        for (const listener of screenListeners) listener('output');
    };
    /** First visible row at the newest line: the viewport is `rows - 1`
     * (the last row is the prompt), so the newest line stays in view. */
    const endOffset = (): number => Math.max(0, state.lines.length - (rows - 1));
    const atOffset = (): number => state.scroll ?? endOffset();
    const scrollTo = (offset: number): void => {
        const end = endOffset();
        const next = Math.min(end, Math.max(0, offset));
        state.scroll = next >= end ? undefined : next;
        state.redraw = true;
    };
    const startJob = (
        kind: ShellJob['kind'],
        queue: readonly string[],
        everyMs: number,
    ): void => {
        state.job = { kind, queue, everyMs, nextAt: Date.now() + everyMs, beats: 0 };
    };
    const startQueue = (lines: readonly string[], everyMs = 320): void =>
        startJob('queue', lines, everyMs);
    const startWorker = (): void => startJob('worker', [], 2000);
    if (opts.worker) startWorker();

    /** Absolute path with `.`/`..` resolved against the cwd (or `~`). */
    const resolvePath = (arg: string): string => {
        const joined = arg === '~' || arg.startsWith('~/')
            ? HOME + arg.slice(1)
            : arg.startsWith('/')
              ? arg
              : `${state.cwd}/${arg}`;
        const parts: string[] = [];
        for (const seg of joined.split('/')) {
            if (seg === '' || seg === '.') continue;
            if (seg === '..') parts.pop();
            else parts.push(seg);
        }
        return `/${parts.join('/')}`;
    };
    const resolveDir = (arg: string): string | undefined => {
        const path = resolvePath(arg);
        return state.dirs.has(path) ? path : undefined;
    };
    const parentAndName = (path: string): { parent: string; name: string } => ({
        parent: path.slice(0, path.lastIndexOf('/')) || '/',
        name: path.slice(path.lastIndexOf('/') + 1),
    });
    /** List `entry` in `parent` once; false when the parent directory is missing. */
    const linkEntry = (parent: string, entry: string): boolean => {
        const entries = state.dirs.get(parent);
        if (!entries) return false;
        if (!entries.includes(entry)) entries.push(entry);
        return true;
    };

    /** Draws the next frame now: a command's output must show before the host reads it. */
    const run = (raw: string): void => {
        const line = raw.trim();
        push(`$ ${line}`);
        if (!line) return;
        state.history.push(line);
        const [cmd = '', ...args] = line.split(/\s+/);
        const arg = args.join(' ');
        switch (cmd) {
            case 'help':
                push(
                    'commands: help ls cd pwd echo clear date whoami cat grep mkdir touch seq history',
                    '         build top worker stop exit',
                    'worker streams heartbeat lines until `stop`',
                );
                return;
            case 'ls': {
                const target = arg ? resolvePath(arg) : state.cwd;
                const entries = state.dirs.get(target);
                if (entries) push(entries.join('  ') || '(empty)');
                else if (state.files.has(target)) push(target.split('/').pop() ?? target);
                else push(`ls: no such path: ${arg}`);
                return;
            }
            case 'cd': {
                const target = resolveDir(arg || '~');
                if (target) state.cwd = target;
                else push(`cd: no such directory: ${arg}`);
                return;
            }
            case 'pwd':
                push(state.cwd);
                return;
            case 'echo':
                push(arg);
                return;
            case 'clear':
                state.lines = [];
                return;
            case 'date':
                push(new Date().toString());
                return;
            case 'whoami':
                push('dev');
                return;
            case 'cat': {
                const body = state.files.get(resolvePath(arg));
                push(...(body === undefined ? [`cat: ${arg}: no such file`] : body.split('\n')));
                return;
            }
            case 'grep': {
                const [pattern = '', ...rest] = args;
                const file = rest.join(' ');
                if (!pattern || !file) return push('grep: usage: grep PATTERN FILE');
                const body = state.files.get(resolvePath(file));
                if (body === undefined) return push(`grep: ${file}: no such file`);
                const hits = body.split('\n').filter((entry) => entry.includes(pattern));
                push(...(hits.length ? hits : ['(no matches)']));
                return;
            }
            case 'mkdir': {
                if (!arg) return push('mkdir: usage: mkdir NAME');
                const path = resolvePath(arg);
                const { parent, name } = parentAndName(path);
                if (!linkEntry(parent, `${name}/`)) return push(`mkdir: no such directory: ${arg}`);
                state.dirs.set(path, []);
                push(`mkdir ${arg}`);
                return;
            }
            case 'touch': {
                if (!arg) return push('touch: usage: touch NAME');
                const path = resolvePath(arg);
                const { parent, name } = parentAndName(path);
                if (!state.files.has(path)) state.files.set(path, '');
                linkEntry(parent, name);
                push(`touch ${arg}`);
                return;
            }
            case 'history':
                push(...state.history.map((entry, i) => `  ${i + 1}  ${entry}`));
                return;
            case 'seq': {
                const [from, to] = arg
                    .split(/\s+/)
                    .filter(Boolean)
                    .map(Number)
                    .filter((value) => Number.isFinite(value));
                const start = to === undefined ? 1 : from!;
                const end = to === undefined ? (from ?? 10) : to;
                const count = Math.min(200, Math.max(1, end - start + 1));
                push(...Array.from({ length: count }, (_, i) => String(start + i)));
                return;
            }
            case 'build':
                startQueue(BUILD_LINES);
                return;
            case 'top':
                startQueue(TOP_LINES, 420);
                return;
            case 'worker':
                startWorker();
                push('[worker] started — `stop` ends it');
                return;
            case 'stop':
                state.job = undefined;
                push('[worker] stopped');
                return;
            case 'exit':
                state.exited = true;
                push('logout');
                opts.onExit?.();
                for (const listener of screenListeners) listener('exit');
                return;
            default:
                push(`shell: command not found: ${cmd} — try \`help\``);
        }
        settle();
    };

    const testApp = createTestApp({
        columns,
        rows,
        mouse: true,
        view: (frame) => {
            const [body, entry] = split(frame.rect, 'rows', [-1, 1]);
            if (!body || !entry) return;
            Input.Root(
                frame,
                {
                    id: `${key}-input`,
                    label: shortCwd(state.cwd),
                    value: state.draft,
                    placeholder: 'type a command — help',
                    onValueChange: (value: string) => {
                        state.draft = value;
                    },
                    onSubmit: (value: string) => {
                        const command = value;
                        state.draft = '';
                        run(command);
                    },
                },
                (root) => Input.Field(root, entry),
            );
            ScrollArea.Root(
                frame,
                {
                    id: `${key}-log`,
                    label: `${key} output`,
                    lines: state.lines,
                    // The view is the host's: the wheel scrolls this window's
                    // own output, exactly as a real shell's scrollback does.
                    offset: atOffset(),
                },
                (area) => ScrollArea.Viewport(area, body),
            );
        },
    });

    const settle = (): void => testApp.settle();

    return {
        app: testApp,
        state,
        tick: (now) => {
            const job = state.job;
            if (!job || now < job.nextAt) return false;
            if (job.kind === 'queue') {
                const [first, ...rest] = job.queue;
                if (first === undefined) {
                    state.job = undefined;
                    return false;
                }
                // Last queued line leaves the job idle at the prompt.
                job.queue = rest;
                job.nextAt = now + job.everyMs;
                if (!rest.length) state.job = undefined;
                push(first);
                return true;
            }
            job.beats += 1;
            job.nextAt = now + job.everyMs;
            push(`[worker] heartbeat #${job.beats}`);
            return true;
        },
        redrawn: () => {
            const redrawn = state.redraw;
            state.redraw = false;
            return redrawn;
        },
        busy: () => state.job !== undefined,
        exited: () => state.exited,
        wheel: (_x, _y, direction, lines) => {
            // Scrolling up goes back through the output: a smaller offset.
            scrollTo(atOffset() + (direction === 'up' ? -lines : lines));
            return true;
        },
        scroll: (delta) => scrollTo(atOffset() - delta),
        history: () => ({ offset: endOffset() - atOffset(), total: endOffset() }),
        follow: () => scrollTo(endOffset()),
        historyLines: () => state.lines,
        viewTop: () => atOffset(),
        dispose: () => undefined,
        onScreen: (listener: (cause: ScreenCause) => void) => {
            screenListeners.add(listener);
        },
        cwd: () => state.cwd,
        // The simulated shell is a TUI app mounted with `mouse: true`: it takes
        // the pointer the way a real full-screen program does.
        tracksMouse: () => true,
        paste: (text) => terminalTuiPaste(text),
        snapshotState: () => ({ cwd: state.cwd, lines: state.lines.slice(-160) }),
        restore: (saved) => {
            if (saved.cwd && state.dirs.has(saved.cwd)) state.cwd = saved.cwd;
            if (saved.lines?.length) state.lines = [...saved.lines];
            // Restored lines must reach the screen without waiting for a
            // keystroke: settle() alone is dirty-gated and nothing marked
            // the loop dirty, so force the draw first.
            state.redraw = true;
            testApp.frame.redraw();
            settle();
            for (const listener of screenListeners) listener('output');
            if (opts.worker && !state.job) startWorker();
        },
    };
};
