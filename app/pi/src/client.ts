import { errorMessage } from 'pi-kit';
import { decodePermalink } from './permalink';

import { ANATOMY_KINDS, anatomyCard } from './anatomy';
import { registerCardTemplate } from './adapter';
import { PiHost, el } from './host';
import { renderEvidence } from './index-views';
import { decodeOp } from './ops';
import { installShellTokens } from './shell';

ANATOMY_KINDS.forEach((kind) => registerCardTemplate(kind, anatomyCard));
installShellTokens(document);
const clientID = crypto.randomUUID();
const host = new PiHost();

type FractalHandle = {
    readonly camera: () =>
        { readonly zoom: number; readonly center: readonly [number, number, number] } | undefined;
};
const fractal = (): FractalHandle | undefined =>
    (window as unknown as { __fractal?: FractalHandle }).__fractal;
const toggleFractal = (): void => {
    const api = (window as unknown as { __fractal?: { toggle: () => Promise<boolean> } }).__fractal;
    if (api) void api.toggle();
    else void import('./fractal').then((module) => void module.toggle());
};
document.getElementById('rail-strip')?.addEventListener('click', (event) => {
    if ((event.target as HTMLElement).closest('[data-action="fractal"]')) toggleFractal();
});
document.getElementById('surface-fractal')?.addEventListener('click', toggleFractal);
host.onFractalCamera = () => fractal()?.camera();
const showError = (message: string): void => {
    renderEvidence([message]);
    host.announce(message, { tone: 'error' });
};

const boot = async (): Promise<void> => {
    const params = new URLSearchParams(location.search);
    let shotID = params.get('shot');
    await host.mount(el('canvas'));
    host.setClientID(clientID);
    if (shotID && !host.applyShot(shotID)) {
        showError(`Unknown view "${shotID}" — showing the live graph instead.`);
        shotID = null;
    }
    const uiID = params.get('ui');
    if (uiID && !host.applyUIPreset(uiID))
        showError(`Unknown UI preset "${uiID}" — using the default.`);

    if (!shotID && params.get('scenario') !== 'rich') {
        host.setFrame('pending');
        let streamFailed = false;
        const events = new EventSource(`/events?client=${clientID}`);
        events.onopen = () => {
            streamFailed = false;
            host.setFrame(null);
        };
        events.onerror = () => {
            host.setFrame('failed', 'The event stream stopped — reconnecting.');
            if (!streamFailed)
                host.announce('Event stream stopped — reconnecting.', {
                    tone: 'error',
                    actions: [{ label: 'Retry', run: () => location.reload() }],
                });
            streamFailed = true;
        };
        events.onmessage = (event) => host.consume(decodeOp(event.data as string));
    }
    el('canvas').addEventListener('click', (event) => {
        if ((event.target as HTMLElement).closest('[data-frame-retry]')) location.reload();
    });

    el<HTMLFormElement>('prompt-form').addEventListener('submit', async (submit) => {
        submit.preventDefault();
        const input = el<HTMLInputElement>('prompt-input');
        const button = el<HTMLButtonElement>('prompt-send');
        const cancel = el<HTMLButtonElement>('prompt-cancel');
        const text = input.value.trim();
        if (!text || button.disabled) return;
        input.value = '';
        button.disabled = true;
        button.textContent = 'Sending…';
        cancel.hidden = false;
        host.announce('Sending prompt', {
            key: 'prompt',
            actions: [{ label: 'Cancel', run: () => host.cancelPrompt() }],
        });
        const mode = el<HTMLSelectElement>('prompt-mode').value;
        try {
            const result = await host.sendPrompt(
                text,
                mode ? (mode as 'steer' | 'followUp') : undefined,
            );
            if (!result.ok && result.error !== 'cancelled') {
                input.value = text;
                showError(result.error ?? 'prompt failed');
            }
        } catch (error) {
            input.value = text;
            showError(errorMessage(error));
        } finally {
            button.disabled = false;
            button.textContent = 'Send';
            cancel.hidden = true;
            host.clearStatus('prompt');
        }
    });
    el('prompt-cancel').addEventListener('click', () => {
        host.cancelPrompt();
        host.clearStatus('prompt');
    });

    Object.assign(window, { __pi: host.hooks() });
    if (params.get('fractal') === '1' || decodePermalink(location.hash)?.fractal === 'on')
        void import('./fractal').then((module) => void module.activate());
};

void boot();
