export {}; // Make this a module to avoid global scope pollution

interface FrameMetrics {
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

let devToolsPort: chrome.runtime.Port | null = null;
let monitor: any = null;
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

function handleMessage(message: any) {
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
    if ((window as any).__spacegraphjsDevToolsMonitor) {
        monitor = (window as any).__spacegraphjsDevToolsMonitor;
        attachListeners();
        return;
    }

    const checkForMonitor = setInterval(() => {
        if ((window as any).__spacegraphjsDevToolsMonitor) {
            clearInterval(checkForMonitor);
            monitor = (window as any).__spacegraphjsDevToolsMonitor;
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

if ((window as any).__spacegraphjsDevToolsPort) {
    (window as any).__spacegraphjsDevToolsPort.postMessage({ type: 'CONTENT_SCRIPT_LOADED' });
}

(window as any).__spacegraphjsDevToolsPort = {
    postMessage: (msg: any) => {
        if (devToolsPort) devToolsPort.postMessage(msg);
    },
};

connectToDevTools();
