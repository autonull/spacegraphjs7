import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SessionDirError, validateSessionDir } from '../scripts/session';

const dirs: string[] = [];
const tempDir = (): string => {
    const dir = mkdtempSync(join(tmpdir(), 'pi-durable-session-'));
    dirs.push(dir);
    return dir;
};

afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('session directory validation', () => {
    it('accepts a directory with JSONL conversation files', async () => {
        const dir = tempDir();
        writeFileSync(join(dir, 'main.jsonl'), '');
        writeFileSync(join(dir, 'notes.txt'), '');
        await expect(validateSessionDir(dir)).resolves.toEqual({
            directory: dir,
            conversations: ['main.jsonl'],
        });
    });

    it('rejects missing paths, files and directories without JSONL', async () => {
        const dir = tempDir();
        await expect(validateSessionDir(join(dir, 'absent'))).rejects.toMatchObject({
            code: 'missing',
        });
        const file = join(dir, 'file');
        writeFileSync(file, '');
        await expect(validateSessionDir(file)).rejects.toMatchObject({ code: 'not-directory' });
        await expect(validateSessionDir(dir)).rejects.toMatchObject({ code: 'no-jsonl' });
    });

    it('throws a typed error', async () => {
        await expect(validateSessionDir(tempDir())).rejects.toBeInstanceOf(SessionDirError);
    });
});
