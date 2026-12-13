import { describe, expect, test } from 'vitest';
import { duplicateSettingsOf, profileOf, type TermDef } from '../src/layout';

const source = (over: Partial<TermDef> = {}): TermDef =>
    ({
        key: 'build',
        title: 'build',
        columns: 80,
        rows: 24,
        scale: 1.2,
        offset: [10, 20],
        command: '/usr/bin/python3',
        args: ['-u'],
        panelSide: 'left',
        panelOpen: true,
        keyboardOpen: true,
        panelOffset: [4, 8],
        worker: true,
        titleCustom: false,
        sessionId: 'abc',
        shell: { cwd: () => '/home/dev' } as TermDef['shell'],
        ...over,
    }) as TermDef;

describe('profileOf', () => {
    test('keeps launch settings and drops identity, placement and session state', () => {
        expect(profileOf(source())).toEqual({
            title: 'build',
            columns: 80,
            rows: 24,
            scale: 1.2,
            command: '/usr/bin/python3',
            args: ['-u'],
            cwd: '/home/dev',
            panelSide: 'left',
        });
    });
});

describe('duplicateSettingsOf', () => {
    test('overrides the key and title and keeps the profile settings', () => {
        const settings = duplicateSettingsOf(source(), 'term-5', 'build copy');
        expect(settings).toMatchObject({
            key: 'term-5',
            title: 'build copy',
            titleCustom: true,
            columns: 80,
            rows: 24,
            scale: 1.2,
            command: '/usr/bin/python3',
            args: ['-u'],
            cwd: '/home/dev',
            panelSide: 'left',
        });
        expect(settings.boot).toEqual(['zoom-shell — build copy', 'type `help` for commands']);
    });

    test('resets placement, panel, worker and session state', () => {
        const settings = duplicateSettingsOf(source(), 'term-5', 'build copy');
        expect(settings).not.toHaveProperty('offset');
        expect(settings).not.toHaveProperty('panelOffset');
        expect(settings).not.toHaveProperty('panelOpen');
        expect(settings).not.toHaveProperty('keyboardOpen');
        expect(settings).not.toHaveProperty('worker');
        expect(settings).not.toHaveProperty('sessionId');
    });
});
