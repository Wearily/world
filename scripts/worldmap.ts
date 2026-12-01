// Renders a world to a PNG (1 px per tile, biome colours + hillshade + rivers) and
// prints biome shares. For tuning worldgen without a browser.
//
//   npm run worldmap -- <seed> [out.png] [size]
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { deflateSync } from 'node:zlib';
import { BIOMES, isWater } from '../src/sim/biomes.ts';
import { generateWorld, SEA_LEVEL } from '../src/sim/worldgen.ts';

const seed = process.argv[2] ?? 'adrian';
const out = process.argv[3] ?? `shots/world-${seed}.png`;
const size = Number(process.argv[4] ?? 640);
const w = generateWorld(seed, size, size);

const px = new Uint8Array(w.width * w.height * 3);
for (let y = 0; y < w.height; y++) {
  for (let x = 0; x < w.width; x++) {
    const i = y * w.width + x;
    const b = w.biome[i];
    let [r, g, bl] = BIOMES[b as keyof typeof BIOMES].palette[1];
    if (w.river[i]) [r, g, bl] = [53, 132, 179];
    if (!isWater(b) && x > 0 && y > 0) {
      const d = w.elevation[i] - w.elevation[i - w.width - 1];
      const s = 1 + Math.max(-0.2, Math.min(0.2, d * 8));
      r *= s; g *= s; bl *= s;
    }
    px.set([Math.min(255, r), Math.min(255, g), Math.min(255, bl)], i * 3);
  }
}
writePng(out, w.width, w.height, px);

const land = w.biome.length * w.stats.landFraction;
const rows = w.stats.biomeCounts
  .map((n, b) => [BIOMES[b as keyof typeof BIOMES].name, n] as const)
  .filter(([, n]) => n > 0)
  .sort((a, b) => b[1] - a[1])
  .map(([name, n]) => `${name.padEnd(22)} ${((n / land) * 100).toFixed(1).padStart(5)}% of land`);
console.log(`seed "${seed}" ${w.width}² · land ${(w.stats.landFraction * 100).toFixed(0)}% · rivers ${w.stats.riverTiles} · lakes ${w.stats.lakeTiles} · wind ${(w.windAngle * 180 / Math.PI).toFixed(0)}° · ${w.stats.genMs} ms`);
console.log(rows.join('\n'));
void SEA_LEVEL;

function writePng(path: string, width: number, height: number, rgb: Uint8Array) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 3 + 1)] = 0;
    Buffer.from(rgb.buffer, y * width * 3, width * 3).copy(raw, y * (width * 3 + 1) + 1);
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]));
}
