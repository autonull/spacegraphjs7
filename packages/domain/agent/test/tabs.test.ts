import { describe, expect, it } from 'vitest';
import {
    reduceTabs,
    tabDiff,
    tabForkEdges,
    tabPanelHTML,
    type ConversationTab,
    type TabModel,
} from '../src/tabs';

const main: ConversationTab = {
    id: 'lead:main',
    label: 'lead · main',
    entries: [
        { id: 'lead:main:1', text: 'plan()' },
        { id: 'lead:main:2', text: 'test()' },
        { id: 'lead:main:3', text: 'review()' },
    ],
    prefix: 3,
};
const state: TabModel = { tabs: [main], active: main.id };

describe('conversation tabs', () => {
    it('forks at a committed boundary and keeps entry ids stable', () => {
        const forked = reduceTabs(state, {
            type: 'fork',
            id: 'lead:fork-1',
            from: main.id,
            at: 2,
        });
        expect(forked.active).toBe('lead:fork-1');
        expect(forked.tabs[1]).toMatchObject({
            parentID: main.id,
            forkAt: 2,
            prefix: 2,
        });
        expect(forked.tabs[1]?.entries).toEqual(main.entries.slice(0, 2));
        expect(
            reduceTabs(state, { type: 'fork', id: 'lead:fork-frac', from: main.id, at: 2.7 })
                .tabs[1],
        ).toMatchObject({ forkAt: 2, prefix: 2 });
        expect(
            reduceTabs(forked, {
                type: 'fork',
                id: 'lead:fork-1',
                from: main.id,
                at: 2,
            }),
        ).toBe(forked);
        expect(tabForkEdges(forked)).toEqual([
            {
                id: 'fork:lead:fork-1',
                source: main.id,
                target: 'lead:fork-1',
                kind: 'fork',
                at: 2,
            },
        ]);
    });

    it('writes, replays and closes without leaking state to the parent', () => {
        const forked = reduceTabs(state, {
            type: 'fork',
            id: 'lead:fork-1',
            from: main.id,
            at: 2,
        });
        const written = reduceTabs(forked, {
            type: 'write',
            id: 'lead:fork-1',
            entry: 'child only',
        });
        expect(written.tabs[1]?.entries.at(-1)).toEqual({
            id: 'lead:fork-1:3',
            text: 'child only',
        });
        expect(written.tabs[0]?.entries).toHaveLength(3);

        const replayed = reduceTabs(written, {
            type: 'replay',
            id: 'lead:fork-1',
            prefix: 99,
        });
        expect(replayed.tabs[1]?.prefix).toBe(3);
        expect(
            reduceTabs(replayed, {
                type: 'replay',
                id: 'lead:fork-1',
                prefix: 3,
            }),
        ).toBe(replayed);

        expect(reduceTabs(written, { type: 'close', id: main.id })).toBe(written);
        expect(reduceTabs(written, { type: 'close', id: 'lead:fork-1' }).active).toBe(main.id);
        expect(reduceTabs(state, { type: 'select', id: 'missing' })).toBe(state);
    });

    it('diffs a child against its parent with terminalDiff semantics', () => {
        const forked = reduceTabs(state, {
            type: 'fork',
            id: 'lead:fork-1',
            from: main.id,
            at: 2,
        });
        const written = reduceTabs(forked, {
            type: 'write',
            id: 'lead:fork-1',
            entry: 'child only',
        });
        expect(tabDiff(written)).toEqual({
            added: ['lead:fork-1:3'],
            removed: ['lead:main:3'],
            changed: [],
        });
        expect(tabDiff(written, main.id)).toEqual({ added: [], removed: [], changed: [] });
    });

    it('renders accessible chrome with one action id and escaped text', () => {
        const forked = reduceTabs(state, {
            type: 'fork',
            id: 'lead:fork-1',
            from: main.id,
            at: 2,
        });
        const html = tabPanelHTML({
            model: forked,
            showDiff: true,
            diff: tabDiff(forked),
        });
        expect(html).toContain('role="tablist" aria-label="Conversation tabs"');
        expect(html).toContain(
            'aria-selected="true" tabindex="0" data-tab-action="tab:lead:fork-1"',
        );
        expect(html).toContain('data-tab-action="fork"');
        expect(html).toContain('data-tab-action="diff" aria-pressed="true"');
        expect(html).toContain('data-tab-action="replay" aria-label="Replay prefix"');
        expect(html).toContain('data-tab-fork="fork:lead:fork-1"');
        expect(html).toContain('data-tab-step aria-live="polite">2/2');

        const unsafe = tabPanelHTML({
            model: { tabs: [{ ...main, label: '<img>' }], active: main.id },
        });
        expect(unsafe).toContain('&lt;img&gt;');
        expect(unsafe).not.toContain('<img>');
    });
});
