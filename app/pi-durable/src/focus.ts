export type FocusLens = {
    readonly octaves: ReadonlyMap<string, number>;
    readonly weights: ReadonlyMap<string, number>;
    readonly muted: ReadonlySet<string>;
};

/** Breadth-first distance over recorded edges in both directions. */
export const focusDistances = (
    ids: readonly string[],
    edges: readonly { readonly source: string; readonly target: string }[],
    root: string,
    maxDepth: number,
): ReadonlyMap<string, number> => {
    const next = new Map<string, string[]>();
    for (const edge of edges) {
        for (const [from, to] of [
            [edge.source, edge.target],
            [edge.target, edge.source],
        ] as const) {
            const targets = next.get(from) ?? [];
            if (!targets.includes(to)) targets.push(to);
            next.set(from, targets);
        }
    }
    const distance = new Map<string, number>([[root, 0]]);
    let frontier = [root];
    for (let depth = 1; depth <= maxDepth && frontier.length; depth++) {
        const following: string[] = [];
        for (const id of frontier)
            for (const target of next.get(id) ?? [])
                if (!distance.has(target)) {
                    distance.set(target, depth);
                    following.push(target);
                }
        frontier = following;
    }
    const known = new Set(ids);
    return new Map([...distance].filter(([id]) => known.has(id)));
};

/** Rings stay legible by distance; the rest drop octaves but keep every id. */
export const focusRingLens = (
    octaves: ReadonlyMap<string, number>,
    weights: ReadonlyMap<string, number>,
    distances: ReadonlyMap<string, number>,
    depth: number,
): FocusLens => {
    const lensOctaves = new Map<string, number>();
    const lensWeights = new Map<string, number>();
    const muted = new Set<string>();
    for (const [id, octave] of octaves) {
        const weight = weights.get(id) ?? 0;
        const distance = distances.get(id);
        const inside = distance !== undefined;
        const falloff = inside ? 1 - distance / (depth + 1) : 0;
        lensOctaves.set(id, inside ? octave : Math.max(0, octave - 1.5));
        lensWeights.set(
            id,
            inside ? Math.min(1, weight + 0.25 * falloff) : Math.max(0, weight - 0.3),
        );
        if (!inside) muted.add(id);
    }
    return { octaves: lensOctaves, weights: lensWeights, muted };
};

/** One neighbourhood stays loud; the rest drop octaves and mute but keep every id. */
export const focusLens = (
    octaves: ReadonlyMap<string, number>,
    weights: ReadonlyMap<string, number>,
    neighbours: ReadonlySet<string>,
    drop = 1.5,
): FocusLens => {
    const lensOctaves = new Map<string, number>();
    const lensWeights = new Map<string, number>();
    const muted = new Set<string>();
    for (const [id, octave] of octaves) {
        const weight = weights.get(id) ?? 0;
        const inside = neighbours.has(id);
        lensOctaves.set(id, inside ? octave : Math.max(0, octave - drop));
        lensWeights.set(id, inside ? Math.min(1, weight + 0.25) : Math.max(0, weight - 0.25));
        if (!inside) muted.add(id);
    }
    return { octaves: lensOctaves, weights: lensWeights, muted };
};
