// What the ground holds (docs/PROGRESSION.md §6.2): the causes of the metal ages and of trade.
// A bit mask per tile. Some things are common (clay by every river, copper in most hills), some rare
// by design (tin: none on many islands, one or two small lodes on others), some only on some islands
// (coal). Who can make bronze, who must trade for it and who never will comes from here.

import { Biome, isWater } from './biomes';
import { hash2 } from './rng';

export const ORE = { Copper: 1, Tin: 2, Iron: 4, Coal: 8, Clay: 16, Salt: 32 } as const;
export const ORE_NAMES: Record<number, string> = { 1: 'copper', 2: 'tin', 4: 'iron', 8: 'coal', 16: 'clay', 32: 'salt' };

interface Ground {
  width: number; height: number; seed: string;
  biome: Uint8Array; terrain: Uint8Array; river: Uint8Array; coast: Uint8Array; elevation: Float32Array; moisture: Float32Array; temperature: Float32Array;
}

const seedHash = (seed: string) => { let h = 2166136261; for (let k = 0; k < seed.length; k++) h = Math.imul(h ^ seed.charCodeAt(k), 16777619); return h >>> 0; };

/** Smooth value noise in 0..1 at `scale` tiles (bilinear over a hashed grid). */
function patch(x: number, y: number, scale: number, salt: number): number {
  const gx = x / scale, gy = y / scale, x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0;
  const v = (a: number, b: number) => hash2(a, b, salt);
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  return (v(x0, y0) * (1 - sx) + v(x0 + 1, y0) * sx) * (1 - sy) + (v(x0, y0 + 1) * (1 - sx) + v(x0 + 1, y0 + 1) * sx) * sy;
}

export function materials(g: Ground): Uint8Array {
  const { width, height } = g;
  const ore = new Uint8Array(width * height);
  const h = seedHash(g.seed);
  const salt = (k: number) => (h ^ Math.imul(k, 0x9e3779b1)) >>> 0;
  const hilly = (i: number) => {
    const b = g.biome[i];
    return g.terrain[i] >= 1 && (b === Biome.Mountain || b === Biome.Badlands || b === Biome.Cliffs || b === Biome.AlpineMeadow || b === Biome.Tundra || b === Biome.Heath || g.terrain[i] >= 2);
  };
  // coal on about half the islands; tin: none on a third, one lode on half, two on the rest
  const hasCoal = hash2(h & 0xffff, h >>> 16, 7001) < 0.5;
  const tinLodes = (() => { const r = hash2(h & 0xffff, h >>> 16, 7002); return r < 0.35 ? 0 : r < 0.8 ? 1 : 2; })();
  const hills: number[] = [];
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
    const i = y * width + x, b = g.biome[i];
    if (isWater(b)) continue;
    if (hilly(i)) {
      hills.push(i);
      if (patch(x, y, 14, salt(1)) > 0.72) ore[i] |= ORE.Copper;
      if (b === Biome.Badlands || patch(x, y, 18, salt(2)) > 0.8) ore[i] |= ORE.Iron; // red hill ore
    }
    if ((b === Biome.Bog || b === Biome.Marsh) && patch(x, y, 10, salt(3)) > 0.5) ore[i] |= ORE.Iron; // bog iron
    if (hasCoal && g.terrain[i] <= 1 && g.elevation[i] > 0.45 && patch(x, y, 22, salt(4)) > 0.8) ore[i] |= ORE.Coal;
    if (g.river[i] >= 1 || g.river[i - 1] >= 1 || g.river[i + 1] >= 1 || g.river[i - width] >= 1 || g.river[i + width] >= 1 || g.biome[i - 1] === Biome.Lake || g.biome[i + 1] === Biome.Lake || g.biome[i - width] === Biome.Lake || g.biome[i + width] === Biome.Lake) {
      if (patch(x, y, 8, salt(5)) > 0.35) ore[i] |= ORE.Clay;
    }
    // salt: dry warm shores to pan sea water, and salt marsh
    if (g.coast[i] <= 2 && ((g.temperature[i] > 0.5 && g.moisture[i] < 0.45 && (b === Biome.Beach || b === Biome.Dunes)) || b === Biome.Mangrove || (b === Biome.Marsh && g.coast[i] <= 1))) ore[i] |= ORE.Salt;
  }
  // tin lodes: a small cluster in the hills, placed by the seed
  for (let k = 0; k < tinLodes && hills.length; k++) {
    const c = hills[Math.floor(hash2(k, h & 0xffff, 7003) * hills.length)];
    const cx = c % width, cy = Math.floor(c / width);
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      const x = cx + dx, y = cy + dy;
      if (x < 0 || y < 0 || x >= width || y >= height || dx * dx + dy * dy > 9) continue;
      const i = y * width + x;
      if (!isWater(g.biome[i]) && g.terrain[i] >= 1) ore[i] |= ORE.Tin;
    }
  }
  return ore;
}

/** What lies within r tiles of (x, y), as a mask. */
export function oreNear(ore: Uint8Array, width: number, height: number, x: number, y: number, r: number): number {
  let m = 0;
  const x0 = Math.max(0, Math.floor(x - r)), x1 = Math.min(width - 1, Math.floor(x + r)), y0 = Math.max(0, Math.floor(y - r)), y1 = Math.min(height - 1, Math.floor(y + r));
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if ((tx - x) ** 2 + (ty - y) ** 2 <= r * r) m |= ore[ty * width + tx];
  return m;
}
