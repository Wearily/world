// Who has what (docs/PROGRESSION.md §7, track 3): fields held by families, inheritance, estates,
// the landless, risings and contested successions.
import { describe, expect, it } from 'vitest';
import { createEcology } from '../src/sim/ecology';
import { createFauna } from '../src/sim/fauna';
import { _test, addPerson, computeFamilies, createSociety, EST, estateLine, moodFactors, noGoods, settleIn, type Society } from '../src/sim/people';
import { generateWorld } from '../src/sim/worldgen';

const Y = 40;

function village(fieldCount: number) {
  const world = generateWorld('adrian');
  const eco = createEcology(world), fauna = createFauna(world);
  const s = createSociety(world, eco, fauna);
  settleIn(s, world);
  const b = s.bands[0];
  const c = _test.campOf(s, b)!;
  // only the households each test makes
  for (let i = 0; i < s.n; i++) if (s.alive[i]) { s.alive[i] = 0; s.free.push(i); }
  s.rosterDirty = true; b.leader = -1;
  c.base = true; c.left = -1;
  for (let k = 0; k < fieldCount; k++) c.structures.push({ kind: 'field', x: c.x + 5 + (k % 4) * 3.5, y: c.y + 4 + Math.floor(k / 4) * 3.5, progress: 1, angle: 0, grow: 0 });
  return { world, eco, fauna, s, b, c };
}

/** a couple with grown children: father, mother, then the children eldest first (sexes as given) */
function family(s: Society, x: number, y: number, kids: number[]) {
  const dad = addPerson(s, x, y, 1, 50 * Y), mum = addPerson(s, x, y, 0, 47 * Y);
  s.partner[dad] = mum; s.partner[mum] = dad;
  const ch = kids.map((sex, k) => { const i = addPerson(s, x, y, sex, (19 - k * 2) * Y); s.mother[i] = mum; s.father[i] = dad; return i; });
  return { dad, mum, ch };
}

const fieldsOf = (s: Society, c: { structures: { kind: string; hold?: number[] }[] }, i: number) => c.structures.filter((t) => t.kind === 'field' && t.hold?.includes(s.uid[i])).length;

describe('land and inheritance', () => {
  it('fields are allotted to households; when the holder dies, the children share them, or the eldest son takes all', () => {
    for (const custom of ['share', 'eldest'] as const) {
      const { s, b, c } = village(3);
      b.inherit = custom;
      const { dad, mum, ch } = family(s, c.x, c.y, [0, 1, 1]); // a daughter, then two sons
      family(s, c.x + 1, c.y, []);
      computeFamilies(s);
      _test.useBand(s, b);
      // the first year: common land goes to households with none; the couple's household gets one
      for (const f of c.structures) if (f.kind === 'field') (f as { hold?: number[] }).hold = [s.uid[dad]];
      _test.landYearly(s, b, 32);
      expect(fieldsOf(s, c, dad)).toBe(3);
      expect(s.estate[dad]).toBe(EST.farmer);
      // the father dies
      s.alive[dad] = 0; s.free.push(dad); s.rosterDirty = true;
      computeFamilies(s);
      _test.landYearly(s, b, 72);
      if (custom === 'share') {
        for (const k of ch) expect(fieldsOf(s, c, k)).toBe(1);
      } else {
        expect(fieldsOf(s, c, ch[1])).toBe(3); // the eldest son
        expect(fieldsOf(s, c, ch[0]) + fieldsOf(s, c, ch[2])).toBe(0);
      }
      expect(fieldsOf(s, c, mum)).toBe(0);
      // nothing held by the dead, and no field held twice by one person
      for (const f of c.structures) if (f.kind === 'field') {
        const h = (f as { hold?: number[] }).hold ?? [];
        expect(new Set(h).size).toBe(h.length);
        expect(h.includes(s.uid[dad])).toBe(false);
      }
      expect(estateLine(s, b)).toMatch(custom === 'eldest' ? /eldest son/ : /shared/);
    }
  });

  it('where land is short a chiefdom turns to the eldest son, and younger sons are left landless', () => {
    const { s, b, c } = village(2);
    b.chief = true;
    const fams = [0, 1, 2, 3, 4].map((k) => family(s, c.x + k * 0.4, c.y + 1, [1, 1]));
    computeFamilies(s);
    _test.useBand(s, b);
    let turned = false;
    for (let y = 0; y < 60 && !turned; y++) { _test.landYearly(s, b, 32 + y * Y); turned = b.inherit === 'eldest'; }
    expect(turned).toBe(true);
    expect(s.events.some((e) => /eldest son/.test(e.text))).toBe(true);
    // two fields, five households: most are landless, and they feel it
    const landless = [...Array(s.n).keys()].filter((i) => s.alive[i] && s.age[i] >= 16 * Y && s.estate[i] === EST.landless);
    expect(landless.length).toBeGreaterThan(4);
    void fams;
  });
});

describe('estates and risings', () => {
  const setup = (temper: number) => {
    const v = village(6);
    const { s, b, c } = v;
    b.chief = true; b.inherit = 'eldest';
    // one great family holds all four fields; eight landless households
    const lord = family(s, c.x, c.y, [1]);
    const fl = c.structures.filter((t) => t.kind === 'field') as { hold?: number[] }[];
    for (const f of fl.slice(0, 4)) f.hold = [s.uid[lord.dad]];
    for (const f of fl.slice(4)) f.hold = [s.uid[family(s, c.x - 1, c.y, [0]).dad]];
    const poor = [...Array(8).keys()].map((k) => family(s, c.x + 1 + k * 0.3, c.y + 2, [1, 0]));
    b.leader = lord.dad; s.temper[lord.dad] = temper;
    computeFamilies(s);
    _test.useBand(s, b);
    b.rose = 0; // no rising of their own while we look
    _test.landYearly(s, b, 32);
    b.exodus = undefined;
    return { ...v, lord, poor };
  };

  it('the ruler and kin are high born; those with no land are landless and less happy', () => {
    const { s, lord, poor } = setup(0);
    expect(s.estate[lord.dad]).toBe(EST.noble);
    expect(s.estate[lord.ch[0]]).toBe(EST.noble);
    expect(s.estate[poor[0].dad]).toBe(EST.landless);
    const why = moodFactors(s, poor[0].dad, 40).map(([w]) => w);
    expect(why).toContain('no land of their own');
  });

  it('a rising under a hard ruler is put down with killing; under a mild one the great holdings are broken up', () => {
    {
      const { s, b, c, lord, poor } = setup(0.8);
      const mem = [...Array(s.n).keys()].filter((i) => s.alive[i] && s.band[i] === b.id);
      const byUid = new Map(mem.map((i) => [s.uid[i], i]));
      _test.rising(s, b, 400, c.structures.filter((t) => t.kind === 'field'), byUid, mem);
      expect(s.events.some((e) => /put them down/.test(e.text))).toBe(true);
      expect(poor.some((p) => s.health[p.dad] === 0 || s.health[p.ch[0]] === 0)).toBe(true);
      expect(fieldsOf(s, c, lord.dad)).toBe(4);
    }
    {
      const { s, b, c, lord } = setup(-0.6);
      const mem = [...Array(s.n).keys()].filter((i) => s.alive[i] && s.band[i] === b.id);
      const byUid = new Map(mem.map((i) => [s.uid[i], i]));
      _test.rising(s, b, 400, c.structures.filter((t) => t.kind === 'field'), byUid, mem);
      expect(s.events.some((e) => /heard them/.test(e.text))).toBe(true);
      expect(fieldsOf(s, c, lord.dad)).toBe(3);
      expect(b.inherit).toBe('share');
    }
  });

  it('the landless leave to clear land of their own', () => {
    const { world, eco, fauna, s, b } = setup(0);
    b.exodus = true;
    const n0 = s.bands.length;
    _test.maybeSplit(s, world, eco, fauna, b, 400, true);
    expect(s.bands.length).toBe(n0 + 1);
    const nb = s.bands[n0];
    const went = [...Array(s.n).keys()].filter((i) => s.alive[i] && s.band[i] === nb.id);
    expect(went.every((i) => s.estate[i] === EST.landless)).toBe(true);
    expect(s.events.some((e) => /younger sons with no land/.test(e.text))).toBe(true);
  });

  it('a contested succession breaks the band in a civil war, and the two sides hold a grudge', () => {
    const { world, eco, fauna, s, b, lord, poor } = setup(0);
    // the rival: a respected landless man most of the poor trust more than the heir
    const rival = poor[0].dad, heir = lord.ch[0];
    s.standing[rival] = 0.9; s.standing[heir] = 0.3;
    const N = Math.round(Math.sqrt(s.opinion.length));
    for (let i = 0; i < s.n; i++) if (s.alive[i]) {
      const poorSide = poor.slice(0, 5).some((p) => p.dad === i || p.mum === i || p.ch.includes(i));
      s.opinion[i * N + rival] = poorSide ? 0.6 : -0.3;
      s.opinion[i * N + heir] = poorSide ? -0.4 : 0.4;
    }
    // the old chief dies
    s.alive[lord.dad] = 0; s.free.push(lord.dad); s.rosterDirty = true;
    computeFamilies(s);
    const rng = s.rng;
    s.rng = () => 0.1; // the rival presses the claim
    _test.leaders(s, 400);
    s.rng = rng;
    expect(b.leader).toBe(heir);
    expect(b.dispute?.rival).toBe(rival);
    const n0 = s.bands.length;
    _test.useBand(s, b);
    _test.maybeSplit(s, world, eco, fauna, b, 600, true);
    expect(s.bands.length).toBe(n0 + 1);
    const nb = s.bands[n0];
    expect(s.band[rival]).toBe(nb.id);
    expect(nb.leader).toBe(rival);
    expect(b.affinity[nb.id]).toBeLessThan(0);
    expect(b.grudge?.[nb.id] ?? 0).toBeGreaterThan(0.4);
    expect(s.events.some((e) => /civil war/.test(e.text))).toBe(true);
  });

  it('the heirs of a chief carry on the ruling house; anyone else ends it and founds their own', () => {
    const { s, b } = setup(0);
    b.chief = true;
    _test.reign(s, b, 'Aru', 100);
    expect(b.house).toEqual({ name: 'Aru', from: 100, rulers: 1 });
    _test.reign(s, b, 'Tam', 900, true); // the heir
    expect(b.house?.name).toBe('Aru');
    expect(b.house?.rulers).toBe(2);
    _test.reign(s, b, 'Ilo', 1700); // not of the line
    expect(s.houses?.length).toBe(1);
    expect(s.houses![0]).toMatchObject({ name: 'Aru', band: b.id, from: 100, to: 1700, rulers: 2 });
    expect(b.house).toEqual({ name: 'Ilo', from: 1700, rulers: 1 });
    expect(s.events.some((e) => /house of Aru.*has fallen/.test(e.text))).toBe(true);
    expect(s.events.some((e) => /new ruling house/.test(e.text))).toBe(true);
    // elders, not chiefs: no house
    b.chief = false;
    _test.reign(s, b, 'Ena', 2000);
    expect(b.house).toBeUndefined();
  });
  it('the bold flee to the woods as outlaws: everyone is against them, and they rob traders on the road', () => {
    const { world, eco, fauna, s, b, c } = setup(0);
    b.outlaws = 'rising';
    const n0 = s.bands.length;
    _test.maybeSplit(s, world, eco, fauna, b, 400, true);
    expect(s.bands.length).toBe(n0 + 1);
    const ol = s.bands[n0];
    expect(ol.outlaw).toBe(400);
    const men = [...Array(s.n).keys()].filter((i) => s.alive[i] && s.band[i] === ol.id);
    expect(men.length).toBeGreaterThanOrEqual(3);
    expect(men.every((i) => s.sex[i] === 1 && s.estate[i] === EST.landless && s.partner[i] < 0)).toBe(true);
    expect(b.affinity[ol.id]).toBeLessThan(-0.3);
    expect(b.grudge?.[ol.id] ?? 0).toBeGreaterThan(0.4);
    expect(s.events.some((e) => /to the woods/.test(e.text))).toBe(true);
    // their camp in the woods, and a trader of the village walking past it
    if (ol.camp === b.camp || !_test.campOf(s, ol)) { s.camps.push({ ...structuredClone(c), id: s.camps.length, x: c.x + 20, structures: [], base: false }); ol.camp = s.camps.length - 1; }
    ol.move = null;
    const oc = _test.campOf(s, ol)!;
    const trader = [...Array(s.n).keys()].find((i) => s.alive[i] && s.band[i] === b.id && s.age[i] >= 16 * Y)!;
    s.pack[trader] = 0; s.packAmt[trader] = 5; s.visiting[trader] = b.id; s.x[trader] = oc.x + 3; s.y[trader] = oc.y;
    oc.goods = noGoods();
    const before = Object.values(oc.goods).reduce((a, v) => a + (v as number), 0);
    for (let d = 0; d < 40 && s.pack[trader] >= 0; d++) _test.outlawLife(s, 401 + d);
    expect(s.pack[trader]).toBe(-1);
    expect(Object.values(oc.goods ?? {}).reduce((a, v) => a + (v as number), 0)).toBe(before + 5);
    expect(s.events.some((e) => /waylaid/.test(e.text))).toBe(true);
    expect(b.grudge?.[ol.id] ?? 0).toBeGreaterThan(0.6);
  });
});

describe('a child on the seat', () => {
  it('a ruling house keeps the seat for a child heir; the mother rules until they come of age', () => {
    const { s, b, c } = village(0);
    b.chief = true;
    const king = addPerson(s, c.x, c.y, 1, 40 * Y), queen = addPerson(s, c.x, c.y, 0, 33 * Y);
    s.partner[king] = queen; s.partner[queen] = king;
    const prince = addPerson(s, c.x, c.y, 1, 9 * Y);
    s.mother[prince] = queen; s.father[prince] = king;
    for (let k = 0; k < 6; k++) addPerson(s, c.x + 1, c.y, k % 2, (25 + k) * Y);
    b.leader = king; b.leaderName = s.name[king];
    _test.reign(s, b, s.name[king], 10);
    expect(b.house?.name).toBe(s.name[king]);
    // the king dies with no grown heir
    s.alive[king] = 0; s.free.push(king); s.rosterDirty = true;
    computeFamilies(s);
    _test.leaders(s, 400);
    expect(b.regency?.ward).toBe(prince);
    expect(b.leader).toBe(queen);
    expect(b.house?.name).toBe(s.name[king]); // the house goes on
    expect(s.events.some((e) => /a child of 9/.test(e.text))).toBe(true);
    expect(s.logs[prince].some((e) => e.m && /as a child/.test(e.text))).toBe(true);
    // years later the prince comes of age and takes the seat
    s.age[prince] = 18 * Y;
    _test.leaders(s, 400 + 9 * Y);
    expect(b.regency).toBeUndefined();
    expect(b.leader).toBe(prince);
    expect(b.house?.name).toBe(s.name[king]);
    expect(s.events.some((e) => /has come of age/.test(e.text))).toBe(true);
  });

  it('a hard regent with no love for the child may set them aside; the house falls', () => {
    const { s, b, c } = village(0);
    b.chief = true;
    const king = addPerson(s, c.x, c.y, 1, 40 * Y);
    const prince = addPerson(s, c.x, c.y, 0, 6 * Y);
    s.father[prince] = king;
    const uncle = addPerson(s, c.x, c.y, 1, 38 * Y);
    for (let k = 0; k < 6; k++) addPerson(s, c.x + 1, c.y, k % 2, (25 + k) * Y);
    s.standing[uncle] = 0.9; s.temper[uncle] = 0.8;
    const N = Math.round(Math.sqrt(s.opinion.length));
    s.opinion[uncle * N + prince] = -0.2;
    b.leader = king; b.leaderName = s.name[king];
    _test.reign(s, b, s.name[king], 10);
    s.alive[king] = 0; s.free.push(king); s.rosterDirty = true;
    computeFamilies(s);
    _test.leaders(s, 400);
    expect(b.leader).toBe(uncle);
    expect(b.regency?.ward).toBe(prince);
    const rng = s.rng;
    s.rng = () => 0.01;
    _test.leaders(s, 405);
    s.rng = rng;
    expect(b.regency).toBeUndefined();
    expect(b.leader).toBe(uncle);
    expect(b.house?.name).toBe(s.name[uncle]);
    expect(s.events.some((e) => /set the child aside/.test(e.text))).toBe(true);
  });
});
