/**
 * Dev-only counters behind `__zt.stats()`: chrome syncs, projections and
 * the two scan costs a pointermove pays (window sort, hover link). The
 * numbers decide which TODO11 caches are worth keeping; a meter that does
 * not move a decision is deleted with the cache it measured.
 */

type Meter = { count: number; ms: number };

const meter = (): Meter => ({ count: 0, ms: 0 });

const syncChrome = meter();
const projection = meter();
const defsDesc = meter();
const hoverLink = meter();
let dockRemembers = 0;
let started = performance.now();

const timed = <T>(value: Meter, fn: () => T): T => {
    const start = performance.now();
    try {
        return fn();
    } finally {
        value.count += 1;
        value.ms += performance.now() - start;
    }
};

/** Time one frame chrome sync (frames.ts). */
export const measureSyncChrome = <T>(fn: () => T): T => timed(syncChrome, fn);

/** Time one model projection (main.ts `project`). */
export const measureProjection = <T>(fn: () => T): T => timed(projection, fn);

/** Time one topmost-order sort (geometry.ts `defsDesc`). */
export const measureDefsDesc = <T>(fn: () => T): T => timed(defsDesc, fn);

/** Time one hover link scan (pointer.ts `linkAt`). */
export const measureHoverLink = <T>(fn: () => T): T => timed(hoverLink, fn);

/** Count one docked plate stack remember (docked.ts `remember`). */
export const countDockRemember = (): void => {
    dockRemembers += 1;
};

const rate = (value: Meter, seconds: number) => ({
    count: value.count,
    perSecond: Number((value.count / seconds).toFixed(2)),
    meanMs: value.count ? Number((value.ms / value.count).toFixed(3)) : 0,
});

/** Counters since the previous call (the first call covers boot), then reset. */
export const stats = () => {
    const seconds = Math.max((performance.now() - started) / 1000, Number.EPSILON);
    const snapshot = {
        seconds: Number(seconds.toFixed(2)),
        syncChrome: rate(syncChrome, seconds),
        projection: rate(projection, seconds),
        defsDesc: rate(defsDesc, seconds),
        hoverLink: rate(hoverLink, seconds),
        dockRemember: {
            count: dockRemembers,
            perSecond: Number((dockRemembers / seconds).toFixed(2)),
        },
    };
    for (const value of [syncChrome, projection, defsDesc, hoverLink]) {
        value.count = 0;
        value.ms = 0;
    }
    dockRemembers = 0;
    started = performance.now();
    return snapshot;
};
