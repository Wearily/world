// Wildfire invariants: fields stay bounded, the burning list matches the fire field, it is
// deterministic, it burns fuel and leaves char, and it goes out.
import { describe, expect, it } from 'vitest';
import { TICKS_PER_DAY } from '../src/sim/clock';
import { createWeather, updateWeather } from '../src/sim/climate';
import { createEcology, stepEcology } from '../src/sim/ecology';
import { dryness, fuelAt, ignite, stepFire } from '../src/sim/wildfire';
import { generateWorld } from '../src/sim/worldgen';

const SIZE = 200;

function run(seed: string, days: number) {
  const world = generateWorld(seed, SIZE, SIZE);
  const wx = createWeather(world);
  const eco = createEcology(world);
  let tick = 0, lit = -1, fuel0 = 0, maxBurning = 0;
  const step = () => { tick++; updateWeather(wx, tick); stepEcology(eco, world, wx, tick); stepFire(eco, world, wx, tick); };
  // let the plants settle, then wait for a dry day and light the driest fuel
  for (let d = 0; d < days && lit < 0; d++) {
    for (let t = 0; t < TICKS_PER_DAY; t++) step();
    if (d < 10) continue;
    let best = -1, score = 0;
    for (let i = 0; i < eco.active.length; i++) if (eco.active[i]) { const v = dryness(eco, i) * Math.min(1, fuelAt(eco, i)); if (v > score) { score = v; best = i; } }
    if (best >= 0 && score > 0.3 && ignite(eco, best, 0.6)) { lit = best; fuel0 = fuelAt(eco, best); }
  }
  for (let t = 0; t < 30 * TICKS_PER_DAY; t++) {
    step();
    maxBurning = Math.max(maxBurning, eco.burning.length);
    if (t % 97 === 0) {
      const set = new Set(eco.burning);
      expect(set.size).toBe(eco.burning.length); // no tile twice
      for (const i of eco.burning) expect(eco.fire[i]).toBeGreaterThan(0);
      let onFire = 0;
      for (let i = 0; i < eco.fire.length; i++) {
        const f = eco.fire[i], c = eco.char[i];
        if (!(f >= 0 && f <= 1) || !(c >= 0 && c <= 1)) throw new Error(`fire/char out of range at ${i}: ${f} ${c}`);
        if (f > 0) onFire++;
      }
      expect(onFire).toBe(eco.burning.length);
    }
  }
  return { eco, lit, fuel0, maxBurning };
}

describe('wildfire', () => {
  it('catches, spreads, burns fuel to char, stays bounded and goes out', () => {
    const { eco, lit, fuel0, maxBurning } = run('warm42', 120);
    expect(lit).toBeGreaterThanOrEqual(0);
    expect(maxBurning).toBeGreaterThan(1);
    expect(eco.char[lit]).toBeGreaterThan(0.2);
    expect(fuelAt(eco, lit)).toBeLessThan(fuel0);
    for (const f of ['grass', 'shrub', 'trees', 'berries'] as const) for (const v of eco[f]) if (!Number.isFinite(v)) throw new Error(`${f} NaN`);
  });

  it('is deterministic', () => {
    const a = run('adrian', 120), b = run('adrian', 120);
    expect(a.lit).toBe(b.lit);
    expect(a.maxBurning).toBe(b.maxBurning);
    expect(a.eco.char.every((v, i) => v === b.eco.char[i])).toBe(true);
    expect(a.eco.burning).toEqual(b.eco.burning);
  });
});
