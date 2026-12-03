// Invariant + balance tests for animals, run headless on a smaller map.
import { describe, expect, it } from 'vitest';
import { DAYS_PER_YEAR, TICKS_PER_DAY } from '../src/sim/clock';
import { createWeather, updateWeather } from '../src/sim/climate';
import { createEcology, stepEcology } from '../src/sim/ecology';
import { Cause, MAX_ANIMALS, chooseCast, createFauna, kill, recolonise, stepFauna, walkable, type Fauna } from '../src/sim/fauna';
import { SPECIES } from '../src/sim/species';
import { generateWorld } from '../src/sim/worldgen';

const SIZE = 260;

function run(seed: string, days: number, every?: (f: Fauna, day: number) => void) {
  const world = generateWorld(seed, SIZE, SIZE);
  const wx = createWeather(world), eco = createEcology(world), fauna = createFauna(world);
  for (let tick = 1; tick <= days * TICKS_PER_DAY; tick++) {
    updateWeather(wx, tick);
    stepEcology(eco, world, wx, tick);
    stepFauna(fauna, world, eco, tick);
    if (every && tick % TICKS_PER_DAY === 0) every(fauna, tick / TICKS_PER_DAY);
  }
  return { world, fauna };
}

describe('fauna', () => {
  it('is deterministic', () => {
    const a = run('det', 6).fauna, b = run('det', 6).fauna;
    expect(a.n).toBe(b.n);
    expect(a.x.slice(0, a.n)).toEqual(b.x.slice(0, b.n));
    expect(a.count).toEqual(b.count);
  });

  it.each(['adrian', 'warm42', 'b'])('seed %s: a sensible cast', (seed) => {
    const world = generateWorld(seed, SIZE, SIZE);
    const { cast } = chooseCast(world);
    const keys = new Set(cast.map((s) => SPECIES[s].key));
    const plantEaters = cast.filter((s) => SPECIES[s].prey.length === 0);
    expect(plantEaters.length).toBeGreaterThanOrEqual(3);
    // every hunter on the island has something to eat
    for (const s of cast) if (SPECIES[s].prey.length) expect(SPECIES[s].prey.some((p) => keys.has(p))).toBe(true);
  });

  it('different islands get different casts', () => {
    const casts = ['adrian', 'warm42', 'b', 'pixel'].map((s) => chooseCast(generateWorld(s, SIZE, SIZE)).cast.join(','));
    expect(new Set(casts).size).toBeGreaterThan(1);
  });

  describe.each(['adrian', 'warm42'])('seed %s over 2 years', (seed) => {
    const errors: string[] = [];
    const { world, fauna } = run(seed, DAYS_PER_YEAR * 2, (f) => {
      for (let i = 0; i < f.n; i++) {
        if (!f.alive[i]) continue;
        const sp = SPECIES[f.species[i]];
        if (!Number.isFinite(f.x[i]) || !Number.isFinite(f.y[i])) errors.push(`${sp.key} ${i} at NaN`);
        if (!(f.energy[i] >= 0 && f.energy[i] <= 1)) errors.push(`${sp.key} ${i} energy ${f.energy[i]}`);
        if (!(f.thirst[i] >= 0 && f.thirst[i] <= 1)) errors.push(`${sp.key} ${i} thirst ${f.thirst[i]}`);
        if (errors.length > 5) return;
      }
    });

    it('keeps positions finite and needs in 0..1', () => expect(errors).toEqual([]));

    it('animals stand on ground they can walk on', () => {
      let bad = 0, n = 0;
      for (let i = 0; i < fauna.n; i++) {
        if (!fauna.alive[i]) continue;
        n++;
        if (!walkable(SPECIES[fauna.species[i]], world, fauna.x[i], fauna.y[i])) bad++;
      }
      expect(bad / Math.max(1, n)).toBeLessThan(0.01);
    });

    it('populations stay bounded and the cast mostly survives', () => {
      let total = 0, present = 0;
      for (const s of fauna.cast) {
        total += fauna.count[s];
        if (fauna.count[s] > 0) present++;
        expect(fauna.count[s], SPECIES[s].key).toBeLessThanOrEqual(fauna.capPop[s] + SPECIES[s].litter[1] * 20);
      }
      expect(total).toBeLessThan(MAX_ANIMALS);
      expect(present / fauna.cast.length).toBeGreaterThanOrEqual(0.75);
    });

    it('a species that dies out is back after the seasonal migrant check', () => {
      const w = generateWorld(seed, SIZE, SIZE);
      const wx = createWeather(w), eco = createEcology(w), f = createFauna(w);
      const s = f.cast[0];
      for (let i = 0; i < f.n; i++) if (f.species[i] === s) { f.alive[i] = 0; f.count[s]--; f.free.push(i); }
      expect(f.count[s]).toBe(0);
      for (let tick = 1; tick <= TICKS_PER_DAY * 3; tick++) { updateWeather(wx, tick); stepEcology(eco, w, wx, tick); stepFauna(f, w, eco, tick); }
      expect(f.count[s]).toBeGreaterThan(0);
    });

    it('life happens: births, and hunters make kills', () => {
      const births = fauna.cast.reduce((a, s) => a + fauna.births[s], 0);
      expect(births).toBeGreaterThan(20);
      const hunters = fauna.cast.filter((s) => SPECIES[s].prey.length && !SPECIES[s].fishes);
      if (hunters.length) expect(hunters.reduce((a, s) => a + fauna.hunts[s * 4 + 2], 0)).toBeGreaterThan(0);
    });
  });
});

describe('hunted out', () => {
  it('a species people hunted down to its last few gets no migrants; one that dwindled on its own does', () => {
    const world = generateWorld('adrian');
    const f = createFauna(world);
    const [a, b] = f.cast;
    const thin = (sp: number) => { let left = f.count[sp]; for (let i = 0; i < f.n && left > 2; i++) if (f.alive[i] && f.species[i] === sp) { kill(f, i, Cause.Age); left--; } };
    thin(a); thin(b);
    expect(f.count[a]).toBe(2);
    f.hunted[a] = 10; // people were still killing them
    recolonise(f, world);
    expect(f.gone[a]).toBe(1);
    expect(f.count[a]).toBe(2);
    expect(f.gone[b]).toBe(0);
    expect(f.count[b]).toBeGreaterThan(2); // migrants came
    recolonise(f, world);
    expect(f.count[a]).toBe(2); // and never do
  });
});
