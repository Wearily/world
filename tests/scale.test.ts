// Stage B (docs/SCALE.md): people at home in a big band are stepped every few ticks for that much
// time. The parity check: a village run with and without it should eat, drink, tire and spend its
// days much the same, and the coarse run must stay deterministic and bounded.
import { describe, expect, it } from 'vitest';
import { TICKS_PER_DAY } from '../src/sim/clock';
import { createWeather, updateWeather } from '../src/sim/climate';
import { createEcology, stepEcology } from '../src/sim/ecology';
import { createFauna, stepFauna } from '../src/sim/fauna';
import { _test, addPerson, computeFamilies, createSociety, setHomeMin, settleIn, stepSociety } from '../src/sim/people';
import { generateWorld } from '../src/sim/worldgen';

const world = generateWorld('adrian');

function village(homeMin: number, days: number) {
  setHomeMin(homeMin);
  const wx = createWeather(world), eco = createEcology(world), fauna = createFauna(world);
  const s = createSociety(world, eco, fauna);
  settleIn(s, world);
  const b = s.bands[0], c = _test.campOf(s, b)!;
  for (let k = 0; k < 28; k++) {
    const m = addPerson(s, c.x + (k % 6) * 0.4, c.y + 1 + Math.floor(k / 6) * 0.4, 0, (18 + (k % 22)) * 40);
    const f = addPerson(s, c.x + (k % 6) * 0.4, c.y + 1.3 + Math.floor(k / 6) * 0.4, 1, (20 + (k % 22)) * 40);
    s.partner[m] = f; s.partner[f] = m;
    if (k % 2) { const ch = addPerson(s, c.x, c.y + 1, k % 4 === 1 ? 0 : 1, (3 + (k % 9)) * 40); s.mother[ch] = m; }
  }
  computeFamilies(s);
  c.base = true; c.food = 600;
  const fams = [...new Set([...Array(s.n).keys()].filter((i) => s.alive[i]).map((i) => s.family[i]))];
  fams.forEach((f, q) => { const a = (q / fams.length) * Math.PI * 2, r = 4 + Math.sqrt(fams.length); c.structures.push({ kind: 'house', x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r, progress: 1, angle: 0, owner: f }); });
  let home = 0, steps = 0, eSum = 0, tSum = 0, fSum = 0, nSum = 0;
  const time = new Map<number, number>();
  for (let t = 1; t <= days * TICKS_PER_DAY; t++) {
    updateWeather(wx, t); stepEcology(eco, world, wx, t); stepFauna(fauna, world, eco, t); stepSociety(s, world, eco, fauna, t);
    for (let i = 0; i < s.n; i++) if (s.alive[i]) { steps++; if (s.homeDay[i]) home++; time.set(s.task[i], (time.get(s.task[i]) ?? 0) + 1); }
    // needs averaged over the last half of the run (one moment is noise: who has just eaten)
    if (t > (days / 2) * TICKS_PER_DAY && t % 10 === 0) for (let i = 0; i < s.n; i++) if (s.alive[i]) { eSum += s.energy[i]; tSum += s.thirst[i]; fSum += s.fatigue[i]; nSum++; }
  }
  setHomeMin(40);
  const alive = [...Array(s.n).keys()].filter((i) => s.alive[i]);
  return { s, alive, home: home / steps, time, energy: eSum / nSum, thirst: tSum / nSum, fatigue: fSum / nSum, eaten: s.foodEaten, gathered: s.foodIn + s.foodField };
}

describe('home-day people (stage B)', () => {
  const DAYS = 6;
  const fine = village(Infinity, DAYS);
  const coarse = village(40, DAYS);

  it('most of a big band at home is stepped coarsely; none of a small band is', () => {
    expect(fine.home).toBe(0);
    expect(coarse.home).toBeGreaterThan(0.5);
  });

  it('needs, food and the shape of the day agree with stepping every tick', () => {
    expect(Math.abs(coarse.energy - fine.energy)).toBeLessThan(0.05);
    expect(Math.abs(coarse.thirst - fine.thirst)).toBeLessThan(0.05);
    expect(Math.abs(coarse.fatigue - fine.fatigue)).toBeLessThan(0.08);
    expect(coarse.eaten).toBeGreaterThan(fine.eaten * 0.75);
    expect(coarse.eaten).toBeLessThan(fine.eaten * 1.3);
    expect(Math.abs(coarse.alive.length - fine.alive.length)).toBeLessThanOrEqual(3);
    // share of person-ticks asleep, and out gathering
    const share = (r: typeof fine, task: number) => (r.time.get(task) ?? 0) / [...r.time.values()].reduce((a, b) => a + b, 0);
    for (const task of [1, 4]) expect(Math.abs(share(coarse, task) - share(fine, task))).toBeLessThan(0.06);
  });

  it('stays bounded, and the same seed gives the same history', () => {
    for (const i of coarse.alive) for (const f of [coarse.s.energy, coarse.s.thirst, coarse.s.health, coarse.s.x, coarse.s.y]) expect(Number.isFinite(f[i])).toBe(true);
    for (const i of coarse.alive) { expect(coarse.s.thirst[i]).toBeLessThanOrEqual(1); expect(coarse.s.health[i]).toBeLessThanOrEqual(1); }
    const again = village(40, DAYS);
    expect(again.s.x.slice(0, again.s.n)).toEqual(coarse.s.x.slice(0, coarse.s.n));
    expect(again.s.events).toEqual(coarse.s.events);
  });
});
