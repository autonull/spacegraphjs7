import { createAnnouncer } from './announcer';

export type AnnouncerConformanceCase = {
    readonly name: string;
    readonly check: () => void;
};

type Harness = {
    readonly region: HTMLElement;
    readonly announce: (message: string) => void;
    readonly destroy: () => void;
    readonly tick: () => void;
};

const harness = (): Harness => {
    const region = document.createElement('div');
    const tasks: Array<() => void> = [];
    const announcer = createAnnouncer(region, {
        schedule: (run) => {
            tasks.push(run);
        },
    });
    return {
        region,
        announce: announcer.announce,
        destroy: announcer.destroy,
        tick: () => tasks.shift()?.(),
    };
};

const expectText = (region: HTMLElement, expected: string): void => {
    if (region.textContent !== expected)
        throw new Error(`expected announcer text "${expected}", got "${region.textContent}"`);
};

/** The contract of the one polite channel both apps share: queued, repeated and cancellable. */
export const announcerConformance = (): readonly AnnouncerConformanceCase[] => [
    {
        name: 'queues a message and keeps the last text',
        check: () => {
            const h = harness();
            h.announce('Ready');
            expectText(h.region, '');
            h.tick();
            expectText(h.region, 'Ready');
            h.destroy();
        },
    },
    {
        name: 're-announces an identical message through a fresh mutation',
        check: () => {
            const h = harness();
            h.announce('Saved');
            h.tick();
            expectText(h.region, 'Saved');
            h.announce('Saved');
            h.tick();
            expectText(h.region, '');
            h.tick();
            expectText(h.region, 'Saved');
            h.destroy();
        },
    },
    {
        name: 'queues rapid messages in order',
        check: () => {
            const h = harness();
            h.announce('First');
            h.announce('Second');
            h.tick();
            expectText(h.region, 'First');
            h.tick();
            expectText(h.region, '');
            h.tick();
            expectText(h.region, 'Second');
            h.destroy();
        },
    },
    {
        name: 'drops queued work and clears the region on destroy',
        check: () => {
            const h = harness();
            h.announce('Stale');
            h.destroy();
            h.tick();
            expectText(h.region, '');
        },
    },
];
