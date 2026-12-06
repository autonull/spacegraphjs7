import { describe, expect, it, vi } from 'vitest';
import { mountFractalRepl, mountFractalScrollback } from '../src/repl';

describe('fractal REPL', () => {
    it('moves the host composer into the stage and restores it on dispose', () => {
        document.body.replaceChildren();
        const footer = document.createElement('footer');
        const composer = document.createElement('form');
        const sibling = document.createElement('span');
        footer.append(composer, sibling);
        const stage = document.createElement('div');
        document.body.append(footer, stage);

        const repl = mountFractalRepl(stage, { composer, verbs: [], runVerb: () => {} });
        expect(composer.parentElement).toBe(repl.element);
        expect(repl.element.parentElement).toBe(stage);

        repl.dispose();
        expect(footer.children[0]).toBe(composer);
        expect(footer.children[1]).toBe(sibling);
        expect(repl.element.parentElement).toBeNull();
    });

    it('moves the composer error line with the form and restores both in order', () => {
        document.body.replaceChildren();
        const footer = document.createElement('footer');
        const composer = document.createElement('form');
        const error = document.createElement('p');
        const tail = document.createElement('span');
        footer.append(composer, error, tail);
        const stage = document.createElement('div');
        document.body.append(footer, stage);

        const repl = mountFractalRepl(stage, {
            composer,
            companions: [error],
            verbs: [],
            runVerb: () => {},
        });
        expect(repl.element.contains(error)).toBe(true);
        repl.dispose();
        expect([...footer.children]).toEqual([composer, error, tail]);
    });

    it('renders catalog verbs and dispatches their ids through the host runner', () => {
        document.body.replaceChildren();
        const composer = document.createElement('form');
        const stage = document.createElement('div');
        const runVerb = vi.fn();
        const repl = mountFractalRepl(stage, {
            composer,
            verbs: [
                { id: 'a', label: 'Alpha', hint: 'a' },
                { id: 'b', label: 'Beta' },
            ],
            runVerb,
        });
        const buttons = [...repl.element.querySelectorAll<HTMLButtonElement>('button[data-verb]')];
        expect(buttons.map((button) => button.textContent)).toEqual(['Alpha', 'Beta']);
        expect(buttons[0]!.title).toBe('a');

        buttons[0]!.click();
        buttons[1]!.click();
        expect(runVerb.mock.calls).toEqual([['a'], ['b']]);
    });

    it('collapses duplicate ids and re-projects the one catalog on change', () => {
        document.body.replaceChildren();
        const composer = document.createElement('form');
        const stage = document.createElement('div');
        const repl = mountFractalRepl(stage, {
            composer,
            verbs: [
                { id: 'a', label: 'Alpha' },
                { id: 'a', label: 'Again' },
                { id: 'b', label: 'Beta' },
            ],
            runVerb: () => {},
        });
        const labels = (): string[] =>
            [...repl.element.querySelectorAll<HTMLButtonElement>('button[data-verb]')].map(
                (button) => button.textContent!,
            );
        expect(labels()).toEqual(['Alpha', 'Beta']);
        expect(repl.element.querySelector('summary')!.textContent).toBe('Verbs (2)');

        repl.setVerbs([{ id: 'c', label: 'Gamma' }]);
        expect(labels()).toEqual(['Gamma']);
    });

    it('filters verbs by label or hint without leaving the rail', () => {
        document.body.replaceChildren();
        const composer = document.createElement('form');
        const stage = document.createElement('div');
        const repl = mountFractalRepl(stage, {
            composer,
            verbs: [
                { id: 'a', label: 'Alpha', hint: 'first' },
                { id: 'b', label: 'Beta', hint: 'second' },
            ],
            runVerb: () => {},
        });
        const filter = repl.element.querySelector<HTMLInputElement>('.fractal-verb-filter')!;
        const visible = (): string[] =>
            [...repl.element.querySelectorAll<HTMLButtonElement>('button[data-verb]')]
                .filter((button) => !button.hidden)
                .map((button) => button.textContent!);
        filter.value = 'second';
        filter.dispatchEvent(new Event('input'));
        expect(visible()).toEqual(['Beta']);
        expect(repl.element.querySelector('summary')!.textContent).toBe('Verbs (1)');
    });

    it('renders committed lines as accessible controls without interpolating host text', () => {
        document.body.replaceChildren();
        const stage = document.createElement('div');
        document.body.append(stage);
        const activated: string[] = [];
        const scrollback = mountFractalScrollback(stage, {
            lines: [
                { id: 'd:1:entry:1-user', role: 'user', text: '<b>prompt</b>' },
                { id: 'd:1:entry:2', role: 'assistant', text: 'Answer', status: 'pending' },
            ],
            onActivate: (id) => {
                activated.push(id);
            },
        });
        const buttons = scrollback.element.querySelectorAll<HTMLButtonElement>('button');
        expect(buttons).toHaveLength(2);
        expect(buttons[0]!.textContent).toContain('<b>prompt</b>');
        expect(buttons[0]!.querySelector('b')).toBeNull();
        expect(buttons[0]!.getAttribute('aria-label')).toBe('user: <b>prompt</b>');
        expect(buttons[1]!.querySelector('.fractal-repl-status')?.textContent).toBe('…');
        buttons[0]!.click();
        expect(activated).toEqual(['d:1:entry:1-user']);
        scrollback.dispose();
        expect(scrollback.element.parentElement).toBeNull();
    });

    it('re-projects lines and marks the selected one', () => {
        document.body.replaceChildren();
        const stage = document.createElement('div');
        document.body.append(stage);
        const scrollback = mountFractalScrollback(stage, { lines: [], onActivate: () => {} });
        scrollback.render([
            { id: 'a', text: 'one' },
            { id: 'b', role: 'assistant', text: 'two' },
        ]);
        scrollback.setActive('b');
        expect(scrollback.element.querySelectorAll('button')).toHaveLength(2);
        expect(scrollback.element.querySelector('[data-repl-line="b"]')).toHaveAttribute(
            'aria-current',
            'true',
        );
        scrollback.render([{ id: 'c', text: 'three' }]);
        expect(scrollback.element.querySelector('[data-repl-line="b"]')).toBeNull();
        expect(scrollback.element.querySelector('[data-repl-line="c"]')).not.toHaveAttribute(
            'aria-current',
        );
    });

    it('uses the declared bounded scrollback class', () => {
        document.body.replaceChildren();
        const stage = document.createElement('div');
        document.body.append(stage);
        const scrollback = mountFractalScrollback(stage, { lines: [], onActivate: () => {} });
        expect(scrollback.element).toHaveClass('fractal-scrollback');
        expect(scrollback.element.id).toBe('fractal-scrollback');
    });

    it('updates stable lines in place without losing focus or the active marker', () => {
        document.body.replaceChildren();
        const stage = document.createElement('div');
        document.body.append(stage);
        const scrollback = mountFractalScrollback(stage, {
            lines: [{ id: 'a', role: 'assistant', text: 'Par', status: 'pending' }],
            onActivate: () => {},
        });
        scrollback.setActive('a');
        const before = scrollback.element.querySelector('button')!;
        before.focus();
        scrollback.render([{ id: 'a', role: 'assistant', text: 'Paris.', status: 'complete' }]);
        const after = scrollback.element.querySelector('button')!;
        expect(after).toBe(before);
        expect(after).toBeFocused();
        expect(after).toHaveAttribute('aria-current', 'true');
        expect(after.querySelector('.fractal-repl-text')?.textContent).toBe('Paris.');
        expect(after.querySelector('.fractal-repl-status')?.textContent).toBe('');
    });

    it('keeps the reading offset when committed lines change', () => {
        document.body.replaceChildren();
        const stage = document.createElement('div');
        document.body.append(stage);
        const scrollback = mountFractalScrollback(stage, {
            lines: [{ id: 'a', text: 'one' }],
            onActivate: () => {},
        });
        scrollback.element.scrollTop = 42;
        scrollback.render([
            { id: 'a', text: 'one' },
            { id: 'b', text: 'two' },
        ]);
        expect(scrollback.element.scrollTop).toBe(42);
        expect(scrollback.element.querySelectorAll('button')).toHaveLength(2);
    });
});
