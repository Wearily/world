// Village life between hamlets: stock raids (forced, since herds are rare in short runs).
import { describe, expect, it } from 'vitest';
import { createEcology } from '../src/sim/ecology';
import { createFauna } from '../src/sim/fauna';
import { SPECIES } from '../src/sim/species';
import { _test, addPerson, computeFamilies, createSociety, noGoods, settleIn } from '../src/sim/people';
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
    _test.maybeSplit(s, world, eco, fauna, s.bands[0], 40, true);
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

describe('traders', () => {
  it('a trader carries flint to a friendly band short of it, and goods are conserved on the way', async () => {
    const { TICKS_PER_DAY } = await import('../src/sim/clock');
    const { createWeather, updateWeather } = await import('../src/sim/climate');
    const { stepEcology } = await import('../src/sim/ecology');
    const { stepFauna } = await import('../src/sim/fauna');
    const { stepSociety } = await import('../src/sim/people');
    const world = generateWorld('adrian');
    const wx = createWeather(world), eco = createEcology(world), fauna = createFauna(world);
    const s = createSociety(world, eco, fauna);
    settleIn(s, world);
    const c0 = _test.campOf(s, s.bands[0])!;
    for (let k = 0; k < 20; k++) addPerson(s, c0.x + (k % 5) * 0.3, c0.y + 0.5, k % 2, 20 + k);
    computeFamilies(s);
    _test.maybeSplit(s, world, eco, fauna, s.bands[0], 40, true);
    const [a, b] = s.bands;
    const ca = _test.campOf(s, a)!;
    if (b.camp === a.camp) {
      let at = { x: ca.x + 8, y: ca.y };
      for (let k = 0; k < 64; k++) { const ang = k * 0.7, x = ca.x + Math.cos(ang) * 9, y = ca.y + Math.sin(ang) * 9; if (world.elevation[Math.floor(y) * world.width + Math.floor(x)] > 0.42 && _test.reachable(world, ca.x, ca.y, x, y)) { at = { x, y }; break; } }
      s.camps.push({ ...structuredClone(ca), id: s.camps.length, x: at.x, y: at.y, structures: [] }); b.camp = s.camps.length - 1;
      for (let i = 0; i < s.n; i++) if (s.alive[i] && s.band[i] === b.id) { s.x[i] = at.x; s.y[i] = at.y; }
    }
    const cb = _test.campOf(s, b)!;
    a.affinity[b.id] = 0.6; b.affinity[a.id] = 0.6;
    ca.goods = { ...noGoods(), stone: 20, shells: 0, ochre: 0 };
    cb.goods = { ...noGoods(), stone: 0, shells: 12, ochre: 0 };
    expect(_test.sendTrader(s, a, b, ca, cb, 40)).toBe(true);
    const trader = [...Array(s.n).keys()].find((i) => s.pack[i] >= 0)!;
    expect(trader).toBeGreaterThanOrEqual(0);
    const total = () => ca.goods!.stone + cb.goods!.stone + (s.pack[trader] === 0 ? s.packAmt[trader] : 0);
    expect(total()).toBeCloseTo(20, 3);
    let tick = 40 * TICKS_PER_DAY;
    for (let k = 0; k < 4 * TICKS_PER_DAY && (s.pack[trader] >= 0 || s.visiting[trader] >= 0); k++) {
      tick++; updateWeather(wx, tick); stepEcology(eco, world, wx, tick); stepFauna(fauna, world, eco, tick); stepSociety(s, world, eco, fauna, tick);
    }
    expect(cb.goods!.stone).toBeGreaterThan(0); // the flint got there
    expect(s.events.some((e) => /traded flint|good flint as a gift/.test(e.text))).toBe(true);
    for (const g of [ca.goods!, cb.goods!]) for (const v of Object.values(g)) expect(Number.isFinite(v) && v >= 0).toBe(true);
  }, 120000);
});

describe('feuds and raids', () => {
  it('a raid takes plunder (conserved), leaves a grudge, and a blood price can end the feud', () => {
    const world = generateWorld('adrian');
    const eco = createEcology(world), fauna = createFauna(world);
    const s = createSociety(world, eco, fauna);
    settleIn(s, world);
    const c0 = _test.campOf(s, s.bands[0])!;
    for (let k = 0; k < 24; k++) addPerson(s, c0.x + (k % 5) * 0.3, c0.y + 0.5, k % 2, (8 + k) * 40);
    computeFamilies(s);
    _test.maybeSplit(s, world, eco, fauna, s.bands[0], 40, true);
    const [a, b] = s.bands;
    const ca = _test.campOf(s, a)!;
    if (b.camp === a.camp) { s.camps.push({ ...structuredClone(ca), id: s.camps.length, x: ca.x + 20, structures: [] }); b.camp = s.camps.length - 1; }
    const cb = _test.campOf(s, b)!;
    ca.base = true; cb.base = true;
    cb.food = 100; cb.dried = 20; cb.goods = { ...noGoods(), stone: 10, shells: 10, ochre: 0 };
    ca.food = 10; ca.dried = 0; ca.goods = { ...noGoods(), stone: 0, shells: 0, ochre: 0 };
    a.grudge = []; a.grudge[b.id] = 1.5;
    const before = cb.food + cb.dried + ca.food;
    expect(_test.launchRaid(s, a, b, 'revenge', 50)).toBe(true);
    const W = a.war!;
    expect(W.members.length).toBeGreaterThanOrEqual(2);
    // they arrive: put them at the camp and strike
    for (const i of W.members) { s.x[i] = cb.x + 1; s.y[i] = cb.y; }
    _test.resolveRaid(s, a, b, 50);
    expect(W.struck).toBe(true);
    expect(cb.food + cb.dried + ca.food + W.loot.food).toBeCloseTo(before, 3);
    expect(s.events.some((e) => /fell on the camp|driven off/.test(e.text))).toBe(true);
    expect((b.grudge ?? [])[a.id]).toBeGreaterThan(0.3);
    // home: plunder into the stores
    for (const i of W.members) { s.x[i] = ca.x; s.y[i] = ca.y; }
    _test.feuds(s, 52);
    expect(a.war).toBeNull();
    expect(ca.food + cb.food + cb.dried).toBeCloseTo(before, 3);
    // peace: whoever owes more pays, and the grudges cool
    ca.goods = { ...noGoods(), stone: 0, shells: 8, ochre: 0 }; cb.goods = { ...noGoods(), stone: 0, shells: 8, ochre: 0 };
    const g0 = (b.grudge ?? [])[a.id] ?? 0;
    _test.makePeace(s, a, b, ca, cb, 60);
    expect(((b.grudge ?? [])[a.id] ?? 0) + (a.grudge?.[b.id] ?? 0)).toBeLessThan(g0 + 1.5 * 0.35 + 1e-6);
    expect(s.events.some((e) => /blood price/.test(e.text))).toBe(true);
    for (let i = 0; i < s.n; i++) if (s.alive[i]) { expect(Number.isFinite(s.health[i])).toBe(true); if (s.captive[i] >= 0) expect(s.band[i]).not.toBe(s.captive[i]); }
  });
});

describe('the village era', () => {
  it('a big settled home learns village crafts over the years, builds them, and can become a chiefdom', async () => {
    const { K, K2 } = await import('../src/sim/knowledge');
    const { bandEra } = await import('../src/sim/people');
    const world = generateWorld('adrian');
    const eco = createEcology(world), fauna = createFauna(world);
    const s = createSociety(world, eco, fauna);
    settleIn(s, world);
    const b = s.bands[0];
    const c = _test.campOf(s, b)!;
    for (let k = 0; k < 36; k++) addPerson(s, c.x + (k % 6) * 0.3, c.y + 0.5, k % 2, (16 + (k % 25)) * 40);
    computeFamilies(s);
    for (let i = 0; i < s.n; i++) if (s.alive[i]) { s.knows[i] |= K.pottery | K.sowing; s.knows2[i] |= K2.houses | K2.herding; s.band[i] = b.id; }
    _test.noteKnowledge(s, 0); // they have known these since day 0: each later step waits on the one before
    c.base = true; c.founded = 0;
    for (let k = 0; k < 5; k++) c.structures.push({ kind: 'house', x: c.x + (k - 2) * 2.5, y: c.y - 3, progress: 1, angle: 0 });
    for (let k = 0; k < 4; k++) c.structures.push({ kind: 'field', x: c.x + (k - 2) * 3.5, y: c.y + 6, progress: 1, angle: 0, grow: 0 });
    const bison = SPECIES.findIndex((x) => x.key === 'bison');
    if (bison >= 0) c.herd = { species: bison, n: 8 };
    s.marks.push({ kind: 'stone', x: c.x + 3, y: c.y + 3, day: 0, style: 0, name: b.name });
    b.leader = [...Array(s.n).keys()].find((i) => s.alive[i] && s.age[i] > 25 * 40)!;
    s.standing[b.leader] = 1;
    // the ways a home with a herd, fields, a kiln-to-be and a standing stone comes to have
    b.culture = { ways: [0, 0.7, 0.7, 0.1, 0, 0, 0.3, 0.3] };
    _test.useBand(s, b);
    let mask = 0, mask2 = 0;
    const who = b.leader;
    for (let d = 40 * 10; d < 40 * 80; d++) {
      mask = 0; mask2 = 0;
      for (let i = 0; i < s.n; i++) if (s.alive[i] && s.band[i] === b.id) { mask |= s.knows[i]; mask2 |= s.knows2[i]; }
      _test.noteKnowledge(s, d);
      _test.villageEra(s, world, fauna, c, b, mask, mask2, 30, who, d, 0.4, d);
      for (const t of c.structures) if (t.progress < 1) t.progress = 1; // builders are not simulated here
    }
    for (const k of ['kiln', 'longhouse', 'weaving']) expect(mask2 & K2[k], k).toBeTruthy();
    expect(c.structures.some((t) => t.kind === 'kiln')).toBe(true);
    if (bison >= 0) expect(mask2 & K2.ard).toBeTruthy();
    expect(bandEra(s, b)).toBeGreaterThanOrEqual(3);
    expect(b.chief).toBe(true);
    expect(bandEra(s, b)).toBe(4);
  });
});

describe('band fission', () => {
  const setup = (extra: number) => {
    const world = generateWorld('adrian');
    const eco = createEcology(world), fauna = createFauna(world);
    const s = createSociety(world, eco, fauna);
    settleIn(s, world);
    const c0 = _test.campOf(s, s.bands[0])!;
    for (let k = 0; k < extra; k++) addPerson(s, c0.x + (k % 5) * 0.3, c0.y + 0.5, k % 2, (16 + (k % 20)) * 40);
    computeFamilies(s);
    return { world, eco, fauna, s };
  };
  it('no fixed size: a crowded band parts within a few years, the party is a share of it, and those who stay are still a band', () => {
    const { world, eco, fauna, s } = setup(36); // ~50 people, far past what a band holds together
    const size0 = _test.bandSize(s, 0);
    let day = 40;
    for (; day < 40 + 4 * 40 && s.bands.length === 1; day++) _test.maybeSplit(s, world, eco, fauna, s.bands[0], day);
    expect(s.bands.length).toBe(2);
    expect(day).toBeGreaterThan(40); // not on the first day it was weighed
    const left = _test.bandSize(s, 1);
    expect(left).toBeGreaterThan(size0 * 0.25);
    expect(size0 - left).toBeGreaterThanOrEqual(8);
  }, 30000);
  it('a band at an easy size seldom splits', () => {
    const { world, eco, fauna, s } = setup(3); // ~17 people
    for (let day = 40; day < 40 + 3 * 40; day++) _test.maybeSplit(s, world, eco, fauna, s.bands[0], day);
    expect(s.bands.length).toBe(1);
  }, 30000);
});

describe('outbreaks', () => {
  it('a sickness runs its course, passes to visitors, and those who lived through it are safe from it for life', async () => {
    const { DAYS_PER_YEAR } = await import('../src/sim/clock');
    const world = generateWorld('adrian');
    const eco = createEcology(world), fauna = createFauna(world);
    const s = createSociety(world, eco, fauna);
    settleIn(s, world);
    const c0 = _test.campOf(s, s.bands[0])!;
    for (let k = 0; k < 20; k++) addPerson(s, c0.x + (k % 5) * 0.3, c0.y + 0.5, k % 2, (8 + k) * 40);
    computeFamilies(s);
    _test.maybeSplit(s, world, eco, fauna, s.bands[0], 40, true);
    const [a, b] = s.bands;
    _test.catchSickness(s, a, null, 50);
    expect(a.sick).toBeTruthy();
    const k = a.sick!.ill!;
    expect(s.ills[k].name).toBe(a.sick!.name); // a named sickness the island now knows
    expect(s.ills[k].outbreaks).toBe(1);
    _test.catchSickness(s, b, a, 52);
    expect(b.sick?.name).toBe(a.sick!.name);
    expect(b.sick?.ill).toBe(k);
    const until = a.sick!.until;
    for (let d = 50; d <= until; d++) _test.epidemics(s, world, d);
    expect(a.sick).toBeNull();
    const inA = [...Array(s.n).keys()].filter((i) => s.alive[i] && s.band[i] === a.id);
    expect(inA.every((i) => (s.had[i] >>> k) & 1)).toBe(true);
    expect(a.immune!).toBeGreaterThan(until);
    // years later the same sickness comes back: nearly everyone has had it, so it does not take hold
    a.immune = 0;
    b.sick = { name: s.ills[k].name, ill: k, start: 0, until: 99999, dead: 0, severity: 1 };
    _test.catchSickness(s, a, b, until + 3 * DAYS_PER_YEAR);
    expect(a.sick).toBeNull();
    // ... until a new generation has grown up that never had it
    for (const i of inA.slice(0, Math.ceil(inA.length * 0.5))) s.had[i] = 0;
    a.immune = 0;
    _test.catchSickness(s, a, b, until + 4 * DAYS_PER_YEAR);
    expect(a.sick?.ill).toBe(k);
  });
});

describe('a settled village', () => {
  it('people at home spread to their family yards, not one heap at the hearth', async () => {
    const { TICKS_PER_DAY, START_TICK } = await import('../src/sim/clock');
    const { createWeather, updateWeather } = await import('../src/sim/climate');
    const { stepEcology } = await import('../src/sim/ecology');
    const { stepFauna } = await import('../src/sim/fauna');
    const { stepSociety } = await import('../src/sim/people');
    const world = generateWorld('adrian');
    const wx = createWeather(world), eco = createEcology(world), fauna = createFauna(world);
    const s = createSociety(world, eco, fauna);
    settleIn(s, world);
    const c = _test.campOf(s, s.bands[0])!;
    for (let k = 0; k < 60; k++) addPerson(s, c.x + (k % 5) * 0.3, c.y + 0.5, k % 2, (16 + (k % 30)) * 40);
    computeFamilies(s);
    c.base = true; c.food = 400;
    const fams = [...new Set([...Array(s.n).keys()].filter((i) => s.alive[i]).map((i) => s.family[i]))];
    fams.forEach((f, k) => { const a = (k / fams.length) * Math.PI * 2; c.structures.push({ kind: 'house', x: c.x + Math.cos(a) * 6, y: c.y + Math.sin(a) * 6, progress: 1, angle: 0, owner: f }); });
    let tick = START_TICK;
    const near: number[] = [];
    for (let k = 0; k < TICKS_PER_DAY; k++) {
      tick++; updateWeather(wx, tick); stepEcology(eco, world, wx, tick); stepFauna(fauna, world, eco, tick); stepSociety(s, world, eco, fauna, tick);
      if (k > TICKS_PER_DAY * 0.1 && k % 10 === 0) {
        let home = 0, hearth = 0;
        for (let i = 0; i < s.n; i++) if (s.alive[i]) { const d = Math.hypot(s.x[i] - c.x, s.y[i] - c.y); if (d < 10) { home++; if (d < 2.2) hearth++; } }
        if (home >= 10) near.push(hearth / home);
      }
    }
    expect(near.length).toBeGreaterThan(3);
    // and hungry people at home eat from the store (they used to walk "home" to their yard and back, starving)
    for (let i = 0; i < s.n; i++) if (s.alive[i] && s.age[i] > 16 * 40) s.energy[i] = 0.4;
    const alive0 = [...Array(s.n).keys()].filter((i) => s.alive[i]).length;
    for (let k = 0; k < TICKS_PER_DAY; k++) { tick++; updateWeather(wx, tick); stepEcology(eco, world, wx, tick); stepFauna(fauna, world, eco, tick); stepSociety(s, world, eco, fauna, tick); }
    const adults = [...Array(s.n).keys()].filter((i) => s.alive[i] && s.age[i] > 16 * 40);
    expect([...Array(s.n).keys()].filter((i) => s.alive[i]).length).toBe(alive0);
    expect(adults.reduce((a, i) => a + s.energy[i], 0) / adults.length).toBeGreaterThan(0.6);
    const mean = near.reduce((a, b) => a + b, 0) / near.length;
    if (mean >= 0.2) throw new Error(`share at the hearth ${mean.toFixed(2)} over ${near.length} samples`); // it was ~0.4 when everyone at home stood round the fire
  }, 180000);
});

describe('the land remembers', () => {
  it('fields tire with each crop, rest fallow, and come back', () => {
    const world = generateWorld('adrian');
    const eco = createEcology(world), fauna = createFauna(world);
    const s = createSociety(world, eco, fauna);
    settleIn(s, world);
    const b = s.bands[0], c = _test.campOf(s, b)!;
    _test.useBand(s, b);
    c.base = true; c.food = 500;
    const f = { kind: 'field' as const, x: c.x + 5, y: c.y, progress: 1, angle: 0, grow: 1 };
    const g = { kind: 'field' as const, x: c.x - 5, y: c.y, progress: 1, angle: 0, grow: 1 };
    c.structures.push(f, g);
    eco.silt.fill(0);
    const crops: number[] = [];
    for (let year = 0; year < 12 && !('fallow' in f && f.fallow); year++) {
      f.progress = 1; f.grow = 1; g.progress = 1; g.grow = 1;
      const before = c.food;
      _test.fields(s, world, eco, c, 12, 100 + year * 40, 0.6);
      crops.push(c.food - before);
    }
    const ff = f as typeof f & { fert?: number; fallow?: boolean };
    expect(ff.fallow).toBe(true); // worn out within a dozen crops
    expect(crops.length).toBeLessThan(10);
    expect(crops[crops.length - 1]).toBeLessThan(crops[0] * 0.95); // a tired field gives less
    for (const x of crops) expect(Number.isFinite(x)).toBe(true);
    // a resting field isn't sown, and a couple of years under weeds bring it back
    for (let d = 0; d < 2 * 40; d++) _test.fields(s, world, eco, c, 12, 600 + d, 0.4);
    expect(ff.fallow).toBe(false);
    expect(ff.fert!).toBeGreaterThan(0.84);
    expect(ff.fert!).toBeLessThanOrEqual(1);
  });
  it('fields sown together do not all go fallow together', () => {
    const world = generateWorld('adrian');
    const eco = createEcology(world), fauna = createFauna(world);
    const s = createSociety(world, eco, fauna);
    settleIn(s, world);
    const b = s.bands[0], c = _test.campOf(s, b)!;
    _test.useBand(s, b);
    c.base = true; c.food = 500;
    eco.silt.fill(0);
    const fs = [0, 1, 2, 3].map((k) => ({ kind: 'field' as const, x: c.x + 5 * Math.cos(k * 1.6), y: c.y + 5 * Math.sin(k * 1.6), progress: 1, angle: 0, grow: 1, fert: 0.42 }));
    c.structures.push(...fs);
    let worst = 0;
    for (let year = 0; year < 6; year++) {
      for (const f of fs) if (!('fallow' in f) || !(f as { fallow?: boolean }).fallow) { f.progress = 1; f.grow = 1; }
      _test.fields(s, world, eco, c, 12, 100 + year * 40, 0.6);
      worst = Math.max(worst, fs.filter((f) => (f as { fallow?: boolean }).fallow).length);
      for (let d = 0; d < 40; d++) _test.fields(s, world, eco, c, 12, 101 + year * 40 + d, 0.4);
    }
    expect(worst).toBe(1); // a third of four, rounded down, but always at least one
  });
  it('the rain washes the soil off hillside fields, unless they are terraced', () => {
    const world = generateWorld('adrian');
    const eco = createEcology(world), fauna = createFauna(world);
    const s = createSociety(world, eco, fauna);
    settleIn(s, world);
    const b = s.bands[0], c = _test.campOf(s, b)!;
    _test.useBand(s, b);
    c.base = true; c.food = 500;
    eco.silt.fill(0);
    // a slope and a flat tile near the camp
    const W = world.width;
    let slope = -1, flat = -1;
    for (let r = 2; r < 40 && (slope < 0 || flat < 0); r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const t = (Math.floor(c.y) + dy) * W + Math.floor(c.x) + dx;
      if (world.biome[t] === undefined || world.elevation[t] < 0.42) continue;
      if (slope < 0 && world.terrain[t] === 1) slope = t;
      if (flat < 0 && world.terrain[t] === 0) flat = t;
    }
    expect(slope).toBeGreaterThanOrEqual(0);
    const at = (t: number) => ({ kind: 'field' as const, x: (t % W) + 0.5, y: Math.floor(t / W) + 0.5, progress: 1, angle: 0, grow: 1, fert: 1 });
    const crop = (f: ReturnType<typeof at>) => { c.structures = [f]; f.progress = 1; f.grow = 1; _test.fields(s, world, eco, c, 12, 4 * 40 + 24, 0.6); return (f as { fert?: number }).fert!; };
    const onSlope = crop(at(slope)), onFlat = crop(at(flat));
    expect(onSlope).toBeLessThan(onFlat);
    expect(s.events.some((e) => /hillside fields/.test(e.text))).toBe(true);
    expect(Number.isFinite(onSlope)).toBe(true);
  });
  it('a drought fails the harvest, the chronicle says why, and the hungry eat the seed grain', () => {
    const world = generateWorld('adrian');
    const eco = createEcology(world), fauna = createFauna(world);
    const s = createSociety(world, eco, fauna);
    settleIn(s, world);
    const b = s.bands[0], c = _test.campOf(s, b)!;
    _test.useBand(s, b);
    c.base = true;
    eco.silt.fill(0);
    const fs = [0, 1, 2, 3].map((k) => ({ kind: 'field' as const, x: c.x + 5 * Math.cos(k * 1.6), y: c.y + 5 * Math.sin(k * 1.6), progress: 1, angle: 0, grow: 0 }));
    c.structures.push(...fs);
    // a summer: grow from spring to harvest, in a year of the given wetness; what came in
    const summer = (year: number, wet: number) => {
      eco.wet = wet;
      for (const f of fs) { f.progress = 1; f.grow = 0; (f as { fert?: number }).fert = 1; }
      for (let d = 2; d <= 32; d++) _test.fields(s, world, eco, c, 12, year * 40 + d, d / 40);
      _test.fields(s, world, eco, c, 12, year * 40 + 35, 0.87); // the harvest is in
      return c.crop!;
    };
    c.food = 500;
    const good = summer(4, 0);
    expect(good.got / good.full).toBeGreaterThan(0.8);
    expect(b.lean).toBeUndefined();
    const dry = summer(5, -0.9);
    expect(dry.got / dry.full).toBeLessThan(0.55);
    expect(b.lean).toBe(5);
    expect(s.events.some((e) => /grain|harvest|crop/.test(e.text))).toBe(true);
    // the store runs out in winter: the seed is eaten, half the fields lie unsown
    c.food = 0; c.dried = 0; c.meat = 0;
    _test.fields(s, world, eco, c, 12, 5 * 40 + 37, 0.93);
    expect(b.seedEaten).toBe(5);
    expect(c.food).toBeGreaterThan(0);
    expect(fs.filter((f) => (f as { fallow?: boolean }).fallow).length).toBe(2);
    expect(s.events.some((e) => e.text.includes('seed grain'))).toBe(true);
    // and not twice for the same lean year
    c.food = 0;
    _test.fields(s, world, eco, c, 12, 5 * 40 + 38, 0.95);
    expect(c.food).toBe(0);
  });
  it('a dead people\'s stone town stands roofless for centuries; a later band settles in it and finds what it shows', async () => {
    const { T } = await import('../src/sim/knowledge');
    const { encodeForm } = await import('../src/sim/culture');
    const world = generateWorld('adrian');
    const eco = createEcology(world), fauna = createFauna(world);
    const s = createSociety(world, eco, fauna);
    settleIn(s, world);
    const c0 = _test.campOf(s, s.bands[0])!;
    for (let k = 0; k < 20; k++) addPerson(s, c0.x + (k % 5) * 0.3, c0.y + 0.5, k % 2, 20 + k);
    computeFamilies(s);
    _test.maybeSplit(s, world, eco, fauna, s.bands[0], 40, true);
    const [a, b] = s.bands;
    const ca = _test.campOf(s, a)!;
    if (b.camp === a.camp) { s.camps.push({ ...structuredClone(ca), id: s.camps.length, x: ca.x + 20, structures: [] }); b.camp = s.camps.length - 1; }
    const cb = _test.campOf(s, b)!;
    cb.band = b.id; cb.base = true;
    const stone = encodeForm({ plan: 0, wall: 2, roof: 0 }), daub = encodeForm({ plan: 0, wall: 0, roof: 0 });
    cb.structures = [
      { kind: 'house', x: cb.x + 3, y: cb.y, progress: 1, angle: 0, style: stone },
      { kind: 'house', x: cb.x - 3, y: cb.y, progress: 1, angle: 0, style: stone },
      { kind: 'house', x: cb.x, y: cb.y + 3, progress: 1, angle: 0, style: daub },
      { kind: 'wall', x: cb.x, y: cb.y, progress: 1, angle: 0, radius: 7 },
    ];
    b.known[T.walls] = 50; b.known[T.streets] = 60;
    // everyone of b dies: the town is left as it stands
    for (let i = 0; i < s.n; i++) if (s.band[i] === b.id) s.alive[i] = 0;
    s.rosterDirty = true;
    expect(_test.bandSize(s, b.id)).toBe(0);
    _test.ruins(s, 100);
    expect(cb.left).toBe(100);
    for (let d = 101; d < 100 + 40 * 40; d++) _test.ruins(s, d);
    // forty years on: the daub house is gone, the stone walls stand roofless
    expect(cb.structures.some((t) => t.style === daub)).toBe(false);
    const left = cb.structures.filter((t) => t.style === stone);
    expect(left.length).toBe(2);
    for (const t of left) { expect(t.progress).toBeGreaterThan(0.2); expect(t.progress).toBeLessThanOrEqual(0.5); }
    expect(cb.ruin).toEqual({ of: b.name, town: true, lore: ['walls', 'streets'] });
    // a band that moves there takes up the old walls and can learn from them
    _test.useBand(s, a);
    _test.foundCamp(s, world, cb.x, cb.y, 0, 100 + 40 * 40, false);
    const nc = s.camps[s.camp];
    expect(nc.structures.filter((t) => t.kind === 'house').length).toBe(2);
    expect(nc.oldLore).toEqual({ of: b.name, keys: ['walls', 'streets'] });
    expect(s.events.some((e) => e.text.includes('settled among the ruins of the town'))).toBe(true);
  });
  it('a conqueror can raze a town: it burns, captives are taken, the rest flee to friends, who take up the grudge', () => {
    const world = generateWorld('adrian');
    const eco = createEcology(world), fauna = createFauna(world);
    const s = createSociety(world, eco, fauna);
    settleIn(s, world);
    const c0 = _test.campOf(s, s.bands[0])!;
    for (let k = 0; k < 20; k++) addPerson(s, c0.x + (k % 5) * 0.3, c0.y + 0.5, k % 2, 20 + k);
    for (let k = 0; k < 10; k++) addPerson(s, c0.x + (k % 5) * 0.3, c0.y + 0.8, k % 2, 6 + k);
    computeFamilies(s);
    _test.maybeSplit(s, world, eco, fauna, s.bands[0], 40, true);
    expect(s.bands.length).toBe(2);
    const [a, b] = s.bands;
    // a third people, friends of b: a few of a's families moved into a band of their own
    const c = { ...structuredClone(b), id: 2, name: 'Refuge folk', move: null, war: undefined, grudge: [] } as typeof b;
    s.bands.push(c);
    c.affinity = [0, 0.6, 0.7];
    for (const o of s.bands) o.affinity[c.id] = o === c ? 0.7 : 0;
    b.affinity[c.id] = 0.6;
    let moved = 0;
    for (let i = 0; i < s.n && moved < 6; i++) if (s.alive[i] && s.band[i] === a.id && s.age[i] > 20 * 40) { s.band[i] = c.id; moved++; }
    s.rosterDirty = true;
    // each in its own camp
    for (const [k, band] of [[1, b], [2, c]] as const) {
      s.camps.push({ ...structuredClone(c0), id: s.camps.length, band: band.id, x: c0.x + 15 * k, structures: [], left: -1 }); band.camp = s.camps.length - 1;
    }
    const bc = _test.campOf(s, b)!;
    const { encodeForm } = { encodeForm: (st: number) => st };
    bc.structures = [0, 1, 2, 3].map((k) => ({ kind: 'house' as const, x: bc.x + 2 * Math.cos(k * 1.6), y: bc.y + 2 * Math.sin(k * 1.6), progress: 1, angle: 0, style: encodeForm(2 << 2) }));
    bc.structures.push({ kind: 'house', x: bc.x, y: bc.y + 3, progress: 1, angle: 0, style: 0 });
    bc.food = 100;
    b.affinity[c.id] = 0.6;
    a.war = { members: [], target: b.id, kind: 'conquest', start: 10, struck: true, loot: { food: 0, goods: noGoods(), beasts: 0, species: -1 }, supply: 10 } as never;
    const nb = _test.bandSize(s, b.id), na = _test.bandSize(s, a.id), nc = _test.bandSize(s, c.id);
    s.cur = a.id;
    expect(_test.raze(s, a, b, bc, 50)).toBe(true);
    expect(_test.bandSize(s, b.id)).toBe(0);
    const taken = _test.bandSize(s, a.id) - na;
    expect(taken).toBeGreaterThanOrEqual(0);
    expect(_test.bandSize(s, c.id) + taken).toBeLessThanOrEqual(nc + nb);
    expect(_test.bandSize(s, c.id)).toBeGreaterThan(nc);
    expect(bc.left).toBe(50);
    expect(bc.razed).toBe(a.name);
    expect(bc.food).toBeLessThan(100);
    // stone shells stand roofless; the rest burned
    for (const t of bc.structures) if (t.style === 8) expect(t.progress).toBeGreaterThanOrEqual(0.45);
    expect(c.grudge?.[a.id]).toBeGreaterThan(0);
    expect(s.events.some((e) => e.text.includes(`razed ${b.name}`) && e.text.includes(`fled to ${c.name}`))).toBe(true);
    for (let i = 0; i < s.n; i++) if (s.alive[i]) expect(Number.isFinite(s.health[i])).toBe(true);
  });
  it('a village burns and builds with the woods nearest home, never below bare', () => {
    const world = generateWorld('adrian');
    const eco = createEcology(world), fauna = createFauna(world);
    const s = createSociety(world, eco, fauna);
    settleIn(s, world);
    const b = s.bands[0], c = _test.campOf(s, b)!;
    const W = world.width, cx = Math.floor(c.x), cy = Math.floor(c.y);
    // plant an even wood all round
    for (let dy = -20; dy <= 20; dy++) for (let dx = -20; dx <= 20; dx++) eco.trees[(cy + dy) * W + cx + dx] = 0.8;
    const sum = (r0: number, r1: number) => { let t = 0; for (let dy = -r1; dy <= r1; dy++) for (let dx = -r1; dx <= r1; dx++) { const d = Math.hypot(dx, dy); if (d >= r0 && d <= r1) t += eco.trees[(cy + dy) * W + cx + dx]; } return t; };
    const near0 = sum(0, 4), far0 = sum(10, 14);
    const got = _test.fell(world, eco, c.x, c.y, 5);
    expect(got).toBeCloseTo(5, 5);
    expect(sum(0, 4)).toBeLessThan(near0 - 4.9); // all of it from the nearest woods
    expect(sum(10, 14)).toBe(far0);
    // a village of 20 houses, two years of hearths
    _test.useBand(s, b);
    c.base = true;
    for (let k = 0; k < 20; k++) c.structures.push({ kind: 'house', x: c.x + 3, y: c.y, progress: 1, angle: 0, owner: k });
    const before = sum(0, 16);
    for (let d = 0; d < 80; d++) _test.woodDaily(s, world, eco, d);
    expect(sum(0, 16)).toBeLessThan(before - 80 * 20 * 0.012 * 0.9); // the hearths' firewood came out of it (less a little regrowth: none here, no ecology step)
    for (let dy = -20; dy <= 20; dy++) for (let dx = -20; dx <= 20; dx++) {
      const t = eco.trees[(cy + dy) * W + cx + dx];
      expect(t).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(t)).toBe(true);
    }
  });
});

describe('territory', () => {
  it('two bands split the land between them, on land only, and the same claims give the same map', async () => {
    const { TERR } = await import('../src/sim/people');
    const world = generateWorld('adrian');
    const eco = createEcology(world), fauna = createFauna(world);
    const s = createSociety(world, eco, fauna);
    settleIn(s, world);
    const c0 = _test.campOf(s, s.bands[0])!;
    for (let k = 0; k < 36; k++) addPerson(s, c0.x + (k % 5) * 0.3, c0.y + 0.5, k % 2, (16 + (k % 20)) * 40);
    computeFamilies(s);
    _test.maybeSplit(s, world, eco, fauna, s.bands[0], 60, true);
    expect(s.bands.length).toBe(2);
    const [a, b] = s.bands;
    // put the daughter's camp a little way off, as if it had arrived
    let bx = c0.x + 40, by = c0.y;
    for (let k = 0; k < 64; k++) { const x = c0.x + 40 * Math.cos(k / 10), y = c0.y + 40 * Math.sin(k / 10), t = Math.floor(y) * world.width + Math.floor(x); if (world.elevation[t] > 0.45) { bx = x; by = y; break; } }
    s.camps.push({ ...c0, id: s.camps.length, x: bx, y: by, structures: [], band: b.id });
    b.camp = s.camps.length - 1; b.move = null;
    for (const band of [a, b]) band.range.fill(3);
    _test.territoryDaily(s, world);
    const cols = Math.ceil(world.width / TERR);
    const owner = (x: number, y: number) => s.territory[Math.floor(y / TERR) * cols + Math.floor(x / TERR)];
    expect(owner(c0.x, c0.y)).toBe(a.id);
    let mine = 0, theirs = 0, wet = 0;
    for (let k = 0; k < s.territory.length; k++) {
      const id = s.territory[k];
      if (id === a.id) mine++; else if (id === b.id) theirs++;
      const tx = (k % cols) * TERR + TERR / 2, ty = Math.floor(k / cols) * TERR + TERR / 2, t = ty * world.width + tx;
      if (id >= 0 && world.elevation[t] < 0.4) wet++;
    }
    expect(mine).toBeGreaterThan(0);
    expect(theirs).toBeGreaterThan(0);
    expect(wet).toBe(0);
    const v = s.territoryVersion, before = s.territory.slice();
    _test.territoryDaily(s, world);
    expect(s.territoryVersion).toBe(v);
    expect([...s.territory]).toEqual([...before]);
  });
});

describe('alliances', () => {
  it('friends with a common enemy swear an alliance, sealed by a marriage; a raid on one angers both; distrust ends it', () => {
    const world = generateWorld('adrian');
    const eco = createEcology(world), fauna = createFauna(world);
    const s = createSociety(world, eco, fauna);
    settleIn(s, world);
    const c0 = _test.campOf(s, s.bands[0])!;
    for (let k = 0; k < 40; k++) addPerson(s, c0.x + (k % 5) * 0.3, c0.y + 0.5, k % 2, (16 + (k % 18)) * 40);
    computeFamilies(s);
    for (let d = 40; d < 400 && s.bands.length < 3; d += 40) { const big = [...s.bands].sort((x, y) => _test.bandSize(s, y.id) - _test.bandSize(s, x.id))[0]; _test.useBand(s, big); _test.maybeSplit(s, world, eco, fauna, big, d, true); }
    expect(s.bands.length).toBe(3);
    const [a, b, c] = s.bands;
    // give each its own settled home a little apart (houses: the hamlet era)
    s.bands.forEach((band, q) => {
      if (q > 0) { s.camps.push({ ...structuredClone(c0), id: s.camps.length, x: c0.x + q * 20, structures: [], band: band.id }); band.camp = s.camps.length - 1; band.move = null; }
      const cc = _test.campOf(s, band)!;
      cc.base = true; cc.left = -1;
      cc.structures.push({ kind: 'house', x: cc.x + 2, y: cc.y, progress: 1, angle: 0 });
    });
    for (const band of [a, b, c]) expect(_test.bandEra(s, band)).toBeGreaterThanOrEqual(2);
    a.affinity[b.id] = 0.6; b.affinity[a.id] = 0.6;
    a.grudge = []; a.grudge[c.id] = 1; b.affinity[c.id] = -0.2;
    // the leaders are unmarried: their families can seal it
    const free = (band: number, sex: number) => [...Array(s.n).keys()].find((i) => s.alive[i] && s.band[i] === band && s.sex[i] === sex && s.age[i] >= 16 * 40 && s.age[i] < 35 * 40)!;
    const la = free(a.id, 1), lb = [...Array(s.n).keys()].find((i) => s.alive[i] && s.band[i] === b.id && s.sex[i] === 0 && Math.abs(s.age[i] - s.age[la]) < 8 * 40 && s.age[i] >= 16 * 40)!;
    expect(lb).toBeDefined();
    s.partner[la] = -1; s.partner[lb] = -1;
    for (let i = 0; i < s.n; i++) if (s.partner[i] === la || s.partner[i] === lb) s.partner[i] = -1;
    a.leader = la; b.leader = lb;
    for (let d = 100; d < 100 + 4 * 10 && !a.allies; d++) _test.diplomacyDaily(s, world, d);
    expect(a.allies).toContain(b.id);
    expect(b.allies).toContain(a.id);
    expect(c.allies ?? []).not.toContain(a.id);
    expect(s.events.some((e) => /swore to stand together against/.test(e.text))).toBe(true);
    const sealed = s.events.some((e) => /to seal it/.test(e.text));
    expect(sealed).toBe(true);
    expect(s.partner[la]).toBe(lb); expect(s.band[lb]).toBe(a.id);
    // c raids b: a takes it as a wrong to itself too
    const g0 = a.grudge[c.id];
    c.grudge = []; c.grudge[b.id] = 1.5;
    expect(_test.launchRaid(s, c, b, 'revenge', 150)).toBe(true);
    {
      const cb = _test.campOf(s, b)!;
      for (const i of c.war!.members) { s.x[i] = cb.x + 1; s.y[i] = cb.y; }
      for (let t = 0; t < 20 && !(b.raided === 150); t++) { c.war!.struck = false; _test.resolveRaid(s, c, b, 150); if (b.raided !== 150) { a.grudge[c.id] = g0; } }
      expect(b.raided).toBe(150);
      expect(a.grudge[c.id]).toBeGreaterThan(g0);
    }
    // trust fails: it is over
    a.affinity[b.id] = 0; b.affinity[a.id] = 0;
    for (let d = 200; d < 200 + 10; d++) _test.diplomacyDaily(s, world, d);
    expect(a.allies ?? []).not.toContain(b.id);
    expect(b.allies ?? []).not.toContain(a.id);
    expect(s.events.some((e) => /alliance between .* is over/.test(e.text))).toBe(true);
  });
});

describe('campaigns and vassals', () => {
  const setup = (walls: boolean) => {
    const world = generateWorld('adrian');
    const eco = createEcology(world), fauna = createFauna(world);
    const s = createSociety(world, eco, fauna);
    settleIn(s, world);
    const c0 = _test.campOf(s, s.bands[0])!;
    for (let k = 0; k < 70; k++) addPerson(s, c0.x + (k % 5) * 0.3, c0.y + 0.5, k % 2, (17 + (k % 20)) * 40);
    computeFamilies(s);
    _test.maybeSplit(s, world, eco, fauna, s.bands[0], 40, true);
    const [a, b] = s.bands;
    // the daughter is small and lives 25 tiles off; the mother town is a kingdom
    const bs = [...Array(s.n).keys()].filter((i) => s.alive[i] && s.band[i] === b.id);
    for (const i of bs.slice(20)) s.band[i] = a.id;
    s.rosterDirty = true;
    s.camps.push({ ...structuredClone(c0), id: s.camps.length, x: c0.x + 25, structures: [], band: b.id }); b.camp = s.camps.length - 1; b.move = null;
    const ca = _test.campOf(s, a)!, cb = _test.campOf(s, b)!;
    for (const [band, cc] of [[a, ca], [b, cb]] as const) { cc.base = true; cc.left = -1; cc.structures.push({ kind: 'house', x: cc.x + 2, y: cc.y, progress: 1, angle: 0 }); band.chief = band === a; }
    if (walls) cb.structures.push({ kind: 'wall', x: cb.x, y: cb.y, progress: 1, angle: 0, radius: 6 });
    a.polity = 'king';
    ca.food = 2000; cb.food = 30; cb.dried = 0; cb.meat = 0;
    for (let i = 0; i < s.n; i++) if (s.alive[i]) s.health[i] = 1;
    return { s, a, b, ca, cb };
  };

  it('a king besieges a walled hamlet until it starves and submits; the vassal pays tribute and later rebels', () => {
    const { s, a, b, ca, cb } = setup(true);
    const food0 = ca.food;
    expect(_test.launchCampaign(s, a, b, 200, '')).toBe(true);
    const W = a.war!;
    expect(W.members.length).toBeGreaterThanOrEqual(6);
    expect(ca.food).toBeLessThan(food0); // they carry their food
    for (const i of W.members) { s.x[i] = cb.x + 5; s.y[i] = cb.y; }
    _test.armyArrives(s, a, b, 205);
    expect(W.siege).toBe(205);
    expect(s.events.some((e) => /laid siege/.test(e.text))).toBe(true);
    let d = 206;
    for (; d < 260 && !W.struck; d++) _test.siegeDay(s, a, d);
    expect(W.struck).toBe(true);
    expect(s.events.some((e) => /opened the gates|stormed|thrown back|lifted the siege/.test(e.text))).toBe(true);
    // force the outcome we want to check next
    if (b.overlord !== a.id) { b.overlord = a.id; b.vassalSince = d; }
    // tribute at harvest
    const before = ca.food, bFood = (cb.food = 200);
    _test.feuds(s, 40 * 9 + 26);
    expect(a.tributaries).toBeGreaterThanOrEqual(1);
    expect(cb.food).toBeLessThan(bFood);
    expect(ca.food).toBeGreaterThan(before - 1e-6);
    // the overlord weakens (its men sick) and a new ruler has just taken the throne: the vassal rebels
    for (let i = 0; i < s.n; i++) if (s.alive[i] && s.band[i] === a.id) s.health[i] = 0.3;
    a.reignFrom = 40 * 10; a.war = null;
    b.grudge = []; b.grudge[a.id] = 1;
    for (let k = 0; k < 40 && b.overlord !== undefined; k++) _test.rebellion(s, b, 40 * 10 + k);
    expect(b.overlord).toBeUndefined();
    expect(s.events.some((e) => /threw off the rule/.test(e.text))).toBe(true);
    for (let i = 0; i < s.n; i++) if (s.alive[i]) expect(Number.isFinite(s.health[i])).toBe(true);
  });

  it('an open village is fought at once, and the battle is decided', () => {
    const { s, a, b, cb } = setup(false);
    expect(_test.launchCampaign(s, a, b, 200, '')).toBe(true);
    for (const i of a.war!.members) { s.x[i] = cb.x + 5; s.y[i] = cb.y; }
    _test.armyArrives(s, a, b, 205);
    expect(a.war!.siege).toBeUndefined();
    expect(a.war!.struck).toBe(true);
    expect(s.events.some((e) => /in battle|drove it off|took the land|submitted/.test(e.text))).toBe(true);
  });

  it('vassals send a levy to their overlord\'s war; allies send men only against an enemy of their own', () => {
    const { s, a, b, ca } = setup(false);
    const world = generateWorld('adrian');
    _test.maybeSplit(s, world, createEcology(world), createFauna(world), a, 300, true);
    const c = s.bands[s.bands.length - 1];
    expect(c.id).not.toBe(b.id);
    s.camps.push({ ...structuredClone(ca), id: s.camps.length, x: ca.x - 12, structures: [], band: c.id }); c.camp = s.camps.length - 1; c.move = null;
    s.rosterDirty = true;
    expect(_test.levies(s, a, b).help).toBe(0);
    c.overlord = a.id;
    const v = _test.levies(s, a, b);
    expect(v.help).toBeGreaterThan(0);
    expect(v.names).toContain(c.name);
    // a vassal that hates its overlord sends fewer
    c.grudge = []; c.grudge[a.id] = 0.8;
    expect(_test.levies(s, a, b).help).toBeLessThan(v.help);
    // an ally with no quarrel with b stays home; one with a grudge against b comes
    c.overlord = undefined; c.grudge = []; a.allies = [c.id]; c.affinity[b.id] = 0;
    expect(_test.levies(s, a, b).help).toBe(0);
    c.grudge[b.id] = 0.6;
    expect(_test.levies(s, a, b).help).toBeGreaterThan(0);
    // too far to march
    _test.campOf(s, c)!.x = ca.x + 200;
    expect(_test.levies(s, a, b).help).toBe(0);
  });
});

describe('wares and trade routes', () => {
  it('a kiln makes pots, goods go where they are scarce, and the trade wears a route that fades unused', async () => {
    const { K2 } = await import('../src/sim/knowledge');
    const world = generateWorld('adrian');
    const eco = createEcology(world), fauna = createFauna(world);
    const s = createSociety(world, eco, fauna);
    settleIn(s, world);
    const c0 = _test.campOf(s, s.bands[0])!;
    for (let k = 0; k < 30; k++) addPerson(s, c0.x + (k % 5) * 0.3, c0.y + 0.5, k % 2, (17 + (k % 20)) * 40);
    computeFamilies(s);
    _test.maybeSplit(s, world, eco, fauna, s.bands[0], 40, true);
    const [a, b] = s.bands;
    s.camps.push({ ...structuredClone(c0), id: s.camps.length, x: c0.x + 8, structures: [], band: b.id }); b.camp = s.camps.length - 1; b.move = null;
    const ca = _test.campOf(s, a)!, cb = _test.campOf(s, b)!;
    for (const cc of [ca, cb]) { cc.base = true; cc.left = -1; }
    ca.structures.push({ kind: 'kiln', x: ca.x + 3, y: ca.y, progress: 1, angle: 0 });
    for (let i = 0; i < s.n; i++) if (s.alive[i]) s.knows2[i] |= K2.copper; // both work copper: both want metal
    ca.goods = { ...noGoods(), metal: 15, stone: 10 }; cb.goods = { ...noGoods(), stone: 10, shells: 12 };
    // the kiln makes pots
    _test.useBand(s, a);
    _test.goodsDaily(s, world);
    expect(ca.goods.pots).toBeGreaterThan(0);
    expect(_test.scarcity(s, b, cb, 'metal')).toBeGreaterThan(0.9);
    expect(_test.scarcity(s, a, ca, 'metal')).toBeLessThan(0.2);
    // metal goes from plenty to want; goods are conserved
    const total = () => ca.goods!.metal + cb.goods!.metal + ca.goods!.shells + cb.goods!.shells;
    const t0 = total();
    _test.exchange(s, a, b, ca, cb, 100);
    expect(cb.goods.metal).toBeGreaterThan(0);
    expect(total()).toBeCloseTo(t0, 6);
    const r = s.routes.get(`${Math.min(a.id, b.id)}-${Math.max(a.id, b.id)}`)!;
    expect(r.n).toBeGreaterThan(0);
    // unused, the route fades away
    for (let y = 0; y < 12; y++) _test.routesYearly(s);
    expect(s.routes.size).toBe(0);
    for (const g of [ca.goods, cb.goods]) for (const v of Object.values(g)) expect(Number.isFinite(v) && v >= 0).toBe(true);
  });
});
