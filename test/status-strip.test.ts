import { describe, expect, it, vi } from 'vitest';
import { createStatusStrip } from '../src/a11y/status-strip';

describe('visible status strip', () => {
    it('dedupes repeated outcomes and reports the repeat count', () => {
        const region = document.createElement('div');
        const strip = createStatusStrip(region);
        strip.outcome('Approved');
        strip.outcome('Approved');
        expect(region.children).toHaveLength(1);
        const count = region.querySelector<HTMLElement>('.status-count')!;
        expect(count.textContent).toBe('×2');
        expect(count.hidden).toBe(false);
    });

    it('keeps distinct outcomes and runs an in-place action', () => {
        const region = document.createElement('div');
        const strip = createStatusStrip(region);
        const retry = vi.fn();
        strip.outcome('Approved');
        strip.outcome('Event stream stopped', {
            tone: 'error',
            actions: [{ label: 'Retry', run: retry }],
        });
        expect(region.children).toHaveLength(2);
        const error = region.querySelector<HTMLElement>(
            '[data-status-key="Event stream stopped"]',
        )!;
        expect(error.dataset['tone']).toBe('error');
        error.querySelector<HTMLButtonElement>('[data-status-action="retry"]')!.click();
        expect(retry).toHaveBeenCalledOnce();
        expect(region.children).toHaveLength(1);
    });

    it('updates and clears a keyed outcome', () => {
        const region = document.createElement('div');
        const strip = createStatusStrip(region);
        strip.outcome('Sending prompt', { key: 'prompt' });
        strip.outcome('Prompt accepted', { key: 'prompt', tone: 'ok' });
        expect(region.children).toHaveLength(1);
        expect(region.querySelector('.status-message')?.textContent).toBe('Prompt accepted');
        // Clipped rows expose the full message as a tooltip, kept in step with keyed updates.
        expect(region.querySelector<HTMLElement>('.status-outcome')!.title).toBe('Prompt accepted');
        strip.clear('prompt');
        expect(region.children).toHaveLength(0);
    });

    it('replaces a passive counter without counting a repeat', () => {
        const region = document.createElement('div');
        const strip = createStatusStrip(region);
        strip.outcome('1× · 160 tok', { key: 'usage', passive: true });
        strip.outcome('2× · 260 tok', { key: 'usage', passive: true });
        expect(region.children).toHaveLength(1);
        expect(region.querySelector('.status-message')?.textContent).toBe('2× · 260 tok');
        expect(region.querySelector<HTMLElement>('.status-count')!.hidden).toBe(true);
    });
});
