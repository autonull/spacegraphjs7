import { deflateSync } from 'node:zlib';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

/**
 * The installed app's icons: one square of four plates on the app's own
 * colours, drawn twice (a regular icon and a padded maskable one) and
 * encoded to PNG with `node:zlib`, so the shell needs no image package.
 */

const OUT = resolve(import.meta.dirname, '../public');
const COLORS = {
    bg: [0x0e, 0x10, 0x13],
    plate: [0x1b, 0x1f, 0x24],
    head: [0x30, 0x35, 0x3c],
    accent: [0x7c, 0xc4, 0xff],
} as const;

type Rgb = readonly [number, number, number];

const fill = (pixels: Buffer, size: number, rect: number[], color: Rgb): void => {
    const [x0, y0, x1, y1] = rect;
    for (let y = Math.max(0, Math.round(y0)); y < Math.min(size, Math.round(y1)); y += 1) {
        for (let x = Math.max(0, Math.round(x0)); x < Math.min(size, Math.round(x1)); x += 1) {
            const at = (y * size + x) * 4;
            pixels[at] = color[0];
            pixels[at + 1] = color[1];
            pixels[at + 2] = color[2];
            pixels[at + 3] = 0xff;
        }
    }
};

const draw = (size: number, pad: number): Buffer => {
    const pixels = Buffer.alloc(size * size * 4);
    fill(pixels, size, [0, 0, size, size], COLORS.bg);
    const inner = size - pad * 2;
    const gap = inner * 0.09;
    const cell = (inner - gap) / 2;
    const border = Math.max(2, Math.round(size * 0.012));
    const head = Math.round(cell * 0.16);
    for (const [column, row] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
    ] as const) {
        const x = pad + column * (cell + gap);
        const y = pad + row * (cell + gap);
        fill(pixels, size, [x, y, x + cell, y + cell], COLORS.plate);
        fill(pixels, size, [x, y, x + cell, y + head], COLORS.head);
        fill(pixels, size, [x, y, x + cell, y + border], COLORS.accent);
        fill(pixels, size, [x, y, x + border, y + cell], COLORS.accent);
        fill(pixels, size, [x + cell - border, y, x + cell, y + cell], COLORS.accent);
        fill(pixels, size, [x, y + cell - border, x + cell, y + cell], COLORS.accent);
    }
    return pixels;
};

const CRC = Array.from({ length: 256 }, (_, index) => {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    return value >>> 0;
});

const crc32 = (buffer: Buffer): number => {
    let value = 0xffffffff;
    for (const byte of buffer) value = CRC[(value ^ byte) & 0xff]! ^ (value >>> 8);
    return (value ^ 0xffffffff) >>> 0;
};

const chunk = (type: string, data: Buffer): Buffer => {
    const head = Buffer.alloc(4);
    head.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([head, body, crc]);
};

const png = (pixels: Buffer, size: number): Buffer => {
    const stride = size * 4;
    const raw = Buffer.alloc((stride + 1) * size);
    for (let y = 0; y < size; y += 1)
        pixels.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
    const header = Buffer.alloc(13);
    header.writeUInt32BE(size, 0);
    header.writeUInt32BE(size, 4);
    header.set([8, 6, 0, 0, 0], 8);
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk('IHDR', header),
        chunk('IDAT', deflateSync(raw)),
        chunk('IEND', Buffer.alloc(0)),
    ]);
};

for (const [name, size, pad] of [
    ['icon-192.png', 192, 0.1],
    ['icon-512.png', 512, 0.1],
    // A maskable icon keeps its content inside the 80% safe circle, so
    // the launcher mask never clips a plate: the same artwork pads further.
    ['icon-512-maskable.png', 512, 0.16],
] as const) {
    await writeFile(resolve(OUT, name), png(draw(size, size * pad), size));
}
console.log(`icons written to ${OUT}`);
