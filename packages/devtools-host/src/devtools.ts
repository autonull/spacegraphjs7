export {}; // Make this a module to avoid global scope pollution

chrome.devtools.panels.create('SpaceGraphJS', 'icons/icon16.png', 'panel.html', (panel) => {
    console.log('[SpaceGraphJS DevTools] Panel created');
    let panelWindow: Window | null = null;
    panel.onShown.addListener((shownWindow) => {
        panelWindow = shownWindow;
        panelWindow.postMessage({ type: 'PANEL_SHOWN' }, '*');
    });
    panel.onHidden.addListener(() => {
        panelWindow?.postMessage({ type: 'PANEL_HIDDEN' }, '*');
    });
});

chrome.devtools.network.onRequestFinished.addListener((request) => {
    if (request.request.url.includes('spacegraph') || request.request.url.includes('composition')) {
        console.log('[SpaceGraphJS DevTools] Network request:', request.request.url);
    }
});
