export type FractalScale = {
    rung: string;
    band: string;
    depth: number;
};

const THRESHOLDS: readonly number[] = [0.08, 0.25, 0.6, 1.2, 3];

const SCALES: readonly FractalScale[] = [
    { rung: 'cosmos', band: 'dot', depth: 0 },
    { rung: 'cosmos', band: 'chip', depth: 1 },
    { rung: 'territory', band: 'chip', depth: 2 },
    { rung: 'passage', band: 'card', depth: 3 },
    { rung: 'fact', band: 'panel', depth: 4 },
    { rung: 'grain', band: 'monument', depth: 5 },
];

/** Pure scale dial: a larger zoom never lowers the rung, band or depth landmark. */
export const scaleAtFractal = (zoom: number): FractalScale => {
    const index = THRESHOLDS.findIndex((threshold) => zoom < threshold);
    return SCALES[index === -1 ? SCALES.length - 1 : index]!;
};
