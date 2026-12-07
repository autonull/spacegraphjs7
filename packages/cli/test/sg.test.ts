import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';

// Smoke coverage for the `sg` bin: help text and the no-patch `fix` path both exit 0.
// Run via `pnpm --filter @spacegraphjs/cli test` (builds dist first).
const bin = new URL('../dist/bin/sg.js', import.meta.url).pathname;

describe('sg CLI smoke', () => {
    it('prints help and exits 0', () => {
        const out = execFileSync('node', [bin, '--help'], { encoding: 'utf8' });
        assert.match(out, /SpaceGraphJS Vision patch reviewer/);
        assert.match(out, /fix/);
    });

    it('sg fix on a repo without a patch verifies integrity', () => {
        const cwd = mkdtempSync(join(tmpdir(), 'sg-smoke-'));
        const out = execFileSync('node', [bin, 'fix', '--dry-run'], { cwd, encoding: 'utf8' });
        assert.match(out, /Visual integrity verified/);
    });
});
