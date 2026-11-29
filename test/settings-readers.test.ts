import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(import.meta.dirname, '..');
const source = readFileSync(resolve(root, 'app/demo/explorer.ts'), 'utf8');
const block = source.match(/const SETTINGS_READERS = \[([\s\S]*?)\] as const/)?.[1] ?? '';
const readers = [...block.matchAll(/'([^']+)'/g)].map((match) => match[1]!);

describe('demo settings readers', () => {
    it('lists only axes the host actually reads', () => {
        expect(readers.length).toBeGreaterThan(0);
        for (const id of readers)
            expect(source).toMatch(new RegExp(`\\.get\\('${id}'\\)`));
    });
});
