import { describe, expect, test } from 'vitest';
import { createShellApp } from '../src/shell-app';

describe('simulated shell', () => {
    test('starts in the requested directory when it exists', () => {
        const session = createShellApp('term-1', 40, 12, { cwd: '/home/dev/src' });
        expect(session.cwd?.()).toBe('/home/dev/src');
        session.dispose();
    });

    test('falls back to home for a missing directory', () => {
        const session = createShellApp('term-2', 40, 12, { cwd: '/missing' });
        expect(session.cwd?.()).toBe('/home/dev');
        session.dispose();
    });
});
