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
