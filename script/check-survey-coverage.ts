// The survey disposition must stay complete and cited. Every `## N.` section in the survey needs
// one row in docs/capability-map.md, and every covered or partial row must name a real source file.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const survey = readFileSync(resolve(root, 'docs/todo/archive/TODO23.survey.md'), 'utf8');
const map = readFileSync(resolve(root, 'docs/capability-map.md'), 'utf8');
const sections = [...survey.matchAll(/^## (\d+)\. /gm)].map((match) => match[1]!);

const rows = map.split('\n').flatMap((line) => {
    if (!line.startsWith('| §')) return [];
    const cells = line
        .split('|')
        .slice(1, -1)
        .map((cell) => cell.trim());
    return cells.length >= 4
        ? [{ section: `§${cells[0]!.slice(1)}`, status: cells[2]!, basis: cells[3]! }]
        : [];
});

const failures: string[] = [];
const seen = new Set<string>();
for (const section of sections.map((value) => `§${value}`)) {
    const matches = rows.filter((row) => row.section === section);
    if (matches.length !== 1)
        failures.push(`${section}: expected one capability-map row, found ${matches.length}`);
    seen.add(section);
}
for (const row of rows) {
    if (!seen.has(row.section)) failures.push(`${row.section}: no matching survey section`);
    if (row.status !== 'covered' && row.status !== 'partial') continue;
    const cited = [...row.basis.matchAll(/`([^`]+?)(?::\d+(?:-\d+)?)?`/g)]
        .map((match) => match[1]!)
        .some((path) => existsSync(resolve(root, path)));
    if (!cited) failures.push(`${row.section}: ${row.status} row has no existing source citation`);
}

if (failures.length) throw new Error(`survey coverage check failed:\n  ${failures.join('\n  ')}`);
const cited = rows.filter((row) => row.status === 'covered' || row.status === 'partial').length;
console.log(`survey coverage check passed: ${sections.length} sections, ${cited} cited rows`);
