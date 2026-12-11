import { spawn, type ChildProcess } from 'node:child_process';

type Command = readonly [command: string, args: readonly string[]];

/** Poll a URL until it answers with JSON that is not `{ok:false}`. */
export const waitForReady = async (
    url: string,
    timeoutMs: number,
    isStopped: () => boolean = () => false,
): Promise<boolean> => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline && !isStopped()) {
        try {
            const res = await fetch(url, { signal: AbortSignal.timeout(500) });
            if (res.ok) {
                const body = await res.json().catch(() => undefined);
                if (
                    body === undefined ||
                    (typeof body === 'object' && body !== null && body['ok'] !== false)
                )
                    return true;
            }
        } catch {
            // Not up yet: poll again.
        }
        if (Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 150));
    }
    return false;
};

export const runDev = (commands: readonly Command[]): void => {
    const children: ChildProcess[] = commands.map(([command, args]) =>
        spawn(command, args, { stdio: 'inherit', shell: process.platform === 'win32' }),
    );
    const stop = (): void => {
        for (const child of children) child.kill('SIGTERM');
        process.exit(0);
    };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
};
