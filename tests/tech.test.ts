import { describe, expect, it } from 'vitest';
import { createEcology } from '../src/sim/ecology';
import { createFauna } from '../src/sim/fauna';
import { ALL_KNOWLEDGE, K2, T, TECH, kBit, kWord } from '../src/sim/knowledge';
import { ORE } from '../src/sim/materials';
import { CRAFT, _test, addPerson, bt, computeFamilies, createSociety, eraNext, settleIn } from '../src/sim/people';
import { TECH_RULES, type TechCtx } from '../src/sim/tech';
import { generateWorld } from '../src/sim/worldgen';

const ctx = (over: Partial<TechCtx>, known: string[]): TechCtx => ({ crafts: 4,
  size: 50, ways: [0.3, 0.3, 0.5, 0.1, 0.3, 0.4, 0.5, 0.4], land: { timber: 0.3, stone: 0.3, reed: 0, dry: 0.3, cold: 0, water: 0.1, waterAngle: 0, flat: 0.5 },
  ore: 0, friendsOre: 0, tinFrom: '', friends: 2, houses: 6, fields: 5, herdKey: 'bison', herdN: 8, oxen: true, chief: true, store: 8, raided: false, peace: true, polity: '',
  wildHorses: true, coast: true, river: true, has: () => true, knows: (k) => known.includes(k), years: (k) => (known.includes(k) ? 100 : -1), ...over,
});
const rate = (key: string, x: TechCtx) => TECH_RULES.find((r) => r.key === key)!.rate(x);

describe('tech rules', () => {
  it('every TECH discovery has a rule, and every rule a TECH entry', () => {
    expect(new Set(TECH_RULES.map((r) => r.key))).toEqual(new Set(TECH.map((d) => d.key)));
  });
  it('tin decides the metal: bronze with tin near or traded, arsenical copper with none, nothing without copper', () => {
    expect(rate('bronze', ctx({}, []))).toBe(0);
    expect(rate('bronze', ctx({}, ['copper']))).toBe(0); // no tin anywhere in reach
    expect(rate('arsenic', ctx({}, ['copper']))).toBeGreaterThan(0);
    expect(rate('bronze', ctx({ ore: ORE.Tin }, ['copper']))).toBeGreaterThan(rate('bronze', ctx({ friendsOre: ORE.Tin }, ['copper'])));
    expect(rate('bronze', ctx({ friendsOre: ORE.Tin, tinFrom: 'X' }, ['copper']))).toBeGreaterThan(0);
    expect(rate('arsenic', ctx({ friendsOre: ORE.Tin }, ['copper']))).toBe(0);
  });
  it('an invention must be lived with before the next builds on it', () => {
    const young = (y: number) => ctx({ years: (k) => (k === 'tally' || k === 'copper' ? y : 100), ore: ORE.Tin }, ['tally', 'copper', 'granary', 'shrine']);
    expect(rate('writing', young(10))).toBe(0);
    expect(rate('writing', young(45))).toBeGreaterThan(0);
    expect(rate('bronze', young(5))).toBe(0);
    expect(rate('bronze', young(25))).toBeGreaterThan(0);
  });
  it('iron needs iron ore, a hot furnace and metalworking; schools need letters, food and peace', () => {
    const metal = ['kiln', 'bronze', 'copper'];
    expect(rate('iron', ctx({}, metal))).toBe(0); // no iron ore in reach
    expect(rate('iron', ctx({ ore: ORE.Iron }, ['copper']))).toBe(0); // no kiln
    expect(rate('iron', ctx({ ore: ORE.Iron }, metal))).toBeGreaterThan(rate('iron', ctx({ friendsOre: ORE.Iron }, metal)));
    expect(rate('alphabet', ctx({}, ['tally']))).toBe(0);
    expect(rate('alphabet', ctx({}, ['writing']))).toBeGreaterThan(0);
    expect(rate('school', ctx({ size: 60 }, ['alphabet']))).toBeGreaterThan(0);
    expect(rate('school', ctx({ size: 60, peace: false }, ['alphabet']))).toBe(0);
    expect(rate('law', ctx({ chief: false }, ['writing']))).toBe(0);
    expect(rate('mill', ctx({ river: false }, ['wheel', 'grinding']))).toBe(0);
    expect(rate('harbour', ctx({}, ['sail']))).toBeGreaterThan(0);
    expect(rate('harbour', ctx({ coast: false }, ['sail']))).toBe(0);
  });
  it('medieval farming, castles, monasteries and printing come from what came before', () => {
    expect(rate('heavyPlough', ctx({ fields: 8 }, ['iron', 'ard']))).toBeGreaterThan(0);
    expect(rate('heavyPlough', ctx({ fields: 2 }, ['iron', 'ard']))).toBe(0);
    expect(rate('windmill', ctx({ fields: 8 }, ['wheel', 'grinding', 'mill']))).toBe(0); // a river mill already grinds
    expect(rate('windmill', ctx({ fields: 8, river: false }, ['wheel', 'grinding']))).toBeGreaterThan(0);
    expect(rate('castle', ctx({}, ['walls']))).toBe(0); // no iron
    expect(rate('castle', ctx({ raided: true }, ['walls', 'iron']))).toBeGreaterThan(0);
    expect(rate('guild', ctx({ crafts: 1 }, ['coinage']))).toBe(0);
    expect(rate('printing', ctx({}, ['alphabet', 'school', 'coinage']))).toBe(0); // no metal for the type
    expect(rate('printing', ctx({}, ['alphabet', 'school', 'coinage', 'iron']))).toBeGreaterThan(0);
  });
  it('early modern: gunpowder from dung and scholars, armies for crowns, enclosure for lords', () => {
    expect(rate('gunpowder', ctx({}, ['iron', 'school']))).toBeGreaterThan(0);
    expect(rate('gunpowder', ctx({ herdN: 0 }, ['iron', 'school']))).toBe(0); // no dung heaps, no saltpetre
    expect(rate('army', ctx({ size: 120 }, ['coinage']))).toBe(0); // no crown to pay it
    expect(rate('army', ctx({ size: 120, polity: 'crown' }, ['coinage']))).toBeGreaterThan(0);
    expect(rate('enclosure', ctx({ herdN: 20, polity: 'feudal' }, ['rotation']))).toBeGreaterThan(0);
    expect(rate('enclosure', ctx({ herdN: 20, polity: 'republic' }, ['rotation']))).toBe(0);
    expect(rate('science', ctx({ peace: false }, ['printing', 'school']))).toBe(0);
  });
  it('the land and the beasts decide the rest', () => {
    expect(rate('riding', ctx({ wildHorses: false }, ['herding']))).toBe(0);
    expect(rate('wheel', ctx({ herdKey: 'goat', oxen: false }, ['ard']))).toBe(0);
    expect(rate('wheel', ctx({ herdKey: 'goat', oxen: true }, ['ard']))).toBeGreaterThan(0); // oxen kept beside the goats
    expect(rate('wheel', ctx({ herdKey: 'goat', oxen: false }, ['ard', 'riding']))).toBeGreaterThan(0); // horses pull carts
    expect(rate('sail', ctx({ coast: false }, ['canoe', 'weaving']))).toBe(0);
    expect(rate('irrigation', ctx({ land: { timber: 0.3, stone: 0.3, reed: 0, dry: 0, cold: 0, water: 0.1, waterAngle: 0, flat: 0.5 } }, ['sowing']))).toBe(0);
    for (const r of TECH_RULES) { const p = r.rate(ctx({ ore: 63, friendsOre: 63, tinFrom: 'X' }, ['copper', 'herding', 'ard', 'canoe', 'weaving', 'pottery', 'milking', 'sowing', 'granary', 'tally', 'shrine', 'palisade', 'chiefs'])); expect(p >= 0 && p < 0.05).toBe(true); }
  });
});

describe('tech in the sim', () => {
  const village = () => {
    const world = generateWorld('adrian');
    const eco = createEcology(world), fauna = createFauna(world);
    const s = createSociety(world, eco, fauna);
    settleIn(s, world);
    const b = s.bands[0];
    const c = _test.campOf(s, b)!;
    for (let k = 0; k < 20; k++) addPerson(s, c.x + (k % 5) * 0.3, c.y + 0.5, k % 2, (16 + (k % 20)) * 40);
    computeFamilies(s);
    c.base = true;
    return { world, eco, fauna, s, b, c };
  };
  it('knowledge beyond the first two masks is stored, taught and found per person', () => {
    const { s } = village();
    const a = [...Array(s.n).keys()].filter((i) => s.alive[i]);
    _test.giveK(s, a[0], T.writing);
    expect(_test.hasK(s, a[0], T.writing)).toBe(true);
    expect(_test.hasK(s, a[1], T.writing)).toBe(false);
    expect(_test.firstGap(s, a[0], a[1])).toBe(T.writing);
    expect(ALL_KNOWLEDGE[T.writing].key).toBe('writing');
  });
  it('a smithing village with tin near finds bronze; a writing band keeps knowledge its knower took to the grave', () => {
    const { world, fauna, s, b, c } = village();
    for (let i = 0; i < s.n; i++) if (s.alive[i]) s.knows2[i] |= K2.copper | K2.houses;
    c.ore = ORE.Tin | ORE.Copper;
    b.culture = { ways: [0, 0, 0.3, 0, 0, 0, 0.8, 0] };
    for (let d = 100; d < 100 + 40 * 80 && !bt(b, 'bronze'); d++) { _test.noteKnowledge(s, d); _test.techDaily(s, world, fauna, d); }
    expect(bt(b, 'bronze')).toBe(true);
    // writing: one person knows tally, the band writes; they die; the knowledge survives in the records
    const ppl = [...Array(s.n).keys()].filter((i) => s.alive[i]);
    _test.giveK(s, ppl[0], T.writing); _test.giveK(s, ppl[1], T.tally);
    for (let d = 2000; d < 2005; d++) { _test.noteKnowledge(s, d); _test.records(s, d); }
    expect(b.records).toContain(T.tally);
    s.alive[ppl[1]] = 0;
    for (let d = 2005; d < 2400; d++) { _test.noteKnowledge(s, d); _test.records(s, d); }
    expect(ppl.slice(2).some((i) => s.alive[i] && _test.hasK(s, i, T.tally))).toBe(true);
  });
});

describe('polities and pace', () => {
  const town = (n: number) => {
    const world = generateWorld('adrian');
    const eco = createEcology(world), fauna = createFauna(world);
    const s = createSociety(world, eco, fauna);
    settleIn(s, world);
    const b = s.bands[0];
    const c = _test.campOf(s, b)!;
    for (let k = 0; k < n; k++) addPerson(s, c.x + (k % 5) * 0.3, c.y + 0.5, k % 2, (16 + (k % 20)) * 40);
    computeFamilies(s);
    c.base = true;
    return { world, eco, fauna, s, b, c };
  };
  it('a warlike chiefdom with metal becomes a kingdom; a peaceful one does not', () => {
    for (const war of [0.6, 0.05]) {
      const { s, b } = town(30);
      for (let i = 0; i < s.n; i++) if (s.alive[i]) s.knows2[i] |= K2.copper | K2.houses;
      b.chief = true;
      b.culture = { ways: [0, 0, 0.3, 0, war, 0, 0.3, 0] };
      for (let d = 100; d < 100 + 40 * 20; d++) _test.polityDaily(s, d);
      expect(b.polity === 'king').toBe(war > 0.3);
    }
  }, 60000);
  const setT = (b: { tech?: Uint32Array }, key: string) => { const k = T[key]; (b.tech ??= new Uint32Array(4))[kWord(k) - 2] |= kBit(k); };
  it('a kingdom with tributaries and iron becomes an empire; a lawful town with a temple and traders a republic', () => {
    const { s, b } = town(70);
    b.chief = true; b.polity = 'king'; b.tributaries = 3;
    b.culture = { ways: [0, 0, 0.3, 0, 0.5, 0, 0.3, 0] };
    setT(b, 'iron');
    for (let d = 100; d < 100 + 40 * 20 && b.polity === 'king'; d++) _test.polityDaily(s, d);
    expect(b.polity).toBe('empire');
    const t = town(40);
    t.c.structures.push({ kind: 'temple', x: t.c.x + 3, y: t.c.y, progress: 1, angle: 0 });
    t.b.culture = { ways: [0, 0, 0.3, 0, 0, 0.5, 0.3, 0] };
    setT(t.b, 'writing'); setT(t.b, 'law');
    if (t.b.leader !== undefined && t.b.leader >= 0) t.s.temper[t.b.leader] = -0.5; // a fierce ruler would not hand power to an assembly
    for (let d = 100; d < 100 + 40 * 50 && !t.b.polity; d++) _test.polityDaily(t.s, d);
    expect(t.b.polity).toBe('republic');
  }, 60000);
  it('the Bands view names what the next era needs, ticking off what a town has', () => {
    const { s, b, c } = town(50); // 64 with the founders
    c.structures.push({ kind: 'house', x: c.x + 3, y: c.y, progress: 1, angle: 0 }, { kind: 'temple', x: c.x - 3, y: c.y, progress: 1, angle: 0 });
    setT(b, 'bronze');
    expect(_test.bandEra(s, b)).toBe(5);
    let nx = eraNext(s, b)!;
    expect(nx.era).toBe(6);
    expect(nx.parts.map(([, ok]) => ok)).toEqual([false, false, true]); // no iron, no letters/law/coin; 64 people is enough
    expect(nx.parts[1][0]).toMatch(/ or /);
    setT(b, 'iron'); setT(b, 'law');
    nx = eraNext(s, b)!;
    expect(nx.era).toBe(7); // a city now: the borough's parts next
    expect(nx.parts[2]).toEqual([`80 people (now ${_test.bandSize(s, b.id)})`, false]);
    // every era's parts read as words (each key names a real discovery)
    for (const k of ['heavyPlough', 'castle', 'printing', 'army', 'banking', 'manufactory', 'science', 'guild', 'monastery', 'windmill', 'rotation', 'arsenic', 'writing', 'alphabet', 'coinage']) setT(b, k);
    for (let e = 0; e < 3; e++) { const x = eraNext(s, b); if (!x) break; for (const [t] of x.parts) expect(t).not.toMatch(/undefined/); }
  });
  it('a king with a castle and vassals grants land for service; with law, money and writing he rules through officials', () => {
    const { s, b } = town(90);
    b.chief = true; b.polity = 'king'; b.tributaries = 2;
    b.culture = { ways: [0, 0, 0.3, 0, 0.5, 0, 0.3, 0] };
    setT(b, 'castle');
    for (let d = 100; d < 100 + 40 * 50 && (b.polity as string) === 'king'; d++) _test.polityDaily(s, d);
    expect(b.polity).toBe('feudal');
    setT(b, 'law'); setT(b, 'coinage'); setT(b, 'writing');
    for (let d = 2200; d < 2200 + 40 * 50 && (b.polity as string) === 'feudal'; d++) _test.polityDaily(s, d);
    expect(b.polity).toBe('crown');
  }, 60000);
  it('a town draws in a friendly hamlet nearby; a hamlet with a grudge stays away', () => {
    for (const grudge of [false, true]) {
      const { world, eco, fauna, s, b, c } = town(40);
      _test.maybeSplit(s, world, eco, fauna, b, 40, true);
      expect(s.bands.length).toBe(2);
      const h = s.bands[1];
      if (h.camp === b.camp) { s.camps.push({ ...structuredClone(c), id: s.camps.length, x: c.x + 20, structures: [], herd: undefined }); h.camp = s.camps.length - 1; }
      c.structures.push({ kind: 'temple', x: c.x + 3, y: c.y, progress: 1, angle: 0 });
      setT(b, 'writing');
      expect(_test.bandEra(s, b)).toBe(5);
      h.affinity[b.id] = 0.6; b.affinity[h.id] = 0.6;
      if (grudge) (h.grudge ??= [])[b.id] = 0.8;
      const before = _test.bandSize(s, b.id) + _test.bandSize(s, h.id);
      for (let y = 0; y < 60 && _test.bandSize(s, h.id); y++) _test.drawIntoTowns(s, s.bands, 27 + 40 * y);
      expect(_test.bandSize(s, h.id) === 0).toBe(!grudge);
      expect(_test.bandSize(s, b.id) + _test.bandSize(s, h.id)).toBe(before);
      if (!grudge) for (const id of [b.id, h.id]) expect(s.bandEvents[id].some((e) => /came to live in the town/.test(e.text))).toBe(true); // in both bands' chronicles
    }
  }, 60000);
  it('printing in a temple town can split it over faith, once, and the two part coldly', () => {
    const { world, eco, fauna, s, b, c } = town(50);
    c.structures.push({ kind: 'temple', x: c.x + 3, y: c.y, progress: 1, angle: 0 });
    expect(_test.reformation(s, b)).toBe(false); // no printing yet
    setT(b, 'printing');
    let hit = false;
    for (let d = 0; d < 40 * 200 && !hit; d++) hit = _test.reformation(s, b);
    expect(hit).toBe(true);
    _test.maybeSplit(s, world, eco, fauna, b, 100, false, true);
    expect(s.bands.length).toBe(2);
    expect(b.schism).toBe(100);
    expect(b.affinity[1]).toBe(0);
    expect(s.events.some((e) => /Printed scripture/.test(e.text))).toBe(true);
    expect(_test.reformation(s, b)).toBe(false); // once per band
  }, 60000);
  it('a temple people hand the store to the temple keepers', () => {
    const { s, b, c } = town(20);
    c.structures.push({ kind: 'temple', x: c.x + 3, y: c.y, progress: 1, angle: 0 });
    b.culture = { ways: [0, 0, 0.3, 0, 0, 0, 0.1, 0.6] };
    for (let d = 100; d < 100 + 40 * 10 && !b.polity; d++) _test.polityDaily(s, d);
    expect(b.polity).toBe('temple');
  }, 60000);
  it('at pace 0 nothing new is invented, whatever the land holds', () => {
    const { world, fauna, s, b, c } = town(20);
    s.pace = 0;
    for (let i = 0; i < s.n; i++) if (s.alive[i]) s.knows2[i] |= K2.copper | K2.houses;
    c.ore = ORE.Tin | ORE.Copper;
    b.culture = { ways: [0, 0, 0.3, 0, 0, 0, 0.8, 0] };
    for (let d = 100; d < 100 + 40 * 30; d++) { _test.noteKnowledge(s, d); _test.techDaily(s, world, fauna, d); }
    expect(TECH.some((t) => bt(b, t.key))).toBe(false);
  }, 60000);
});

describe('specialists', () => {
  it('a fed town with a smithy and a temple keeps a smith and a priest; a lean season sends them back to the fields', () => {
    const world = generateWorld('adrian');
    const eco = createEcology(world), fauna = createFauna(world);
    const s = createSociety(world, eco, fauna);
    settleIn(s, world);
    const b = s.bands[0];
    const c = _test.campOf(s, b)!;
    for (let k = 0; k < 40; k++) addPerson(s, c.x + (k % 5) * 0.3, c.y + 0.5, k % 2, (18 + (k % 25)) * 40);
    computeFamilies(s);
    c.base = true;
    c.structures.push({ kind: 'smithy', x: c.x + 3, y: c.y, progress: 1, angle: 0 }, { kind: 'temple', x: c.x - 3, y: c.y, progress: 1, angle: 0 });
    const n = _test.bandSize(s, b.id);
    c.food = n * 3;
    _test.specialists(s, 50);
    expect(b.crafts![CRAFT.smith]).toBeGreaterThanOrEqual(1);
    expect(b.crafts![CRAFT.priest]).toBeGreaterThanOrEqual(1);
    expect(b.crafts![CRAFT.potter]).toBe(0); // no kiln, no potter
    expect(b.crafts![CRAFT.scholar]).toBe(0); // no school, no monastery
    expect([...Array(s.n).keys()].filter((i) => s.alive[i] && s.craft[i]).length).toBe(b.crafts!.reduce((a, x) => a + x, 0));
    c.food = 0; c.dried = 0;
    _test.specialists(s, 51);
    expect(b.crafts!.every((x) => x === 0)).toBe(true);
    expect([...Array(s.n).keys()].some((i) => s.alive[i] && s.craft[i])).toBe(false);
    // a big town with a monastery keeps scholars
    for (let k = 0; k < 30; k++) addPerson(s, c.x + (k % 5) * 0.3, c.y + 0.8, k % 2, (20 + (k % 25)) * 40);
    c.structures.push({ kind: 'monastery', x: c.x, y: c.y + 6, progress: 1, angle: 0 });
    c.food = _test.bandSize(s, b.id) * 3;
    _test.specialists(s, 52);
    expect(b.crafts![CRAFT.scholar]).toBeGreaterThanOrEqual(1);
  }, 60000);
});

describe('town shape (track 2)', () => {
  const town = (n: number) => {
    const world = generateWorld('adrian');
    const eco = createEcology(world), fauna = createFauna(world);
    const s = createSociety(world, eco, fauna);
    settleIn(s, world);
    const b = s.bands[0];
    const c = _test.campOf(s, b)!;
    for (let k = 0; k < n; k++) addPerson(s, c.x + (k % 5) * 0.3, c.y + 0.5, k % 2, (16 + (k % 20)) * 40);
    computeFamilies(s);
    c.base = true;
    return { world, eco, fauna, s, b, c };
  };
  it('kilns go downwind, the market where paths meet, the castle on high ground', () => {
    const { world: w, s, c } = town(10);
    const wx = Math.cos(w.windAngle), wy = Math.sin(w.windAngle);
    let down = 0;
    for (let k = 0; k < 20; k++) { const p = _test.siteNear(s, w, c, 3, 6, 2, undefined, _test.quarter(s, w, c, 'kiln'))!; down += ((p.x - c.x) * wx + (p.y - c.y) * wy) / Math.hypot(p.x - c.x, p.y - c.y); }
    expect(down / 20).toBeGreaterThan(0.6);
    // a worn road running east of the camp: the market goes on it
    for (let x = 0; x < 12; x++) for (let dy = -1; dy <= 1; dy++) { const t = Math.floor(c.y + dy) * w.width + Math.floor(c.x + x); s.path[t] = 3; }
    let east = 0;
    for (let k = 0; k < 10; k++) { const p = _test.siteNear(s, w, c, 3, 6, 2.2, undefined, _test.quarter(s, w, c, 'market'))!; if (p.x > c.x && Math.abs(p.y - c.y) < 3) east++; }
    expect(east).toBeGreaterThanOrEqual(8);
    let hi = 0, any = 0;
    for (let k = 0; k < 10; k++) {
      const p = _test.siteNear(s, w, c, 5, 9, 4, undefined, _test.quarter(s, w, c, 'castle'))!, q = _test.siteNear(s, w, c, 5, 9, 4)!;
      hi += w.elevation[Math.floor(p.y) * w.width + Math.floor(p.x)]; any += w.elevation[Math.floor(q.y) * w.width + Math.floor(q.x)];
    }
    expect(hi).toBeGreaterThan(any);
  });
  it('houses climb with the era, still in the people\'s own form', async () => {
    const { townForm, encodeForm, Wall, Roof, Plan, STOREY } = await import('../src/sim/culture');
    const land = (stone: number, dry: number) => ({ timber: 0.3, stone, reed: 0, dry, cold: 0, water: 0, waterAngle: 0, flat: 0.5 });
    const daubRound = encodeForm({ plan: Plan.Round, wall: Wall.Daub, roof: Roof.Thatch });
    expect(townForm(daubRound, 4, land(0.5, 0))).toBe(daubRound); // a chiefdom keeps its daub
    expect((townForm(daubRound, 5, land(0.5, 0)) >> 2) & 7).toBe(Wall.Stone); // a town on stony ground builds in stone
    expect((townForm(daubRound, 5, land(0, 0.6)) >> 2) & 7).toBe(Wall.Mud); // in dry country, brick under a flat roof
    expect((townForm(daubRound, 5, land(0, 0.6)) >> 5) & 7).toBe(Roof.Flat);
    expect(townForm(daubRound, 6, land(0.5, 0)) & STOREY).toBe(0); // a round house stays one storey…
    const b7 = townForm(daubRound, 7, land(0.5, 0));
    expect(b7 & 3).toBe(Plan.Rect); // …until the borough squares it
    expect(b7 & STOREY).toBe(STOREY);
    const timberRect = encodeForm({ plan: Plan.Rect, wall: Wall.Timber, roof: Roof.Shingle });
    expect(townForm(timberRect, 5, land(0.5, 0))).toBe(timberRect); // timber is good enough for a town
    expect(townForm(timberRect, 6, land(0.5, 0))).toBe(timberRect | STOREY);
    for (const st of [daubRound, timberRect]) for (let e = 0; e <= 8; e++) { const t = townForm(st, e, land(0.3, 0.3)); expect(townForm(t, e, land(0.3, 0.3))).toBe(t); } // settled: no endless rebuilding
  });
  it('houses spill out past the wall, and a new, wider wall takes them in', () => {
    const { world, fauna, s, b, c } = town(60);
    for (let i = 0; i < s.n; i++) if (s.alive[i]) s.knows2[i] |= K2.houses;
    const k = T.walls; (b.tech ??= new Uint32Array(4))[kWord(k) - 2] |= kBit(k);
    c.structures.push({ kind: 'wall', x: c.x, y: c.y, progress: 1, angle: 0, radius: 6 });
    for (let q = 0; q < 12; q++) { const a = (q / 12) * Math.PI * 2, r = q < 4 ? 3 : 9; c.structures.push({ kind: 'house', x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r, progress: 1, angle: 0 }); }
    _test.techDaily(s, world, fauna, 40 * 50 + 13);
    const wall = c.structures.find((t) => t.kind === 'wall')!;
    expect(wall.radius).toBeGreaterThan(9);
    expect(wall.progress).toBeLessThan(1);
    expect(s.events.some((e) => /outgrown their walls/.test(e.text))).toBe(true);
  });
});
