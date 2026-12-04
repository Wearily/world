// Faith (docs/PROGRESSION.md §7, track 6): spirits at the stone, prophets in a crisis, missionaries,
// heresy, and what a faith does to relations, sickness, hunting and war.
import { describe, expect, it } from 'vitest';
import { createEcology } from '../src/sim/ecology';
import { createFauna } from '../src/sim/fauna';
import { K2 } from '../src/sim/knowledge';
import { _test, addPerson, computeFamilies, createSociety, faithLine, settleIn, type Society } from '../src/sim/people';
import { generateWorld } from '../src/sim/worldgen';

const Y = 40;

/** two settled villages of `n` people each, 30 tiles apart; band a is a chiefdom (era 4) */
function two(n = 26) {
  const world = generateWorld('adrian');
  const eco = createEcology(world), fauna = createFauna(world);
  const s = createSociety(world, eco, fauna);
  settleIn(s, world);
  const c0 = _test.campOf(s, s.bands[0])!;
  for (let k = 0; k < 2 * n - 14; k++) addPerson(s, c0.x + (k % 5) * 0.3, c0.y + 0.5, k % 2, (18 + (k % 25)) * Y);
  computeFamilies(s);
  _test.maybeSplit(s, world, eco, fauna, s.bands[0], 40, true);
  const [a, b] = s.bands;
  const all = [...Array(s.n).keys()].filter((i) => s.alive[i]);
  all.forEach((i, k) => { s.band[i] = k < n ? a.id : b.id; });
  s.rosterDirty = true;
  s.camps.push({ ...structuredClone(c0), id: s.camps.length, x: c0.x + 30, structures: [], band: b.id }); b.camp = s.camps.length - 1; b.move = null;
  const ca = _test.campOf(s, a)!, cb = _test.campOf(s, b)!;
  for (const cc of [ca, cb]) { cc.base = true; cc.left = -1; cc.structures.push({ kind: 'house', x: cc.x + 2, y: cc.y, progress: 1, angle: 0 }); cc.food = 200; }
  a.chief = true; b.chief = true;
  for (let i = 0; i < s.n; i++) if (s.alive[i]) s.health[i] = 1;
  return { world, eco, fauna, s, a, b, ca, cb };
}

/** run the seasonal faith pass over enough days to reach every band's turn */
const seasons = (s: Society, w: ReturnType<typeof generateWorld>, fauna: ReturnType<typeof createFauna>, from: number, n: number) => { for (let d = from; d < from + n * 10; d++) _test.faithDaily(s, w, fauna, d); };

describe('faith', () => {
  it('a hamlet with a standing stone makes its land sacred; a newcomer to the stone takes it up; daughters keep it', () => {
    const { world, eco, fauna, s, a, b, ca, cb } = two();
    s.marks.push({ kind: 'stone', x: ca.x + 3, y: ca.y - 2, day: 0, style: 0, name: a.name });
    seasons(s, world, fauna, 100, 1);
    expect(a.faith).toBeDefined();
    const f = s.faiths[a.faith!];
    expect(f.kind).toBe('spirits');
    expect(f.name.length).toBeGreaterThan(4);
    expect(faithLine(s, a)).toMatch(/^Offerings to /);
    expect(b.faith).toBeUndefined(); // no stone, no shrine
    // a shrine is enough on its own (and the pass runs whichever band was stepped last)
    const { s: s2, a: a2, b: b2, world: w2, fauna: f2 } = two();
    for (let i = 0; i < s2.n; i++) if (s2.alive[i] && s2.band[i] === a2.id) s2.knows2[i] |= K2.shrine;
    _test.useBand(s2, b2);
    seasons(s2, w2, f2, 100, 1);
    expect(a2.faith).toBeDefined();
    expect(s2.events.some((e) => /at their shrine/.test(e.text))).toBe(true);
    // b moves next to a's stone: in time it takes up the same spirits
    cb.x = ca.x + 6; cb.y = ca.y;
    seasons(s, world, fauna, 200, 30);
    expect(b.faith).toBe(a.faith);
    expect(_test.faithBond(s, a, b)).toBeGreaterThan(0);
    // a daughter band keeps its mother's faith
    _test.useBand(s, a);
    for (let k = 0; k < 20; k++) addPerson(s, ca.x, ca.y, k % 2, (20 + k) * Y);
    computeFamilies(s);
    const nb0 = s.bands.length;
    _test.maybeSplit(s, world, eco, fauna, a, 900, true);
    if (s.bands.length > nb0) expect(s.bands[nb0].faith).toBe(a.faith);
  });

  it('a famine raises a prophet whose faith teaches sharing; missionaries carry it to a neighbour', () => {
    const { s, a, b } = two();
    const rng = s.rng;
    s.rng = () => 0.05;
    _test.useBand(s, b); // the crisis can come while another band is being stepped
    _test.crisis(s, a, 'famine', 500);
    s.rng = rng;
    expect(a.faith).toBeDefined();
    const f = s.faiths[a.faith!];
    expect(f.kind).toBe('revealed');
    expect(f.tenet).toBe('sharing');
    expect(f.founder).toBeTruthy();
    expect(s.events.some((e) => /began to preach that no one may eat while a neighbour starves/.test(e.text))).toBe(true);
    expect(faithLine(s, a)).toMatch(/\(sharing\)/);
    // not again for a generation
    const n = s.faiths.length;
    s.rng = () => 0.05; _test.crisis(s, a, 'plague', 600); s.rng = rng;
    expect(s.faiths.length).toBe(n);
    // missionaries: b has no faith, so it is open to it
    a.crafts = [0, 0, 0, 2, 0, 0];
    for (let k = 0; k < 60 && b.faith === undefined; k++) _test.mission(s, a, _test.campOf(s, a)!, 700 + k);
    expect(b.faith).toBe(a.faith);
    expect(s.events.some((e) => /came from .*took up the faith/.test(e.text))).toBe(true);
  });

  it('a prophet in a temple town is a heretic: the followers leave with a faith of their own', () => {
    const { world, eco, fauna, s, a, ca } = two(40);
    const rng = s.rng;
    s.rng = () => 0.05; _test.crisis(s, a, 'plague', 100); s.rng = rng;
    const first = a.faith!;
    ca.structures.push({ kind: 'temple', x: ca.x - 3, y: ca.y, progress: 1, angle: 0 });
    a.prophet = -1e9;
    // a leader, and half the village fond of the next prophet
    const mem = [...Array(s.n).keys()].filter((i) => s.alive[i] && s.band[i] === a.id && s.age[i] >= 16 * Y);
    a.leader = mem[0]; s.standing[mem[0]] = 0.2;
    s.rng = () => 0.05; _test.crisis(s, a, 'conquest', 2000); s.rng = rng;
    expect(a.faith).toBe(first);
    expect(a.heresy).toBeDefined();
    const prophet = a.heresy!.prophet;
    const N = Math.round(Math.sqrt(s.opinion.length));
    for (const i of mem) { const half = mem.indexOf(i) % 2 === 1 || i === prophet; s.opinion[i * N + prophet] = half ? 0.7 : -0.3; s.opinion[i * N + a.leader!] = half ? -0.3 : 0.6; }
    computeFamilies(s);
    _test.useBand(s, a);
    const nb0 = s.bands.length;
    _test.maybeSplit(s, world, eco, fauna, a, 2001, true);
    expect(s.bands.length).toBe(nb0 + 1);
    const h = s.bands[nb0];
    expect(s.band[prophet]).toBe(h.id);
    expect(h.faith).not.toBe(first);
    expect(s.faiths[h.faith!].tenet).toBe('deliverance');
    expect(s.faiths[h.faith!].parent).toBe(first);
    expect(a.affinity[h.id]).toBeLessThan(0);
    expect(_test.faithBond(s, a, h)).toBeLessThan(0);
    expect(_test.holyWar(s, h, a)).toBe(true);
    expect(s.events.some((e) => /would not give up/.test(e.text))).toBe(true);
  });

  it('a revered grazer is never hunted; purity keeps out some of a neighbour\'s sickness', () => {
    const { world, fauna, s, a, b } = two();
    // a spirits faith revering whatever beast is nearest the first hunter
    const i = [...Array(s.n).keys()].find((k) => s.alive[k] && s.band[k] === a.id)!;
    const free = _test.findPrey(s, world, fauna, i, 3);
    if (free >= 0) {
      const sp = fauna.species[free];
      s.faiths.push({ id: s.faiths.length, name: 'the beast', kind: 'spirits', taboo: sp, x: 0, y: 0, founded: 0, band: a.id });
      a.faith = s.faiths.length - 1;
      for (let k = 0; k < 20; k++) { const j = _test.findPrey(s, world, fauna, i, 1 + (k % 4)); if (j >= 0) expect(fauna.species[j]).not.toBe(sp); }
    }
    // purity: of many contacts with a sick neighbour, fewer catch it
    const catches = (tenet?: 'purity') => {
      let n = 0;
      s.faiths.push({ id: s.faiths.length, name: 'test', kind: 'revealed', tenet: tenet ?? 'sharing', x: 0, y: 0, founded: 0, band: b.id });
      b.faith = s.faiths.length - 1;
      for (let k = 0; k < 200; k++) {
        a.sick = { name: 'a fever', start: 0, until: 9999, dead: 0, severity: 1 };
        b.sick = null; b.immune = 0;
        _test.catchSickness(s, b, a, 100);
        if (b.sick) n++;
      }
      b.sick = null;
      return n;
    };
    expect(catches()).toBe(200);
    expect(catches('purity')).toBeLessThan(160);
  });
});
