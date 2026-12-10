import { describe, expect, it } from 'vitest';
import { DAYS_PER_YEAR } from '../src/sim/clock';
import { climateCold, coldSpell, dimYear } from '../src/sim/climate';

// The cold of the age: a pure function of the seed and the day (nothing saved), never warmer than
// normal, bounded, with cold spells and years without a summer at sane rates.
describe('climate: cold spells and dim years', () => {
  const seeds = ['adrian', 'warm42', 'moor2', 'pixel', 'a', 'b', 'c', 'd'];

  it('is bounded, never warm, and pure', () => {
    for (const seed of seeds) {
      for (let day = 0; day < 300 * DAYS_PER_YEAR; day += 7) {
        const c = climateCold(seed, day), sp = coldSpell(seed, day);
        expect(Number.isFinite(c)).toBe(true);
        expect(c).toBeLessThanOrEqual(0);
        expect(c).toBeGreaterThanOrEqual(-0.14 - 1e-9);
        expect(sp).toBeGreaterThanOrEqual(0);
        expect(sp).toBeLessThanOrEqual(1);
      }
      expect(climateCold(seed, 4321.5)).toBe(climateCold(seed, 4321.5));
    }
  });

  it('spares the first years, then comes now and then', () => {
    let spell = 0, dim = 0, years = 0;
    for (const seed of seeds) {
      for (let y = 0; y < 10; y++) expect(climateCold(seed, y * DAYS_PER_YEAR + 20)).toBe(0);
      for (let y = 0; y < 300; y++, years++) {
        if (coldSpell(seed, y * DAYS_PER_YEAR + 20) > 0.3) spell++;
        if (dimYear(seed, y)) dim++;
      }
    }
    // cold spells: a minority of the centuries; dim years about one in a hundred
    expect(spell / years).toBeGreaterThan(0.005);
    expect(spell / years).toBeLessThan(0.2);
    expect(dim / years).toBeGreaterThan(0.002);
    expect(dim / years).toBeLessThan(0.03);
  });
});
