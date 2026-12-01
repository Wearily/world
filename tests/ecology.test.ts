// Invariant tests for weather + ecology, run headless.
import { describe, expect, it } from 'vitest';
import { DAYS_PER_SEASON, DAYS_PER_YEAR, TICKS_PER_DAY, timeFromTick } from '../src/sim/clock';
import { createWeather, updateWeather } from '../src/sim/climate';
import { createEcology, ecologyStats, graze, stepEcology, type Ecology } from '../src/sim/ecology';
import { generateWorld, type WorldData } from '../src/sim/worldgen';

const SIZE = 200;
const DAY = TICKS_PER_DAY;

function run(seed: string, days: number, onDay?: (eco: Ecology, day: number) => void) {
  const world = generateWorld(seed, SIZE, SIZE);
  const wx = createWeather(world);
  const eco = createEcology(world);
  let rainSeen = 0;
  for (let tick = 1; tick <= days * DAY; tick++) {
    updateWeather(wx, tick);
    for (const r of wx.rain) {
      if (!(r >= 0 && r <= 1)) throw new Error(`rain out of range: ${r}`);
      rainSeen += r;
    }
    stepEcology(eco, world, wx, tick);
    if (tick % DAY === 0) onDay?.(eco, tick / DAY);
  }
  return { world, wx, eco, rainSeen };
}

const FIELDS = ['soil', 'snow', 'grass', 'shrub', 'trees', 'berries', 'vigor'] as const;

function checkFields(eco: Ecology, world: WorldData) {
  for (const f of FIELDS) {
    const a = eco[f];
    for (let i = 0; i < a.length; i++) {
      const v = a[i];
      if (!(v >= 0 && v <= 1)) throw new Error(`${f}[${i}] = ${v}`);
      if (!eco.active[i] && f !== 'vigor' && v !== 0) throw new Error(`${f} on inactive tile ${i} (biome ${world.biome[i]})`);
    }
  }
}

describe('ecology', () => {
  it('is deterministic', () => {
    const a = run('det', 30).eco, b = run('det', 30).eco;
    for (const f of FIELDS) expect(a[f]).toEqual(b[f]);
  });

  it('runs the whole map once per day', () => {
    const { eco } = run('days', 5);
    expect(eco.days).toBe(5);
    expect(eco.cursor).toBe(0);
  });

  describe.each(['adrian', 'warm42'])('seed %s over 3 years', (seed) => {
    const bySeason = new Map<string, ReturnType<typeof ecologyStats>[]>();
    const fieldErrors: string[] = [];
    const { world, eco, rainSeen } = run(seed, DAYS_PER_YEAR * 3, (e, day) => {
      if (day % 5 === 0) {
        for (const f of FIELDS) for (const v of e[f]) if (!(v >= 0 && v <= 1)) { fieldErrors.push(`${f} day ${day}: ${v}`); break; }
        const s = timeFromTick(day * DAY - 1).season;
        bySeason.set(s, [...(bySeason.get(s) ?? []), ecologyStats(e)]);
      }
    });
    const avg = (season: string, k: keyof ReturnType<typeof ecologyStats>) => {
      const l = bySeason.get(season)!;
      return l.reduce((a, s) => a + s[k], 0) / l.length;
    };

    it('keeps every field finite and in 0..1, and water tiles bare', () => {
      expect(fieldErrors).toEqual([]);
      checkFields(eco, world);
    });

    it('it rains', () => expect(rainSeen).toBeGreaterThan(0));

    it('has seasons: plants are more vigorous in summer than winter', () => {
      expect(avg('Summer', 'vigor')).toBeGreaterThan(avg('Winter', 'vigor') + 0.1);
    });

    it('snow builds in winter and mostly melts by summer', () => {
      expect(avg('Winter', 'snow')).toBeGreaterThan(avg('Summer', 'snow'));
    });

    it('berries come in late summer / autumn, not spring', () => {
      expect(avg('Autumn', 'berries')).toBeGreaterThan(avg('Spring', 'berries') + 0.02);
    });

    it('vegetation neither collapses nor explodes', () => {
      const s = ecologyStats(eco);
      expect(s.grass).toBeGreaterThan(0.15);
      expect(s.trees).toBeGreaterThan(0.15);
      expect(s.grass).toBeLessThan(0.9);
      const start = ecologyStats(createEcology(world));
      expect(Math.abs(s.trees - start.trees)).toBeLessThan(0.15);
    });
  });

  it('grazing removes exactly what it returns, and bare ground regrows', () => {
    const world = generateWorld('graze', SIZE, SIZE);
    const wx = createWeather(world);
    const eco = createEcology(world);
    // pick a grassy tile and eat it bare
    let i = 0, best = 0;
    for (let k = 0; k < eco.grass.length; k++) if (eco.capG[k] > best) { best = eco.capG[k]; i = k; }
    const before = eco.grass[i];
    const got = graze(eco, i, 'grass', 10);
    expect(got).toBeCloseTo(before, 6);
    expect(eco.grass[i]).toBe(0);
    for (let tick = 1; tick <= DAYS_PER_SEASON * 4 * DAY; tick++) { updateWeather(wx, tick); stepEcology(eco, world, wx, tick); }
    expect(eco.grass[i]).toBeGreaterThan(0.05);
  });
});
