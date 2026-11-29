import type { SessionInfo } from './api';

export type SessionSort = 'recent' | 'size';
export type SessionRow = SessionInfo & { readonly displayName: string };

const displayName = (record: SessionInfo): string =>
    record.name || record.preview.slice(0, 64) || `Conversation ${record.id}`;

const numberID = (id: string): number => {
    const value = Number(id);
    return Number.isFinite(value) ? value : 0;
};

/** Pure read model: filters and orders committed session summaries without touching the host. */
export const sessionBrowser = (
    records: readonly SessionInfo[],
    query = '',
    sort: SessionSort = 'recent',
): readonly SessionRow[] => {
    const needle = query.trim().toLowerCase();
    const rows = records
        .map((record) => ({ ...record, displayName: displayName(record) }))
        .filter((row) =>
            !needle ||
            [row.displayName, row.id, row.preview].some((value) =>
                value.toLowerCase().includes(needle),
            ),
        );
    return rows.sort((left, right) => {
        const bySize = sort === 'size' ? right.messages - left.messages : 0;
        const byTime = right.updatedAt - left.updatedAt;
        return bySize || byTime || numberID(right.id) - numberID(left.id);
    });
};
