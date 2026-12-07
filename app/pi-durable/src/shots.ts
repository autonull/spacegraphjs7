import { findShotByID } from 'spacegraphjs/experiments';
import { CONSOLE_SHOT_META, type ConsoleShotMeta } from './console-shots';
import { SCENARIOS, type ScenarioTier, type ViewName } from 'pi-kit/durable';

export type Shot = {
    readonly id: string;
    readonly file: string;
    readonly title: string;
    readonly question: string;
    readonly scenario: string;
    readonly tier: ScenarioTier;
    readonly surface?: string;
    readonly level?: string;
    readonly reveal?: string;
    readonly viewport?: { readonly width: number; readonly height: number };
    readonly fit?: boolean;
    readonly octave?: number;
    readonly zoom?: number;
    readonly rail?: ViewName;
};

/** `?shot=<id>` boots pure scenario data, so a shot never encodes a private camera path. */
export const SHOTS: readonly Shot[] = SCENARIOS.map((entry) => ({
    id: entry.id,
    file: `pi-durable/${entry.id}.png`,
    title: entry.title,
    question: entry.question,
    scenario: entry.description,
    tier: entry.tier,
    viewport: { width: 1600, height: 1000 },
    ...(entry.rail === 'graph' ? {} : { rail: entry.rail }),
}));

export const shotById = (id: string | null | undefined): Shot | undefined =>
    findShotByID(SHOTS, id);

/** A console shot boots a normal scenario, then drives the console into a showcase state. */
export type ConsoleShot = Shot & Omit<ConsoleShotMeta, 'id' | 'viewport'>;

const consoleShot = (
    id: string,
    source: string,
    overrides: Partial<ConsoleShot> = {},
): ConsoleShot => {
    const base = shotById(source)!;
    return {
        ...base,
        id,
        source,
        file: `pi-durable/console/${id}.png`,
        title: `${base.title} — console`,
        rail: 'transcript',
        ...overrides,
    };
};

export { CONSOLE_SHOT_META };

export const CONSOLE_SHOTS: readonly ConsoleShot[] = CONSOLE_SHOT_META.map(
    ({ id, source, ...meta }) => consoleShot(id, source, meta),
);

const HERO_IDS = new Set([
    'basic-turn',
    'sleeping-approval',
    'fork-tabs',
    'resumed',
    'orchestration',
    'source',
]);
export const HERO_SHOTS = SHOTS.filter((shot) => HERO_IDS.has(shot.id));
