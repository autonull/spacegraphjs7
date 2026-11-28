import { readdir, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export type SessionDirCode = 'missing' | 'not-directory' | 'no-jsonl';

export class SessionDirError extends Error {
    constructor(
        readonly code: SessionDirCode,
        readonly directory: string,
    ) {
        super(`${code}: ${directory}`);
        this.name = 'SessionDirError';
    }
}

export type SessionDir = {
    readonly directory: string;
    readonly conversations: readonly string[];
};

export async function validateSessionDir(input: string): Promise<SessionDir> {
    const directory = resolve(input);
    const info = await stat(directory).catch(() => undefined);
    if (!info) throw new SessionDirError('missing', directory);
    if (!info.isDirectory()) throw new SessionDirError('not-directory', directory);
    const conversations = (await readdir(directory))
        .filter((entry) => entry.endsWith('.jsonl'))
        .sort();
    if (!conversations.length) throw new SessionDirError('no-jsonl', directory);
    return { directory, conversations };
}

export function sessionCommands(directory: string): string {
    const dir = JSON.stringify(directory);
    const ports = 'PI_DURABLE_WEB_PORT=5196 PI_DURABLE_SERVER_PORT=8971';
    return [
        'Writable (faux browsing):',
        `  PI_DURABLE_DIR=${dir} PI_DURABLE_PROVIDER=faux \\`,
        `  ${ports} pnpm --filter pi-durable dev`,
        'Read-only observer:',
        `  PI_DURABLE_DIR=${dir} PI_DURABLE_OBSERVER=1 \\`,
        `  ${ports} pnpm --filter pi-durable dev`,
        'Add PI_DURABLE_ORCH=1 for task routes; use openai/local instead of faux for live prompts.',
    ].join('\n');
}

const main = async (): Promise<void> => {
    const input = process.argv[2];
    if (!input) {
        console.error('usage: pnpm --filter pi-durable session <session-directory>');
        process.exitCode = 1;
        return;
    }
    let session: SessionDir;
    try {
        session = await validateSessionDir(input);
    } catch (error) {
        if (!(error instanceof SessionDirError)) throw error;
        console.error(`Invalid session directory (${error.code}): ${error.directory}`);
        process.exitCode = 1;
        return;
    }
    console.log(`Session directory: ${session.directory}`);
    console.log(`JSONL files: ${session.conversations.join(', ')}`);
    console.log(sessionCommands(session.directory));
};

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
    await main();
