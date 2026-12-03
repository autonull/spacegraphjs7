import { describe, expect, it } from 'vitest';
import type { SessionInfo } from '../src/api';
import { sessionBrowser } from '../src/session-browser';

const record = (id: string, values: Partial<SessionInfo> = {}): SessionInfo => ({
    id,
    status: 'idle',
    agent: null,
    name: '',
    preview: '',
    content: '',
    recap: 'No committed messages',
    messages: 0,
    updatedAt: 0,
    watched: false,
    archived: false,
    parentID: undefined,
    ...values,
});

const records = [
    record('1', { name: 'Auth login', preview: 'Find login bug', messages: 4, updatedAt: 100 }),
    record('2', { preview: 'Summarise the report', messages: 2, updatedAt: 300 }),
    record('9', {
        name: 'Old run',
        content: 'The harbour lights were warm',
        messages: 9,
        updatedAt: 50,
        parentID: '1',
    }),
];

describe('session browser', () => {
    it('orders by recency or size with a stable id tie-break', () => {
        expect(sessionBrowser(records).map((row) => row.id)).toEqual(['2', '1', '9']);
        expect(sessionBrowser(records, '', 'size').map((row) => row.id)).toEqual(['9', '1', '2']);
        expect(records.map((entry) => entry.id)).toEqual(['1', '2', '9']);
    });

    it('names a row from the committed name, then the preview, then the id', () => {
        const rows = sessionBrowser(records);
        expect(rows.map((row) => row.displayName)).toEqual([
            'Summarise the report',
            'Auth login',
            'Old run',
        ]);
        expect(sessionBrowser([record('7')])[0]!.displayName).toBe('Conversation 7');
    });

    it('filters by name, id and preview without mutating the source', () => {
        expect(sessionBrowser(records, 'LOGIN').map((row) => row.id)).toEqual(['1']);
        expect(sessionBrowser(records, 'report').map((row) => row.id)).toEqual(['2']);
        expect(sessionBrowser(records, '9').map((row) => row.id)).toEqual(['9']);
        expect(sessionBrowser(records, '   ')).toHaveLength(records.length);
    });

    it('finds committed message text and labels a message-only match', () => {
        const rows = sessionBrowser(records, 'HARBOUR');
        expect(rows.map((row) => row.id)).toEqual(['9']);
        expect(rows[0]!.matchSource).toBe('message');
        expect(sessionBrowser(records, 'Old run')[0]!.matchSource).toBe('name');
        expect(sessionBrowser(records)[0]!.matchSource).toBe('none');
    });
});
