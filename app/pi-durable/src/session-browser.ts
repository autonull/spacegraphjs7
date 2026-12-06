import type { SessionInfo } from './api';

export type SessionSort = 'recent' | 'size';
export type MatchSource = 'none' | 'name' | 'id' | 'preview' | 'message';
export type SessionRow = SessionInfo & {
    readonly displayName: string;
    readonly matchSource: MatchSource;
};

const displayName = (record: SessionInfo): string =>
    record.name || record.preview.slice(0, 64) || `Conversation ${record.id}`;

const numberID = (id: string): number => {
    const value = Number(id);
    return Number.isFinite(value) ? value : 0;
};

const matchSourceOf = (
    row: Pick<SessionRow, 'displayName' | 'id' | 'preview'>,
    needle: string,
): MatchSource => {
    if (!needle) return 'none';
    if (row.displayName.toLowerCase().includes(needle)) return 'name';
    if (row.id.toLowerCase().includes(needle)) return 'id';
    if (row.preview.toLowerCase().includes(needle)) return 'preview';
    return 'message';
};

/** Pure read model: filters and orders committed session summaries without touching the host. */
export const sessionBrowser = (
    records: readonly SessionInfo[],
    query = '',
    sort: SessionSort = 'recent',
    watchedOnly = false,
): readonly SessionRow[] => {
    const needle = query.trim().toLowerCase();
    const rows = records
        .filter((record) => !watchedOnly || record.watched)
        .filter(
            (record) =>
                !needle ||
                [displayName(record), record.id, record.preview, record.content].some((value) =>
                    value.toLowerCase().includes(needle),
                ),
        )
        .map((record) => {
            const label = displayName(record);
            return {
                ...record,
                displayName: label,
                matchSource: matchSourceOf(
                    { displayName: label, id: record.id, preview: record.preview },
                    needle,
                ),
            };
        });
    return rows.sort((left, right) => {
        const bySize = sort === 'size' ? right.messages - left.messages : 0;
        const byTime = right.updatedAt - left.updatedAt;
        return bySize || byTime || numberID(right.id) - numberID(left.id);
    });
};
