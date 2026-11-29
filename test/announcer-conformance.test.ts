import { describe, expect, test } from 'vitest';
import { announcerConformance } from '../src/a11y/announcer-conformance';

describe('shared announcer conformance', () => {
    for (const conformanceCase of announcerConformance()) {
        test(conformanceCase.name, conformanceCase.check);
    }
});

test('conformance covers the channel both apps mount', () => {
    expect(announcerConformance().map((entry) => entry.name)).toEqual([
        'queues a message and keeps the last text',
        're-announces an identical message through a fresh mutation',
        'queues rapid messages in order',
        'drops queued work and clears the region on destroy',
    ]);
});
