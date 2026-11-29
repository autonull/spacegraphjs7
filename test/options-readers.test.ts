// @vitest-environment node
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { SpaceGraphOptions } from '../src/types/options';

const root = resolve(import.meta.dirname, '..');
const source = resolve(root, 'src');
const declaration = readFileSync(join(source, 'types/options.ts'), 'utf8');
const body = declaration.match(/export interface SpaceGraphOptions \{([\s\S]*?)\n\}/)?.[1] ?? '';
const fields = [...body.matchAll(/^\s{4}(\w+)\?:/gm)].map((match) => match[1]);

const sourceFiles = (dir: string): string[] =>
    readdirSync(dir).flatMap((entry) => {
        const path = join(dir, entry);
        if (statSync(path).isDirectory()) return sourceFiles(path);
        return path.endsWith('.ts') && path !== join(source, 'types/options.ts')
            ? [readFileSync(path, 'utf8')]
            : [];
    });

const code = sourceFiles(source)
    .flatMap((file) => file.split('\n'))
    .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
    .join('\n');

describe('SpaceGraphOptions surface', () => {
    it('rejects unknown keys so typos are compile errors', () => {
        const options: SpaceGraphOptions = {
            // @ts-expect-error typo: the option bag has no index signature
            initialLayot: 'force',
        };
        expect(options).toBeTypeOf('object');
    });

    it('declares no option without a reader', () => {
        expect(fields.length).toBeGreaterThan(0);
        for (const field of fields) {
            expect(code, `${field} has no reader`).toMatch(new RegExp(`options\\??\\.${field}\\b`));
        }
    });
});
