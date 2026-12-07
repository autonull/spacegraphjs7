/** Wire protocol shared by the devtools panel, content script and background page. */
import type { FrameMetrics, ProfileResult } from '@spacegraphjs/renderer';

export type { FrameMetrics, ProfileResult };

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
