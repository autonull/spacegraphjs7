/**
 * One rAF tween helper. Windows move between layouts; the camera gets its
 * flights from the renderer, so this module only owns positions and timers.
 */

export type Positions = Readonly<Record<string, readonly [number, number, number]>>;

export type Tween = { cancel(): void };

const easeOutCubic = (t: number): number => 1 - (1 - t) ** 3;

export const tween = (
    durationMs: number,
    update: (progress: number) => void,
    reducedMotion = false,
): Tween => {
    if (durationMs <= 0 || reducedMotion) {
        update(1);
        return { cancel: () => undefined };
    }
    const start = performance.now();
    let frame = 0;
    let cancelled = false;
    const step = (now: number): void => {
        if (cancelled) return;
        const progress = Math.min(1, (now - start) / durationMs);
        update(easeOutCubic(progress));
        if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return {
        cancel: () => {
            cancelled = true;
            cancelAnimationFrame(frame);
        },
    };
};

const active = new WeakMap<object, Tween>();

/**
 * Move the given node positions from `from` to `to`, replacing any flight the
 * same renderer already has. A new target cancels the old tween, so a quick
 * sequence of layouts lands on the last one instead of fighting.
 */
export const animatePositions = (
    renderer: { setPositions(positions: Record<string, [number, number, number]>): void },
    from: Positions,
    to: Positions,
    durationMs = 220,
    reducedMotion = false,
): Tween => {
    const previous = active.get(renderer);
    previous?.cancel();
    const start = (key: string): [number, number, number] | undefined => {
        const position = from[key];
        return position ? [position[0], position[1], position[2]] : undefined;
    };
    const flight = tween(
        durationMs,
        (progress) => {
            const positions: Record<string, [number, number, number]> = {};
            for (const [key, target] of Object.entries(to)) {
                const origin = start(key);
                positions[key] = origin
                    ? [
                          origin[0] + (target[0] - origin[0]) * progress,
                          origin[1] + (target[1] - origin[1]) * progress,
                          origin[2] + (target[2] - origin[2]) * progress,
                      ]
                    : [target[0], target[1], target[2]];
            }
            renderer.setPositions(positions);
        },
        reducedMotion,
    );
    active.set(renderer, flight);
    return flight;
};

export const prefersReducedMotion = (): boolean =>
    matchMedia('(prefers-reduced-motion: reduce)').matches;
