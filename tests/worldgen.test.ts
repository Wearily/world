// Invariant tests for world generation, run headless with Vitest.
import { describe, expect, it } from 'vitest';
import { Biome, isOcean } from '../src/sim/biomes';
import { SEA_LEVEL, generateWorld } from '../src/sim/worldgen';

const SEEDS = ['adrian', 'a', 'b', 'c', '42', 'island', 'xyz', 'pixel'];

describe('worldgen', () => {
  it('is deterministic for a seed', () => {
    const a = generateWorld('adrian', 128, 128);
    const b = generateWorld('adrian', 128, 128);
    expect(a.biome).toEqual(b.biome);
    expect(a.river).toEqual(b.river);
  });

  it('differs between seeds', () => {
    expect(generateWorld('a', 128, 128).biome).not.toEqual(generateWorld('b', 128, 128).biome);
  });

  it.each(SEEDS)('seed %s: map edge is ocean and land fraction is sane', (seed) => {
    const w = generateWorld(seed);
    for (let x = 0; x < w.width; x++) {
      expect(isOcean(w.biome[x])).toBe(true);
      expect(isOcean(w.biome[(w.height - 1) * w.width + x])).toBe(true);
    }
    for (let y = 0; y < w.height; y++) {
      expect(isOcean(w.biome[y * w.width])).toBe(true);
      expect(isOcean(w.biome[y * w.width + w.width - 1])).toBe(true);
    }
    expect(w.stats.landFraction).toBeGreaterThan(0.2);
    expect(w.stats.landFraction).toBeLessThan(0.6);
  });

  it.each(SEEDS)('seed %s: every river drains to the sea', (seed) => {
    const w = generateWorld(seed);
    expect(w.stats.riverTiles).toBeGreaterThan(0);
    for (let i = 0; i < w.river.length; i++) {
      if (!w.river[i]) continue;
      let cur = i, steps = 0;
      while (w.elevation[cur] >= SEA_LEVEL) {
        cur = w.flow[cur];
        expect(cur).toBeGreaterThanOrEqual(0);
        if (++steps > w.river.length) throw new Error('flow cycle');
      }
    }
  });

  it('produces a mix of biomes', () => {
    const w = generateWorld('adrian');
    const seen = new Set(w.biome);
    for (const b of [Biome.Beach, Biome.Forest, Biome.Mountain, Biome.Grassland]) expect(seen.has(b)).toBe(true);
    expect(seen.size).toBeGreaterThanOrEqual(9);
  });
});
