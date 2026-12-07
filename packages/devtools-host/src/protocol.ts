/** Wire protocol shared by the devtools panel, content script and background page. */

export interface FrameMetrics {
    timestamp: number;
    frameTime: number;
    fps: number;
    cpuTime: number;
    gpuTime: number;
    drawCalls: number;
    triangles: number;
    nodes: number;
    edges: number;
}

export interface ProfileResult {
    name: string;
    duration: number;
    samples: number;
    average: number;
    min: number;
    max: number;
}

/** Messages the content script sends to the panel. */
export type PanelMessage =
    | { type: 'METRICS'; data: FrameMetrics }
    | { type: 'PROFILE_RESULT'; data: ProfileResult }
    | { type: 'THRESHOLD_EXCEEDED'; metric: string; value: number; threshold: number };

/** Messages the panel sends to the content script. */
export type ContentMessage =
    | { type: 'PANEL_READY' }
    | { type: 'START_PROFILE'; name: string }
    | { type: 'STOP_PROFILE' }
    | { type: 'CLEAR_PROFILES' };
