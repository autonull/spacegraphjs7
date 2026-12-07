import { formatCost, formatCount, formatDuration } from './locale';

/** Neutral usage shape; hosts project their own event vocabulary into it at the boundary. */
export type UsageSample = {
    readonly input?: number;
    readonly output?: number;
    readonly totalTokens?: number;
    readonly cost?: number;
    readonly durationMs?: number;
};

export type UsageSummary = {
    readonly requests: number;
    readonly input: number;
    readonly output: number;
    readonly totalTokens: number;
    readonly cost: number;
    readonly lastDurationMs: number | undefined;
};

const sum = (values: readonly (number | undefined)[]): number =>
    values.reduce<number>(
        (total, value) => total + (typeof value === 'number' && Number.isFinite(value) ? value : 0),
        0,
    );

/** Deterministic fold over the usage-bearing events a host has already captured. */
export const usageSummary = (samples: readonly UsageSample[]): UsageSummary => ({
    requests: samples.length,
    input: sum(samples.map((sample) => sample.input)),
    output: sum(samples.map((sample) => sample.output)),
    totalTokens: sum(samples.map((sample) => sample.totalTokens)),
    cost: sum(samples.map((sample) => sample.cost)),
    lastDurationMs: samples.filter((sample) => typeof sample.durationMs === 'number').at(-1)
        ?.durationMs,
});

export const formatUsage = (summary: UsageSummary, locale?: string): string => {
    const duration =
        summary.lastDurationMs === undefined
            ? ''
            : ` · ${locale ? formatDuration(summary.lastDurationMs, locale) : `${summary.lastDurationMs}ms`}`;
    return locale
        ? `${formatCount(summary.requests, locale)}× · ${formatCount(summary.totalTokens, locale)} tok · ${formatCost(summary.cost, locale)}${duration}`
        : `${summary.requests}× · ${summary.totalTokens} tok · $${summary.cost.toFixed(4)}${duration}`;
};

export type UsageNode = { readonly data?: Readonly<Record<string, unknown>> | undefined };

const number = (value: unknown): number | undefined =>
    typeof value === 'number' && Number.isFinite(value) ? value : undefined;

const parseUsage = (value: unknown): Readonly<Record<string, unknown>> | undefined => {
    if (typeof value !== 'string') return undefined;
    try {
        const parsed: unknown = JSON.parse(value);
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
            ? (parsed as Readonly<Record<string, unknown>>)
            : undefined;
    } catch {
        return undefined;
    }
};

const sampleOf = (data: Readonly<Record<string, unknown>> | undefined): UsageSample => {
    if (!data) return {};
    const nested = parseUsage(data['usage']);
    const read = (key: string): number | undefined => number(nested?.[key]) ?? number(data[key]);
    const input = read('input') ?? read('inputTokens');
    const output = read('output') ?? read('outputTokens');
    const totalTokens = read('totalTokens');
    const cost = read('cost');
    const durationMs = read('durationMs');
    return {
        ...(input !== undefined ? { input } : {}),
        ...(output !== undefined ? { output } : {}),
        ...(totalTokens !== undefined ? { totalTokens } : {}),
        ...(cost !== undefined ? { cost } : {}),
        ...(durationMs !== undefined ? { durationMs } : {}),
    };
};

/** Reads both hosts' committed shapes: a JSON `data.usage` string or numeric `data` fields. */
export const usageFromNodes = (nodes: readonly UsageNode[]): UsageSummary =>
    usageSummary(
        nodes.flatMap((node) => {
            const sample = sampleOf(node.data);
            return Object.values(sample).some((value) => value !== undefined) ? [sample] : [];
        }),
    );
