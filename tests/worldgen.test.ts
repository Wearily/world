// Invariant tests for world generation, run headless with Vitest.
import { describe, expect, it } from 'vitest';
import { BIOME_COUNT, Biome, isOcean, isWater } from '../src/sim/biomes';
import { DEFAULT_SIZE, SEA_LEVEL, generateWorld, type WorldData } from '../src/sim/worldgen';

const SEEDS = ['adrian', 'b', 'warm42', 'pixel'];
const cache = new Map<string, WorldData>();
const world = (seed: string) => {
  if (!cache.has(seed)) cache.set(seed, generateWorld(seed));
  return cache.get(seed)!;
};

describe('worldgen', () => {
  it('is deterministic for a seed', () => {
    const a = generateWorld('adrian', 160, 160);
    const b = generateWorld('adrian', 160, 160);
    expect(a.biome).toEqual(b.biome);
    expect(a.river).toEqual(b.river);
    expect(a.moisture).toEqual(b.moisture);
  });

  it('differs between seeds', () => {
    expect(generateWorld('a', 160, 160).biome).not.toEqual(generateWorld('b', 160, 160).biome);
  });

  it('defaults to the full map size', () => {
    expect(world('adrian').width).toBe(DEFAULT_SIZE);
  });

  describe.each(SEEDS)('seed %s', (seed) => {
    it('map edge is ocean and land is ~40%', () => {
      const w = world(seed);
      for (let x = 0; x < w.width; x++) {
        expect(isOcean(w.biome[x])).toBe(true);
        expect(isOcean(w.biome[(w.height - 1) * w.width + x])).toBe(true);
      }
      for (let y = 0; y < w.height; y++) {
        expect(isOcean(w.biome[y * w.width])).toBe(true);
        expect(isOcean(w.biome[y * w.width + w.width - 1])).toBe(true);
      }
      expect(w.stats.landFraction).toBeGreaterThan(0.35);
      expect(w.stats.landFraction).toBeLessThan(0.45);
    });

    it('fields are finite and in range', () => {
      const w = world(seed);
      for (let i = 0; i < w.biome.length; i++) {
        const e = w.elevation[i], m = w.moisture[i], t = w.temperature[i];
        if (!(e >= 0 && e <= 1 && m >= 0 && m <= 1 && t >= 0 && t <= 1)) throw new Error(`bad field at ${i}: e=${e} m=${m} t=${t}`);
        if (w.biome[i] >= BIOME_COUNT) throw new Error(`bad biome ${w.biome[i]} at ${i}`);
      }
    });

    it('ocean tiles are below sea level, land tiles above', () => {
      const w = world(seed);
      for (let i = 0; i < w.biome.length; i++) {
        const below = w.elevation[i] < SEA_LEVEL;
        if (below !== isOcean(w.biome[i])) throw new Error(`tile ${i}: elevation ${w.elevation[i]} but biome ${w.biome[i]}`);
      }
    });

    it('every river drains to the sea', () => {
      const w = world(seed);
      expect(w.stats.riverTiles).toBeGreaterThan(500);
      for (let i = 0; i < w.river.length; i++) {
        if (!w.river[i]) continue;
        let cur = i, steps = 0;
        while (w.elevation[cur] >= SEA_LEVEL) {
          cur = w.flow[cur];
          if (cur < 0) throw new Error(`river at ${i} has no outlet`);
          if (++steps > w.river.length) throw new Error('flow cycle');
        }
      }
    });

    it('lakes exist but do not swamp the island', () => {
      const w = world(seed);
      const land = w.biome.length * w.stats.landFraction;
      expect(w.stats.lakeTiles).toBeGreaterThan(0);
      expect(w.stats.lakeTiles / land).toBeLessThan(0.08);
    });

    it('is diverse: many biomes, none dominant', () => {
      const w = world(seed);
      const land = w.biome.length * w.stats.landFraction;
      let present = 0;
      for (let b = 0; b < BIOME_COUNT; b++) {
        if (isWater(b)) continue;
        const share = w.stats.biomeCounts[b] / land;
        if (share > 0.002) present++;
        expect(share, `biome ${b}`).toBeLessThan(0.25);
      }
      expect(present).toBeGreaterThanOrEqual(13);
    });

    it('has caves and rock overhangs, on walkable land beside rock', () => {
      const w = world(seed);
      let caves = 0, overhangs = 0;
      for (let i = 0; i < w.shelter.length; i++) {
        if (!w.shelter[i]) continue;
        if (w.shelter[i] === 2) caves++; else overhangs++;
        if (isWater(w.biome[i]) || w.biome[i] === Biome.Mountain || w.biome[i] === Biome.Snow) throw new Error(`shelter on ${w.biome[i]} at ${i}`);
      }
      expect(caves).toBeGreaterThan(5);
      expect(overhangs).toBeGreaterThan(5);
    });

    it('terrain: mostly walkable, some steep ground and cliffs, none in water', () => {
      const w = world(seed);
      const counts = [0, 0, 0, 0];
      let land = 0;
      for (let i = 0; i < w.terrain.length; i++) {
        if (isWater(w.biome[i])) { if (w.terrain[i]) throw new Error(`terrain on water at ${i}`); continue; }
        land++; counts[w.terrain[i]]++;
      }
      expect((counts[0] + counts[1]) / land).toBeGreaterThan(0.8);
      expect(counts[2] / land).toBeGreaterThan(0.02);
      expect(counts[3] / land).toBeGreaterThan(0.005);
      expect(counts[3] / land).toBeLessThan(0.06);
    });

    it('only ocean-side lowland is beach (no beaches around inland lakes)', () => {
      const w = world(seed);
      for (let i = 0; i < w.biome.length; i++) {
        if (w.biome[i] === Biome.Beach && w.coast[i] > 1) throw new Error(`inland beach at ${i}`);
      }
    });
  });
});
