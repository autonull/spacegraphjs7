// Committed SHA-256 hashes of each domain fixture's event-to-op stream. A refactor that changes an
// observable op shape must update the golden file deliberately with `--write`, not pass unnoticed.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DataEventMapper } from '../packages/domain/data/src/mapping.ts';
import { fixtureEvents as dataEvents } from '../packages/domain/data/src/fixture.ts';
import { FilesystemEventMapper } from '../packages/domain/filesystem/src/mapping.ts';
import { fixtureEvents as filesystemEvents } from '../packages/domain/filesystem/src/fixture.ts';
import { fixtureSnapshot } from '../packages/domain/source/src/fixture.ts';
import { SourceEventMapper } from '../packages/domain/source/src/mapping.ts';
import { snapshotEvents } from '../packages/domain/source/src/snapshot.ts';
import { WorkflowEventMapper } from '../packages/domain/workflow/src/mapping.ts';
import { fixtureEvents as workflowEvents } from '../packages/domain/workflow/src/fixture.ts';

const golden = resolve(import.meta.dirname, 'op-shapes.json');
type Hashes = Record<string, string>;
const expected = JSON.parse(readFileSync(golden, 'utf8')) as Hashes;

const streams = {
    data: () => {
        const mapper = new DataEventMapper();
        return dataEvents().flatMap((event) => mapper.map(event));
    },
    filesystem: () => {
        const mapper = new FilesystemEventMapper();
        return filesystemEvents().flatMap((event) => mapper.map(event));
    },
    source: () => {
        const mapper = new SourceEventMapper();
        return snapshotEvents(fixtureSnapshot()).flatMap((event) => mapper.map(event));
    },
    workflow: () => {
        const mapper = new WorkflowEventMapper();
        return workflowEvents().flatMap((event) => mapper.map(event));
    },
};

const actual: Hashes = Object.fromEntries(
    Object.entries(streams).map(([domain, stream]) => [
        domain,
        createHash('sha256').update(JSON.stringify(stream())).digest('hex'),
    ]),
);

if (process.argv.includes('--write')) {
    writeFileSync(golden, `${JSON.stringify(actual, null, 2)}\n`);
} else {
    for (const [domain, hash] of Object.entries(actual)) {
        if (hash !== expected[domain])
            throw new Error(
                `${domain} op shape changed: expected ${expected[domain]}, got ${hash}`,
            );
    }
}
