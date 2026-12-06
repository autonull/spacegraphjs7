export {}; // Make this a module to avoid global scope pollution

const connections = new Map<number, chrome.runtime.Port>();

chrome.runtime.onConnect.addListener((port) => {
    const match = port.name.match(/^devtools-(\d+)$/);
    if (!match) return;
    const tabId = parseInt(match[1], 10);

    connections.set(tabId, port);

    port.onDisconnect.addListener(() => {
        connections.delete(tabId);
    });

    port.onMessage.addListener((message) => {
        if (message.type === 'PANEL_READY') {
            chrome.scripting
                .executeScript({
                    target: { tabId },
                    files: ['content.js'],
                })
                .catch(() => {});
        }
    });
});

chrome.tabs.onRemoved.addListener((tabId) => {
    connections.delete(tabId);
});
