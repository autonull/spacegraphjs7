export {}; // Make this a module to avoid global scope pollution

chrome.devtools.panels.create('SpaceGraphJS', 'icons/icon16.png', 'panel.html', (panel) => {
    let panelWindow: Window | null = null;
    panel.onShown.addListener((shownWindow) => {
        panelWindow = shownWindow;
        panelWindow.postMessage({ type: 'PANEL_SHOWN' }, '*');
    });
    panel.onHidden.addListener(() => {
        panelWindow?.postMessage({ type: 'PANEL_HIDDEN' }, '*');
    });
});
