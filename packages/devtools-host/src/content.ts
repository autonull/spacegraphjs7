export {}; // Make this a module to avoid global scope pollution

import type { ContentMessage, FrameMetrics } from './protocol';

/** The page-side monitor the host page exposes for the content script to drive. */
interface DevToolsMonitor {
    onFrame(callback: (metrics: FrameMetrics) => void): () => void;
    onThresholdExceeded(
        callback: (metric: string, value: number, threshold: number) => void,
    ): () => void;
    startProfile(name: string): void;
    stopProfile(name: string): unknown;
}

declare global {
    interface Window {
        __spacegraphjsDevToolsMonitor?: DevToolsMonitor;
        __spacegraphjsDevToolsPort?: { postMessage(message: unknown): void };
    }
}

let devToolsPort: chrome.runtime.Port | null = null;
let monitor: DevToolsMonitor | null = null;
let unsubscribeFrame: (() => void) | null = null;
let unsubscribeThreshold: (() => void) | null = null;
let profileRecording: { name: string; startTime: number; samples: number[] } | null = null;

function connectToDevTools() {
    devToolsPort = chrome.runtime.connect({
        name: `page-${chrome.devtools?.inspectedWindow?.tabId || 'unknown'}`,
    });

    devToolsPort.onMessage.addListener((message) => {
        handleMessage(message);
    });

    devToolsPort.onDisconnect.addListener(() => {
        devToolsPort = null;
        cleanup();
    });

    devToolsPort.postMessage({ type: 'CONNECTED' });
}

function handleMessage(message: ContentMessage) {
    switch (message.type) {
        case 'PANEL_READY':
            initMonitor();
            break;
        case 'START_PROFILE':
            startProfile(message.name);
            break;
        case 'STOP_PROFILE':
            stopProfile();
            break;
        case 'CLEAR_PROFILES':
            break;
    }
}

function initMonitor() {
    if (window.__spacegraphjsDevToolsMonitor) {
        monitor = window.__spacegraphjsDevToolsMonitor;
        attachListeners();
        return;
    }

    const checkForMonitor = setInterval(() => {
        if (window.__spacegraphjsDevToolsMonitor) {
            clearInterval(checkForMonitor);
            monitor = window.__spacegraphjsDevToolsMonitor;
            attachListeners();
        }
    }, 100);

    setTimeout(() => clearInterval(checkForMonitor), 5000);
}

function attachListeners() {
    if (!monitor) return;

    unsubscribeFrame = monitor.onFrame((metrics: FrameMetrics) => {
        sendMetrics(metrics);
    });

    unsubscribeThreshold = monitor.onThresholdExceeded(
        (metric: string, value: number, threshold: number) => {
            sendThresholdExceeded(metric, value, threshold);
        },
    );
}

function sendMetrics(metrics: FrameMetrics) {
    if (devToolsPort) {
        devToolsPort.postMessage({ type: 'METRICS', data: metrics });
    }

    if (profileRecording) {
        profileRecording.samples.push(metrics.frameTime);
    }
}

function sendThresholdExceeded(metric: string, value: number, threshold: number) {
    if (devToolsPort) {
        devToolsPort.postMessage({ type: 'THRESHOLD_EXCEEDED', metric, value, threshold });
    }
}

function startProfile(name: string) {
    profileRecording = { name, startTime: performance.now(), samples: [] };
    if (monitor) monitor.startProfile(name);
}

function stopProfile() {
    if (!profileRecording || !monitor) return;

    const result = monitor.stopProfile(profileRecording.name);
    profileRecording = null;

    if (result && devToolsPort) {
        devToolsPort.postMessage({ type: 'PROFILE_RESULT', data: result });
    }
}

function cleanup() {
    if (unsubscribeFrame) {
        unsubscribeFrame();
        unsubscribeFrame = null;
    }
    if (unsubscribeThreshold) {
        unsubscribeThreshold();
        unsubscribeThreshold = null;
    }
}

if (window.__spacegraphjsDevToolsPort) {
    window.__spacegraphjsDevToolsPort.postMessage({ type: 'CONTENT_SCRIPT_LOADED' });
}

window.__spacegraphjsDevToolsPort = {
    postMessage: (msg: unknown) => {
        if (devToolsPort) devToolsPort.postMessage(msg);
    },
};

connectToDevTools();
