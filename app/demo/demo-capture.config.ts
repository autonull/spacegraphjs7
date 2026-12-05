// Single source of truth for demo capture configuration
// Consumed by scripts/tune.ts and playwright.config.ts

export interface ErgonomicsViewport {
    width: number;
    height: number;
    dpr: number;
}

export interface CaptureConfig {
    baselines: {
        dir: string;
        updateEnv: string;
        threshold: number;
    };
    gates: {
        ergonomics: {
            minScore: number;
            maxOverlaps: number;
            minOccupancy: number;
        };
        performance: {
            minFPS: number;
            maxFrameTime: number;
            maxMemoryMB: number;
        };
    };
    targets: Array<{
        browser: 'chromium' | 'webkit';
        viewport: ErgonomicsViewport;
    }>;
    tuning: {
        maxIterations: number;
        improvementThreshold: number;
        adjustableErgonomics: string[];
        adjustableHeuristics: string[];
    };
}

export const captureConfig: CaptureConfig = {
    baselines: {
        dir: 'test-results/baselines',
        updateEnv: 'UPDATE_BASELINES',
        threshold: 0.1,
    },

    gates: {
        ergonomics: {
            minScore: 70,
            maxOverlaps: 0,
            minOccupancy: 0.4,
        },
        performance: {
            minFPS: 30,
            maxFrameTime: 33,
            maxMemoryMB: 500,
        },
    },

    targets: [
        { browser: 'chromium', viewport: { width: 1920, height: 1080, dpr: 1 } },
        { browser: 'chromium', viewport: { width: 1280, height: 720, dpr: 2 } },
        { browser: 'webkit', viewport: { width: 1920, height: 1080, dpr: 1 } },
    ],

    tuning: {
        maxIterations: 3,
        improvementThreshold: 0.05,
        adjustableErgonomics: [
            'targetOccupancy',
            'minCardSize',
            'maxColumns',
            'refinementPasses',
        ],
        adjustableHeuristics: [
            'repulsion',
            'alignment',
            'edgeLength',
        ],
    },
};

export const DEMO_CATEGORIES = {
    core: 'Core hosts',
    interaction: 'Interaction & navigation',
    layout: 'Layout & structure',
    rendering: 'Rendering & node types',
    plugins: 'Plugins & diagrams',
    smoke: 'Smoke & diagnostics',
} as const;

export const TARGET_DEMOS_FOR_TUNING = [
    'explorer',
    'showcase',
    'source-graph',
    'window-desktop',
    'layouts',
    'graph-ide',
] as const;