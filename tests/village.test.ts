// Village life between hamlets: stock raids (forced, since herds are rare in short runs).
import { describe, expect, it } from 'vitest';
import { createEcology } from '../src/sim/ecology';
import { createFauna } from '../src/sim/fauna';
import { SPECIES } from '../src/sim/species';
import { _test, addPerson, computeFamilies, createSociety, settleIn } from '../src/sim/people';
import { generateWorld } from '../src/sim/worldgen';

describe('stock raids', () => {
  it('a hostile band drives off beasts from a herd, and the victim remembers', () => {
    const world = generateWorld('adrian');
    const eco = createEcology(world), fauna = createFauna(world);
    const s = createSociety(world, eco, fauna);
    settleIn(s, world);
    const c0 = _test.campOf(s, s.bands[0])!;
    for (let k = 0; k < 20; k++) addPerson(s, c0.x + (k % 5) * 0.3, c0.y + 0.5, k % 2, 20 + k);
    computeFamilies(s);
    _test.maybeSplit(s, world, eco, fauna, s.bands[0], 40);
    expect(s.bands.length).toBe(2);
    const [a, b] = s.bands;
    const ca = _test.campOf(s, a)!;
    // the daughter band in a camp of its own, a day's walk off
    if (b.camp === a.camp) { s.camps.push({ ...structuredClone(ca), id: s.camps.length, x: ca.x + 20, structures: [] }); b.camp = s.camps.length - 1; }
    const cb = _test.campOf(s, b)!;
    expect(cb).not.toBe(ca);
    const goat = Math.max(0, SPECIES.findIndex((x) => x.key === 'goat'));
    cb.herd = { species: goat, n: 12 };
    let total = 12;
    for (let k = 0; k < 10; k++) {
      _test.stockRaid(s, a, b, 50 + k);
      expect(cb.herd!.n).toBeGreaterThanOrEqual(1);
      expect(cb.herd!.n).toBeLessThanOrEqual(total);
      total = cb.herd!.n;
      expect(Number.isFinite(ca.meat)).toBe(true);
    }
    expect(total).toBeLessThan(12);
    expect(b.raided).toBeGreaterThan(0);
    expect(b.affinity[a.id]).toBeLessThan(0);
    expect(s.events.some((e) => /drove off/.test(e.text))).toBe(true);
  });
});

describe('migration', () => {
  it('a band under pressure with word of good land treks there over several days', async () => {
    const { TICKS_PER_DAY } = await import('../src/sim/clock');
    const { createWeather, updateWeather } = await import('../src/sim/climate');
    const { stepEcology } = await import('../src/sim/ecology');
    const { stepFauna } = await import('../src/sim/fauna');
    const { stepSociety, landKnownShare, livingCount } = await import('../src/sim/people');
    const world = generateWorld('adrian');
    const wx = createWeather(world), eco = createEcology(world), fauna = createFauna(world);
    const s = createSociety(world, eco, fauna);
    settleIn(s, world);
    const b = s.bands[0];
    expect(landKnownShare(world, b)).toBeGreaterThan(0);
    // the start of a spring: let them settle in a few days first
    let tick = 0;
    const run = (days: number) => { for (let k = 0; k < days * TICKS_PER_DAY; k++) { tick++; updateWeather(wx, tick); stepEcology(eco, world, wx, tick); stepFauna(fauna, world, eco, tick); stepSociety(s, world, eco, fauna, tick); } };
    run(6);
    const c = _test.campOf(s, b)!;
    // a far good place: the best camp ground 60–90 tiles off
    let best = { x: 0, y: 0, d: 0, sc: 0.5 };
    for (let k = 0; k < 600; k++) {
      const a = k * 2.399, d = 60 + (k % 30);
      const x = c.x + Math.cos(a) * d, y = c.y + Math.sin(a) * d;
      const i = Math.floor(y) * world.width + Math.floor(x);
      if (x > 0 && y > 0 && x < world.width && y < world.height && world.elevation[i] > 0.42 && _test.reachable(world, c.x, c.y, x, y)) {
        const sc = _test.farScore(s, world, eco, fauna, x, y);
        if (sc > best.sc) best = { x, y, d, sc };
      }
    }
    expect(best.d).toBeGreaterThan(0);
    b.report = { x: best.x, y: best.y, score: 5, day: 6 };
    b.stress = 0.9;
    s.move = null; b.move = null;
    const startTicks = tick;
    _test.forceTrek(s, world, eco, fauna, 6);
    expect((s as { move: { long?: boolean } | null }).move?.long).toBe(true);
    run(14);
    const now = _test.campOf(s, s.bands[0]);
    expect(livingCount(s)).toBeGreaterThan(8);
    expect(now).toBeTruthy();
    expect(Math.hypot(now!.x - c.x, now!.y - c.y)).toBeGreaterThan(30);
    expect(s.events.some((e) => /days on the trail/.test(e.text))).toBe(true);
    expect(tick - startTicks).toBeGreaterThan(0);
  }, 120000);
});
