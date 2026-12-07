export {}; // Make this a module to avoid global scope pollution

import type { ContentMessage, FrameMetrics, PanelMessage, ProfileResult } from './protocol';

interface ThresholdAlert {
    metric: string;
    value: number;
    threshold: number;
    time: number;
}

type MetricKey = Exclude<keyof FrameMetrics, 'timestamp'>;

interface MetricDefinition {
    label: string;
    unit: string;
    color: string;
    warnThreshold?: number;
    errorThreshold?: number;
}

const METRIC_DEFINITIONS: Record<MetricKey, MetricDefinition> = {
    fps: { label: 'FPS', unit: '', color: '#4ec9b0', warnThreshold: 55, errorThreshold: 30 },
    frameTime: {
        label: 'Frame Time',
        unit: 'ms',
        color: '#dcdcaa',
        warnThreshold: 18,
        errorThreshold: 33,
    },
    cpuTime: {
        label: 'CPU Time',
        unit: 'ms',
        color: '#ce9178',
        warnThreshold: 14,
        errorThreshold: 25,
    },
    gpuTime: {
        label: 'GPU Time',
        unit: 'ms',
        color: '#c586c0',
        warnThreshold: 10,
        errorThreshold: 20,
    },
    drawCalls: {
        label: 'Draw Calls',
        unit: '',
        color: '#9cdcfe',
        warnThreshold: 100,
        errorThreshold: 200,
    },
    triangles: {
        label: 'Triangles',
        unit: 'K',
        color: '#9cdcfe',
        warnThreshold: 100000,
        errorThreshold: 500000,
    },
    nodes: { label: 'Nodes', unit: '', color: '#4ec9b0' },
    edges: { label: 'Edges', unit: '', color: '#4ec9b0' },
};

/** Definition entries with the metric key still attached, for the three metric loops below. */
const metricEntries = (): [MetricKey, MetricDefinition][] =>
    Object.entries(METRIC_DEFINITIONS) as [MetricKey, MetricDefinition][];

const HISTORY_SIZE = 120;
const metricsHistory: FrameMetrics[] = [];
const alerts: ThresholdAlert[] = [];
const profiles: ProfileResult[] = [];
let port: chrome.runtime.Port | null = null;
let profiling = false;
let profileStartTime = 0;

const tabs = document.querySelectorAll('.tab');
const tabContents = document.querySelectorAll('.tab-content');
const metricsGrid = document.getElementById('metrics-grid')!;
const fpsCanvas = document.getElementById('fps-chart') as HTMLCanvasElement;
const profileList = document.getElementById('profile-list')!;
const alertsContainer = document.getElementById('threshold-alerts')!;
const connectionStatus = document.getElementById('connection-status')!;
const inspectedUrl = document.getElementById('inspected-url')!;

const profileNameInput = document.getElementById('profile-name') as HTMLInputElement;
const startProfileBtn = document.getElementById('start-profile') as HTMLButtonElement;
const stopProfileBtn = document.getElementById('stop-profile') as HTMLButtonElement;
const clearProfilesBtn = document.getElementById('clear-profiles') as HTMLButtonElement;

const ctx = fpsCanvas.getContext('2d')!;

function resizeCanvas() {
    const rect = fpsCanvas.getBoundingClientRect();
    fpsCanvas.width = rect.width * devicePixelRatio;
    fpsCanvas.height = rect.height * devicePixelRatio;
    ctx.scale(devicePixelRatio, devicePixelRatio);
    drawChart();
}
window.addEventListener('resize', resizeCanvas);

function initMetricsGrid() {
    metricsGrid.innerHTML = '';
    for (const [key, def] of metricEntries()) {
        const card = document.createElement('div');
        card.className = 'metric-card';
        card.dataset.metric = key;
        card.innerHTML = `
      <div class="metric-label">${def.label}</div>
      <div class="metric-value" data-metric-value="${key}">—</div>
    `;
        metricsGrid.appendChild(card);
    }
}

function updateMetricsGrid(metrics: FrameMetrics) {
    for (const [key, def] of metricEntries()) {
        const valueEl = metricsGrid.querySelector(`[data-metric-value="${key}"]`) as HTMLElement;
        if (!valueEl) continue;

        const numValue = metrics[key];
        let value: string;
        if (key === 'triangles') value = (numValue / 1000).toFixed(1);
        else if (key === 'fps') value = Math.round(numValue).toString();
        else if (key === 'frameTime' || key === 'cpuTime' || key === 'gpuTime')
            value = numValue.toFixed(2);
        else value = numValue.toString();

        valueEl.textContent = `${value}${def.unit ? ' ' + def.unit : ''}`;
        valueEl.classList.remove('warn', 'error');

        if (def.warnThreshold !== undefined && def.errorThreshold !== undefined) {
            if (numValue >= def.errorThreshold) valueEl.classList.add('error');
            else if (numValue >= def.warnThreshold) valueEl.classList.add('warn');
        }
    }
}

function drawChart() {
    const width = fpsCanvas.width / devicePixelRatio;
    const height = fpsCanvas.height / devicePixelRatio;
    ctx.clearRect(0, 0, width, height);

    if (metricsHistory.length < 2) return;

    const maxFps = Math.max(...metricsHistory.map((m) => m.fps), 60);
    const stepX = width / (HISTORY_SIZE - 1);

    ctx.beginPath();
    ctx.strokeStyle = '#4ec9b0';
    ctx.lineWidth = 2;

    metricsHistory.forEach((m, i) => {
        const x = i * stepX;
        const y = height - (m.fps / maxFps) * height * 0.9;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
    });
    ctx.stroke();

    ctx.beginPath();
    ctx.strokeStyle = '#007acc';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    const targetY = height - (60 / maxFps) * height * 0.9;
    ctx.moveTo(0, targetY);
    ctx.lineTo(width, targetY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#9cdcfe';
    ctx.font = '10px monospace';
    ctx.fillText('60 FPS target', 4, targetY - 4);
}

function updateChart() {
    if (metricsHistory.length === 0) return;
    drawChart();
}

function renderAlerts() {
    if (alerts.length === 0) {
        alertsContainer.innerHTML = `
      <div class="empty-state">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path>
          <line x1="12" y1="9" x2="12" y2="13"></line>
          <line x1="12" y1="17" x2="12.01" y2="17"></line>
        </svg>
        <p>No threshold alerts. Set thresholds in your app via <code>monitor.setThreshold('fps', 55)</code></p>
      </div>
    `;
        return;
    }

    alertsContainer.innerHTML = alerts
        .slice(-50)
        .reverse()
        .map((alert) => {
            const def: MetricDefinition = metricEntries().find(
                ([key]) => key === alert.metric,
            )?.[1] ?? {
                label: alert.metric,
                unit: '',
                color: '',
            };
            const time = new Date(alert.time).toLocaleTimeString();
            const severity = alert.value >= (def.errorThreshold || Infinity) ? 'error' : 'warn';
            return `
        <div class="alert ${severity}">
          <span class="alert-time">${time}</span>
          <span class="alert-metric">${def.label}</span>
          <span class="alert-value">${alert.value.toFixed(2)}${def.unit ? ' ' + def.unit : ''} > ${alert.threshold}</span>
        </div>
      `;
        })
        .join('');
}

function renderProfiles() {
    if (profiles.length === 0) {
        profileList.innerHTML =
            '<div class="empty-state" style="padding: 24px;">No profiles recorded. Click "Start Profile" to begin.</div>';
        return;
    }

    profileList.innerHTML = profiles
        .slice()
        .reverse()
        .map(
            (p) => `
      <div class="profile-item">
        <span class="profile-name">${p.name}</span>
        <span class="profile-stats">
          <span>${p.duration.toFixed(1)}ms total</span>
          <span>${p.samples} samples</span>
          <span>avg ${p.average.toFixed(2)}ms</span>
          <span>min ${p.min.toFixed(2)}ms</span>
          <span>max ${p.max.toFixed(2)}ms</span>
        </span>
      </div>
    `,
        )
        .join('');
}

async function connectToPage() {
    const tabId = chrome.devtools.inspectedWindow.tabId;
    port = chrome.runtime.connect({ name: `devtools-${tabId}` });

    port.onMessage.addListener((message) => {
        handleMessage(message);
    });

    port.onDisconnect.addListener(() => {
        updateConnectionStatus(false);
        port = null;
        setTimeout(connectToPage, 1000);
    });

    updateConnectionStatus(true);
    const url = await chrome.devtools.inspectedWindow.eval('location.href');
    inspectedUrl.textContent = url ?? '';
}

function updateConnectionStatus(connected: boolean) {
    const dot = connectionStatus.querySelector('.status-dot')!;
    const text = connectionStatus.childNodes[1];
    if (connected) {
        dot.classList.add('connected');
        text.textContent = ' Connected';
    } else {
        dot.classList.remove('connected');
        text.textContent = ' Disconnected';
    }
}

function handleMessage(message: PanelMessage) {
    switch (message.type) {
        case 'METRICS':
            metricsHistory.push(message.data);
            if (metricsHistory.length > HISTORY_SIZE) metricsHistory.shift();
            updateMetricsGrid(message.data);
            updateChart();
            checkThresholds(message.data);
            break;
        case 'PROFILE_RESULT':
            profiles.push(message.data);
            renderProfiles();
            break;
        case 'THRESHOLD_EXCEEDED':
            alerts.push({
                metric: message.metric,
                value: message.value,
                threshold: message.threshold,
                time: Date.now(),
            });
            renderAlerts();
            break;
    }
}

function checkThresholds(metrics: FrameMetrics) {
    for (const [key, def] of metricEntries()) {
        if (def.warnThreshold === undefined) continue;
        const value = metrics[key];
        if (value >= def.warnThreshold) {
            port?.postMessage({
                type: 'THRESHOLD_EXCEEDED',
                metric: key,
                value,
                threshold: def.warnThreshold,
            });
        }
    }
}

function sendToPage(message: ContentMessage) {
    if (port) {
        port.postMessage(message);
    } else {
        chrome.devtools.inspectedWindow.eval(`
      if (window.__spacegraphjsDevToolsPort) {
        window.__spacegraphjsDevToolsPort.postMessage(${JSON.stringify(message)});
      }
    `);
    }
}

tabs.forEach((tab) => {
    const htmlTab = tab as HTMLElement;
    htmlTab.addEventListener('click', () => {
        tabs.forEach((t) => t.classList.remove('active'));
        tabContents.forEach((c) => c.classList.remove('active'));
        htmlTab.classList.add('active');
        document.getElementById(htmlTab.dataset.tab!)!.classList.add('active');
        if (htmlTab.dataset.tab === 'timeline') resizeCanvas();
    });
});

startProfileBtn.addEventListener('click', () => {
    const name = profileNameInput.value.trim() || `Profile ${profiles.length + 1}`;
    profiling = true;
    profileStartTime = performance.now();
    profileNameInput.value = '';
    startProfileBtn.disabled = true;
    stopProfileBtn.disabled = false;
    sendToPage({ type: 'START_PROFILE', name });
});

stopProfileBtn.addEventListener('click', () => {
    profiling = false;
    startProfileBtn.disabled = false;
    stopProfileBtn.disabled = true;
    sendToPage({ type: 'STOP_PROFILE' });
});

clearProfilesBtn.addEventListener('click', () => {
    profiles.length = 0;
    renderProfiles();
    sendToPage({ type: 'CLEAR_PROFILES' });
});

window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    if (event.data.type === 'PANEL_SHOWN') {
        sendToPage({ type: 'PANEL_READY' });
    }
});

initMetricsGrid();
connectToPage();
