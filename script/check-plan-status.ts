// A backlog row must agree with the progress that records its landing. This catches the S3-style
// stale "unused"/"deferred" note that survives a later "landed" entry in another section.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const plan = readFileSync(resolve(root, 'docs/todo/TODO23.md'), 'utf8');
const lines = plan.split('\n');

const landed = new Set<string>();
const addID = (id: string): void => void landed.add(id);
const addRange = (letter: string, from: number, to: number): void => {
    for (let index = from; index <= to; index++) addID(`${letter}${index}`);
};

for (const line of lines) {
    if (!/landed/i.test(line)) continue;
    for (const match of line.matchAll(/\b([A-Z])(\d+)\s*[–-]\s*\1?(\d+)\b/g))
        addRange(match[1]!, Number(match[2]), Number(match[3]));
    for (const match of line.matchAll(/\b([A-Z])(\d+)\b/g)) addID(`${match[1]}${match[2]}`);
}

const statusPattern = /^(Landed|P[012]|Open|Deferred|Idle|Proposed)/;
const rows = lines.flatMap((line) => {
    if (!line.startsWith('|')) return [];
    const cells = line
        .split('|')
        .slice(1, -1)
        .map((cell) => cell.trim());
    const id = cells[0]?.match(/^([A-Z]\d+)\b/)?.[1];
    if (!id) return [];
    const statusCell = cells.slice(1, 4).find((cell) => statusPattern.test(cell));
    return statusCell ? [{ id, status: statusCell }] : [];
});

const issues: string[] = [];
for (const { id, status } of rows) {
    const isLanded = status.startsWith('Landed');
    if (isLanded && !landed.has(id))
        issues.push(`${id} is marked landed but no progress records it`);
    if (!isLanded && landed.has(id))
        issues.push(`${id} says "${status}" but progress records it as landed`);
}

if (issues.length) throw new Error(`plan status drift:\n- ${issues.join('\n- ')}`);
console.log(`plan status check passed: ${rows.length} status rows agree with progress`);
