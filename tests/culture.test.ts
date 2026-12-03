import { describe, expect, it } from 'vitest';
import { chooseHouse, chooseLayout, driftWays, identity, landAround, markWay, newCulture, W } from '../src/sim/culture';
import { createEcology } from '../src/sim/ecology';
import { mulberry32 } from '../src/sim/rng';
import { isWater } from '../src/sim/biomes';
import { generateWorld } from '../src/sim/worldgen';

describe('culture', () => {
  it('the land decides how people build: one island gives several house forms and layouts', () => {
    const w = generateWorld('adrian');
    const eco = createEcology(w);
    const r = mulberry32(7);
    const walls = new Set<number>(), layouts = new Set<number>();
    for (let k = 0; k < 400 && walls.size < 6; k++) {
      const x = Math.floor(r() * w.width), y = Math.floor(r() * w.height);
      if (isWater(w.biome[y * w.width + x])) continue;
      const land = landAround(w, eco.trees, x, y);
      for (const v of Object.values(land)) expect(Number.isFinite(v)).toBe(true);
      walls.add(chooseHouse(land, r).wall);
      layouts.add(chooseLayout(land, newCulture(), r));
    }
    expect(walls.size).toBeGreaterThanOrEqual(3);
    expect(layouts.size).toBeGreaterThanOrEqual(2);
  });
  it('ways follow what a band does, stay in 0..1, and name it', () => {
    const c = newCulture();
    const now = [0.9, 0, 0.2, 0.1, 0, 0, 0, 0];
    for (let d = 0; d < 40 * 6; d++) driftWays(c, now, 40);
    expect(c.ways[W.sea]).toBeGreaterThan(0.7);
    expect(identity(c)).toBe('fisher folk');
    for (let k = 0; k < 50; k++) markWay(c, 'war', 0.2);
    expect(c.ways[W.war]).toBe(1);
    expect(identity(c)).toContain('raiders');
    for (let d = 0; d < 40 * 12; d++) driftWays(c, now, 40);
    expect(c.ways[W.war]).toBeLessThan(0.05); // deeds fade if not repeated
    for (const v of c.ways) expect(v >= 0 && v <= 1).toBe(true);
  });
});
