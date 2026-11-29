// Guards the committed session captures: every declared shot must be a valid PNG at the declared
// viewport size and appear in the screenshot studio. Pixel hashes vary with animation timing.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SESSION_SHOTS } from '../app/pi-durable/src/session-shots';

const root = resolve(import.meta.dirname, '..');
const studio = readFileSync(resolve(root, 'docs/screenshots/pi-durable-index.html'), 'utf8');
const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const viewport = { width: 1600, height: 1000 };
for (const shot of SESSION_SHOTS) {
    const path = resolve(root, 'docs/screenshots', shot.file);
    const png = readFileSync(path);
    if (!png.subarray(0, 8).equals(signature)) throw new Error(`${shot.file} is not a PNG`);
    if (png.readUInt32BE(16) !== viewport.width || png.readUInt32BE(20) !== viewport.height)
        throw new Error(`${shot.file} has the wrong viewport size`);
    if (!studio.includes(shot.file)) throw new Error(`${shot.file} is missing from the studio`);
}
console.log(`session shot check passed: ${SESSION_SHOTS.length} captures match their declarations`);
