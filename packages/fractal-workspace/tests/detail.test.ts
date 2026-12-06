import { describe, expect, it } from 'vitest';
import { mountFractalDetail } from '../src/detail';

describe('fractal detail card', () => {
    it('announces committed facts in a labelled region and can be dismissed', () => {
        document.body.replaceChildren();
        const stage = document.createElement('div');
        const card = mountFractalDetail(stage);
        expect(card.element.getAttribute('role')).toBe('region');
        expect(card.element.getAttribute('aria-live')).toBe('polite');
        expect(card.element.hidden).toBe(true);

        card.show({
            id: 'n:1',
            label: 'Node',
            kind: 'task',
            status: 'committed',
            links: [],
        });
        expect(card.element.hidden).toBe(false);
        expect(card.element.textContent).toContain('n:1');

        card.element.querySelector<HTMLButtonElement>('.fractal-detail-dismiss')!.click();
        expect(card.element.hidden).toBe(true);
        card.dispose();
        expect(card.element.parentElement).toBeNull();
    });
});
