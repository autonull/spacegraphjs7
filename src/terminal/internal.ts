import type { TerminalPoint } from './types';

export const groupBy = <T, K>(values: readonly T[], keyOf: (value: T) => K): Map<K, T[]> => {
    const grouped = new Map<K, T[]>();
    values.forEach((value) => {
        const key = keyOf(value);
        const list = grouped.get(key) ?? [];
        list.push(value);
        grouped.set(key, list);
    });
    return grouped;
};

export const pointKey = ({ nodeID, offset }: TerminalPoint): string => `${nodeID}:${offset}`;

export const pointFromKey = (value: string | undefined): TerminalPoint | undefined => {
    if (!value) return undefined;
    const separator = value.lastIndexOf(':');
    const offset = Number(value.slice(separator + 1));
    if (separator < 1 || !Number.isFinite(offset) || offset < 0) return undefined;
    return { nodeID: value.slice(0, separator), offset };
};
