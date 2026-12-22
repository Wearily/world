// The founding band: invariants and survival, run headless.
import { describe, expect, it } from 'vitest';
import { DAYS_PER_YEAR, TICKS_PER_DAY } from '../src/sim/clock';
import { createWeather, updateWeather } from '../src/sim/climate';
import { createEcology, stepEcology } from '../src/sim/ecology';
import { createFauna, stepFauna } from '../src/sim/fauna';
import { KNOWLEDGE } from '../src/sim/knowledge';
import { createSociety, livingCount, personWalkable, settleIn, stepSociety, type Society } from '../src/sim/people';
import { generateWorld } from '../src/sim/worldgen';

function run(seed: string, days: number, every?: (s: Society) => void) {
  const world = generateWorld(seed);
  const wx = createWeather(world), eco = createEcology(world), fauna = createFauna(world);
  const soc = createSociety(world, eco, fauna);
  settleIn(soc, world);
  for (let tick = 1; tick <= days * TICKS_PER_DAY; tick++) {
    updateWeather(wx, tick); stepEcology(eco, world, wx, tick); stepFauna(fauna, world, eco, tick); stepSociety(soc, world, eco, fauna, tick);
    if (every && tick % TICKS_PER_DAY === 0) every(soc);
  }
  return { world, soc };
}

describe('people (the founding band)', () => {
  it('starts with 14 people, a camp, and no one able to make fire', () => {
    const { soc } = run('adrian', 0);
    expect(livingCount(soc)).toBe(14);
    expect(soc.camps.length).toBe(1);
    const fire = 1 << KNOWLEDGE.findIndex((k) => k.key === 'fireMaking');
    for (let i = 0; i < soc.n; i++) expect(soc.knows[i] & fire).toBe(0);
  });

  it('is deterministic', () => {
    const a = run('det', 8).soc, b = run('det', 8).soc;
    expect(a.x.slice(0, a.n)).toEqual(b.x.slice(0, b.n));
    expect(a.events).toEqual(b.events);
  }, 60_000);

  describe.each(['adrian', 'warm42'])('seed %s over 2 years', (seed) => {
    const errors: string[] = [];
    const { world, soc } = run(seed, DAYS_PER_YEAR * 2, (s) => {
      const c = s.camps[s.camp];
      if (!(c.food >= 0 && c.wood >= 0 && c.fire >= 0 && c.fire <= 1)) errors.push(`camp ${c.food} ${c.wood} ${c.fire}`);
      for (let i = 0; i < s.n; i++) {
        if (!s.alive[i]) continue;
        for (const v of [s.energy[i], s.thirst[i], s.health[i]]) if (!(v >= -0.01 && v <= 1.01)) errors.push(`${s.name[i]} need ${v}`);
        if (!Number.isFinite(s.x[i]) || !Number.isFinite(s.y[i])) errors.push(`${s.name[i]} at NaN`);
      }
    });
    it('keeps needs, stores and positions valid', () => expect(errors.slice(0, 5)).toEqual([]));
    it('survives', () => expect(livingCount(soc)).toBeGreaterThanOrEqual(8));
    it('people stand on ground they can walk on', () => {
      let bad = 0;
      for (let i = 0; i < soc.n; i++) if (soc.alive[i] && !personWalkable(world, soc.x[i], soc.y[i], soc.knows[i])) bad++;
      expect(bad).toBeLessThanOrEqual(1);
    });
    it('keeps a chronicle', () => expect(soc.events.length).toBeGreaterThan(2));
    it('keeps annals: deaths by cause add up, and the leaders are listed', () => {
      expect(soc.annals.length).toBeGreaterThanOrEqual(1);
      const sum = (k: 'starved' | 'ill' | 'killed') => soc.annals.reduce((a, y) => a + (y[k] ?? 0), 0);
      for (const k of ['starved', 'ill', 'killed'] as const) expect(sum(k)).toBeGreaterThanOrEqual(0);
      expect(sum('killed')).toBeLessThanOrEqual(soc.deaths[6]);
      expect(sum('ill')).toBeLessThanOrEqual(soc.deaths[5]);
      expect(soc.bands[0].reigns?.length ?? 0).toBeGreaterThanOrEqual(1);
    });
  });
});

describe('slots of the dead', () => {
  it('a newborn in a dead mother\'s slot is not taken for her children\'s mother, nor for the leader', async () => {
    const { generateWorld } = await import('../src/sim/worldgen');
    const { createEcology } = await import('../src/sim/ecology');
    const { createFauna } = await import('../src/sim/fauna');
    const P = await import('../src/sim/people');
    const world = generateWorld('adrian');
    const s = P.createSociety(world, createEcology(world), createFauna(world));
    P.settleIn(s, world);
    const mum = P.addPerson(s, 10, 10, 0, 30 * 40), kid = P.addPerson(s, 10, 10, 1, 5 * 40);
    s.mother[kid] = mum;
    s.bands[0].leader = mum;
    s.alive[mum] = 0; s.free.push(mum); // she dies
    const baby = P.addPerson(s, 10, 10, 0, 0);
    expect(baby).toBe(mum); // the slot is taken again
    expect(s.mother[kid]).toBe(-1);
    expect(s.bands[0].leader).toBe(-1);
  });
});

describe('a life remembered', () => {
  it('keeps the milestones of a life while everyday lines scroll away', async () => {
    const { _test } = await import('../src/sim/people');
    const world = generateWorld('life');
    const soc = createSociety(world, createEcology(world), createFauna(world));
    const i = 0;
    soc.logs[i] = [];
    _test.log(soc, i, 1, 'Paired with Ana.');
    _test.log(soc, i, 2, 'Discovered fire!');
    for (let d = 0; d < 40; d++) _test.log(soc, i, 3 + d, `Gathered roots ${d}.`);
    _test.log(soc, i, 50, 'Ana died; grieving.');
    const l = soc.logs[i];
    expect(l.filter((e) => e.m).map((e) => e.text)).toEqual(['Paired with Ana.', 'Discovered fire!', 'Ana died; grieving.']);
    expect(l.filter((e) => !e.m).length).toBe(14);
    expect(l.filter((e) => !e.m)[13].text).toBe('Gathered roots 39.');
    // no more than 24 milestones are kept: the oldest go first
    for (let d = 0; d < 30; d++) _test.log(soc, i, 60 + d, `Killed the lion that sprang at them ${d}.`);
    expect(l.filter((e) => e.m).length).toBe(24);
    expect(l.length).toBe(38);
  });
});

describe('band names', () => {
  it('a new band never takes a name another band has had', async () => {
    const { _test } = await import('../src/sim/people');
    const world = generateWorld('life');
    const soc = createSociety(world, createEcology(world), createFauna(world));
    settleIn(soc, world);
    const b = soc.bands[0];
    b.name = "Zetaen's people";
    expect(_test.uniqueName(soc, 'Zetaen', 'people')).toBe("Zetaen's kin");
    soc.bands.push({ ...b, id: 1, name: "Zetaen's kin" });
    expect(_test.uniqueName(soc, 'Zetaen', 'people')).toBe("Zetaen's folk");
    expect(_test.uniqueName(soc, 'Ana', 'people')).toBe("Ana's people");
  });
});

describe('camping by water', () => {
  it('a move that drags on still makes camp by water, not out in dry country', async () => {
    const { _test } = await import('../src/sim/people');
    const world = generateWorld('adrian');
    const fauna = createFauna(world);
    // a dry spot 8–12 tiles from the nearest water
    let at = -1;
    for (let i = 0; i < fauna.waterDist.length && at < 0; i += 97) if (fauna.waterDist[i] >= 8 && fauna.waterDist[i] <= 11 && personWalkable(world, (i % world.width) + 0.5, Math.floor(i / world.width) + 0.5)) at = i;
    expect(at).toBeGreaterThanOrEqual(0);
    const x = (at % world.width) + 0.5, y = Math.floor(at / world.width) + 0.5;
    const spot = _test.wateredSpot(world, fauna, x, y, 12);
    expect(spot).not.toBeNull();
    const t = Math.floor(spot!.y) * world.width + Math.floor(spot!.x);
    expect(fauna.waterDist[t]).toBeLessThanOrEqual(3);
    expect(Math.hypot(spot!.x - x, spot!.y - y)).toBeLessThanOrEqual(12);
  });
});
