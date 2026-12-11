import { describe, expect, test } from 'vitest';
import {
    HOME,
    linkEntry,
    parentAndName,
    resolvePath,
    seedFs,
    shortCwd,
    words,
} from '../src/shell-fs';

describe('resolvePath', () => {
    test('resolves relative arguments against the cwd', () => {
        expect(resolvePath(HOME, 'src')).toBe(`${HOME}/src`);
        expect(resolvePath('/home', 'dev/notes.txt')).toBe(`${HOME}/notes.txt`);
    });

    test('resolves ~ and absolute arguments regardless of the cwd', () => {
        expect(resolvePath('/etc', '~')).toBe(HOME);
        expect(resolvePath('/etc', '~/src')).toBe(`${HOME}/src`);
        expect(resolvePath(HOME, '/tmp/x')).toBe('/tmp/x');
    });

    test('resolves . and .. and never climbs above the root', () => {
        expect(resolvePath(HOME, './src/./main.ts')).toBe(`${HOME}/src/main.ts`);
        expect(resolvePath(HOME, 'src/../../logs')).toBe('/home/logs');
        expect(resolvePath(HOME, '../../..')).toBe('/');
    });
});

describe('parentAndName', () => {
    test('splits the last segment from its parent directory', () => {
        expect(parentAndName(`${HOME}/src/main.ts`)).toEqual({
            parent: `${HOME}/src`,
            name: 'main.ts',
        });
        expect(parentAndName('/file')).toEqual({ parent: '/', name: 'file' });
    });
});

describe('linkEntry', () => {
    test('lists an entry once under an existing parent', () => {
        const fs = seedFs();
        expect(linkEntry(fs, HOME, 'new.txt')).toBe(true);
        expect(linkEntry(fs, HOME, 'new.txt')).toBe(true);
        expect(fs.dirs.get(HOME)?.filter((entry) => entry === 'new.txt')).toHaveLength(1);
    });

    test('refuses a missing parent directory', () => {
        expect(linkEntry(seedFs(), '/missing', 'file')).toBe(false);
    });
});

describe('shortCwd', () => {
    test('shortens home and its descendants, leaving other paths alone', () => {
        expect(shortCwd(HOME)).toBe('~');
        expect(shortCwd(`${HOME}/src`)).toBe('~/src');
        expect(shortCwd('/etc')).toBe('/etc');
    });
});

describe('words', () => {
    test('collapses whitespace runs and drops empty words', () => {
        expect(words('  grep   pattern\tfile ')).toEqual(['grep', 'pattern', 'file']);
        expect(words('   ')).toEqual([]);
    });
});

describe('seedFs', () => {
    test('links every seeded file into its parent directory', () => {
        const fs = seedFs();
        for (const path of fs.files.keys()) {
            const { parent, name } = parentAndName(path);
            expect(fs.dirs.get(parent)).toContain(name);
        }
    });
});
