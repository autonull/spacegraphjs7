import { describe, expect, it } from 'vitest';
import type { Health } from '../src/api';
import { doctorModel } from '../src/doctor';

const base: Health = {
    ok: true,
    storage: 'jsonl',
    provider: 'faux',
    conversations: 3,
    sleepingTasks: 1,
    recovered: 2,
    orchestration: true,
    capabilities: { codemode: true, images: false },
    contextWindow: 2048,
};

const values = (health: Health | undefined, locale?: string): readonly string[] =>
    doctorModel(health, locale).sections.flatMap((section) => section.rows.map((row) => row.value));

describe('doctor model', () => {
    it('labels an absent health snapshot as a local fixture and never as healthy', () => {
        const model = doctorModel(undefined);
        expect(model.status).toBe('warn');
        expect(model.sections).toHaveLength(1);
        expect(values(undefined)).toContain('local fixture');
    });

    it('projects the committed server, provider and capability facts', () => {
        const model = doctorModel(base);
        expect(model.status).toBe('ok');
        expect(model.sections.map((section) => section.title)).toEqual([
            'Server',
            'Provider',
            'Capabilities',
        ]);
        expect(values(base)).toEqual(
            expect.arrayContaining(['yes', 'jsonl', '3', '2', '1', 'faux', '2048']),
        );
        expect(values(base)).toContain('no');
    });

    it('hides absent optional fields', () => {
        const model = doctorModel({ ...base, contextWindow: undefined });
        expect(values({ ...base, contextWindow: undefined })).not.toContain('Context window');
        expect(
            model.sections.flatMap((section) => section.rows.map((row) => row.label)),
        ).not.toContain('Mode');
    });

    it('shows the provider error and recovery verbatim and marks the model as an error', () => {
        const model = doctorModel({
            ...base,
            ok: false,
            providerError: { error: 'offline', recovery: 'set a key' },
        });
        expect(model.status).toBe('error');
        const rows = model.sections.flatMap((section) => section.rows);
        expect(rows).toEqual(
            expect.arrayContaining([
                { label: 'Error', value: 'offline', tone: 'error' },
                { label: 'Recovery', value: 'set a key', tone: 'error' },
            ]),
        );
    });

    it('warns for an observer or read-only session', () => {
        expect(doctorModel({ ...base, observer: true }).status).toBe('warn');
        expect(doctorModel({ ...base, readOnly: true }).status).toBe('warn');
        expect(doctorModel({ ...base, ok: false }).status).toBe('error');
    });

    it('formats counts with the named locale', () => {
        const health = { ...base, conversations: 1234, recovered: 2048 };
        expect(values(health)).toEqual(expect.arrayContaining(['1234', '2048']));
        expect(values(health, 'de')).toEqual(expect.arrayContaining(['1.234', '2.048']));
    });
});
