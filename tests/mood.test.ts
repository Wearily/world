import { describe, expect, it } from 'vitest';
import { START_TICK } from '../src/sim/clock';
import { createEcology, stepEcology } from '../src/sim/ecology';
import { createFauna, stepFauna } from '../src/sim/fauna';
import { createWeather, updateWeather } from '../src/sim/climate';
import { _test, createSociety, moodFactors, settleIn, stepSociety } from '../src/sim/people';
import { generateWorld } from '../src/sim/worldgen';

describe('happiness', () => {
  const band = () => {
    const world = generateWorld('adrian');
    const eco = createEcology(world), fauna = createFauna(world);
    const s = createSociety(world, eco, fauna);
    settleIn(s, world);
    return { world, eco, fauna, s };
  };
  it('follows real causes: hunger, cold, grief and captivity pull it down; a partner, friends and good news lift it', () => {
    const { s } = band();
    const a = [...Array(s.n).keys()].filter((i) => s.alive[i] && s.age[i] > 20 * 40);
    const [i, j] = a;
    const sum = (k: number) => moodFactors(s, k, 10).reduce((t, [, v]) => t + v, 0);
    s.energy[i] = 0.9; s.energy[j] = 0.9;
    const base = sum(i);
    s.energy[i] = 0.15; s.cold[i] = 0.4; s.grief[i] = 3;
    expect(sum(i)).toBeLessThan(base - 0.4);
    expect(moodFactors(s, i, 10).map(([w]) => w)).toEqual(expect.arrayContaining(['hungry', 'cold', 'grieving']));
    s.captive[j] = 1;
    expect(sum(j)).toBeLessThan(base - 0.25);
    s.captive[j] = -1; s.cheer[j] = 8; s.cheerWhy[j] = 2;
    expect(sum(j)).toBeGreaterThan(base + 0.1);
    expect(moodFactors(s, j, 10).map(([w]) => w)).toContain('a new child');
  });
  it('moves slowly, stays in 0..1, and a miserable band blames its leader', () => {
    const { s } = band();
    const b = s.bands[0];
    const ppl = [...Array(s.n).keys()].filter((i) => s.alive[i]);
    for (const i of ppl) { s.energy[i] = 0.05; s.grief[i] = 5; s.cold[i] = 1; }
    _test.moodDaily(s, 10);
    for (const i of ppl) { expect(s.mood[i]).toBeGreaterThan(0.3); expect(s.mood[i]).toBeLessThan(0.55); } // one bad day is not a bad life
    b.leader = ppl.find((i) => s.age[i] > 20 * 40)!;
    s.standing[b.leader] = 0.8;
    for (let d = 11; d < 40; d++) { for (const i of ppl) { s.energy[i] = 0.05; s.grief[i] = 5; s.cold[i] = 1; } _test.moodDaily(s, d); }
    for (const i of ppl) { expect(Number.isFinite(s.mood[i])).toBe(true); expect(s.mood[i]).toBeGreaterThanOrEqual(0); expect(s.mood[i]).toBeLessThan(0.15); }
    expect(b.mood!).toBeLessThan(0.2);
    expect(s.standing[b.leader]).toBeLessThan(0.6);
  });
  it('stays bounded and finite over a season of real life', () => {
    const { world, eco, fauna, s } = band();
    const wx = createWeather(world);
    for (let t = START_TICK + 1; t <= START_TICK + 240 * 12; t++) { updateWeather(wx, t); stepEcology(eco, world, wx, t); stepFauna(fauna, world, eco, t); stepSociety(s, world, eco, fauna, t); }
    for (let i = 0; i < s.n; i++) if (s.alive[i]) { expect(Number.isFinite(s.mood[i])).toBe(true); expect(s.mood[i] >= 0 && s.mood[i] <= 1).toBe(true); }
    expect(s.bands[0].mood).toBeGreaterThan(0.2);
  }, 60000);
});
