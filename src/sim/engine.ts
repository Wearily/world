// The simulation without a host: the world, its systems in their fixed order, the snapshots the
// renderer draws, and saving/loading. The Web Worker (the single-player game) and the server
// (the global world, server/) both drive one of these. One engine per process: some systems keep
// per-run state at module level.

import { DAYS_PER_YEAR, START_TICK, TICKS_PER_DAY, seasonTemp, timeFromTick, type GameTime } from './clock';
import { WCELL, climateCold, createWeather, updateWeather, type Weather } from './climate';
import { createEcology, stepEcology, type Ecology } from './ecology';
import { createFauna, setHumans, stepFauna, type Fauna } from './fauna';
import { SPECIES } from './species';
import { ALL_KNOWLEDGE, K, K2 } from './knowledge';
import { faithLine, EST, EST_NAMES, estateLine, bandTies, goodsLine, routeList, CRAFT_NAMES, HERD_NAMES, Task, bandMoodWords, moodFactors, personKnows, bandEra, landKnownShare, temperWord, createSociety, TERR, eraNext, settleIn, setPeopleCap, DEFAULT_CAP, stepSociety, pathList, newRange, type Society, type Band } from './people';
import { isWater } from './biomes';
import { LAYOUT_NAMES, PLAN_NAMES, WALL_NAMES, identity } from './culture';
import { TASK_CANOE, type FaunaSnapshot, type FireSnapshot, type NatureSnapshot, type PersonDetail, type SocietyDetail, type SocietySnapshot, type WeatherSnapshot } from './protocol';
import { generateWorld, type WorldData } from './worldgen';
import { addFireFields, stepFire } from './wildfire';
import { decodeState, encodeState } from './save';

/** Bumped whenever saved state changes shape; `migrate` brings older saves up to it. */
export const SAVE_VERSION = 3;

/** Everything that is the world. Saved and loaded whole. */
export interface SimState {
  v: number;
  tick: number;
  world: WorldData;
  weather: Weather;
  eco: Ecology;
  fauna: Fauna;
  society: Society;
}

/** A rectangle of tiles someone is looking at: only what is inside (plus a margin) is sent. */
export interface View { x0: number; y0: number; x1: number; y1: number }

export interface GenerateOpts { seed: string; size: number; startDay?: number; pace?: number; cap?: number }

/**
 * Old saves → this code. Each step takes a save of version k to k + 1, filling what was added with
 * what a new world would have. The server keeps the save from before a migration (server/store.ts).
 */
const MIGRATIONS: ((s: SimState) => void)[] = [
  // 1 → 2: beasts that stalk people (fauna.quarry, fauna.maneater); deaths by fire (a cause more); wildfire (eco.fire, eco.char)
  (s) => {
    addFireFields(s.eco);
    const N = s.fauna.alive.length;
    s.fauna.quarry ??= new Int32Array(N);
    s.fauna.maneater ??= new Uint8Array(N);
    while (s.society.deaths.length < 8) s.society.deaths.push(0);
    while (s.society.annalDeaths && s.society.annalDeaths.length < 8) s.society.annalDeaths.push(0);
  },
  // 2 → 3: named sicknesses the island remembers (society.ills), and who has lived through which (society.had)
  (s) => {
    s.society.ills ??= [];
    s.society.had ??= new Uint32Array(s.society.alive.length);
  },
];
export function migrate(s: SimState): SimState {
  if (s.v > SAVE_VERSION) throw new Error(`save is version ${s.v}, this code reads up to ${SAVE_VERSION}`);
  while (s.v < SAVE_VERSION) { MIGRATIONS[s.v - 1](s); s.v++; }
  return s;
}

const YEAR_DAYS = DAYS_PER_YEAR;
const q = (f: Float32Array) => {
  const out = new Uint8Array(f.length);
  for (let i = 0; i < f.length; i++) out[i] = f[i] * 255 + 0.5;
  return out;
};
const inside = (v: View | undefined, x: number, y: number, m: number) => !v || (x >= v.x0 - m && x <= v.x1 + m && y >= v.y0 - m && y <= v.y1 + m);

/** A chiefdom's ruling house and the one before it, e.g. 'The house of Aru since year 54 (3 rulers); before them the house of Bo, years 12–54'. */
/** A person's partner for the card; a man with a second wife shows both ("Ana & Tiri"), a second wife her husband. */
function partnerNames(s: Society, i: number, nameOf: (k: number) => string | null): string | null {
  const p = s.partner[i];
  if (p < 0) return null;
  const names = [nameOf(p)];
  for (let j = 0; j < s.n; j++) if (j !== p && s.alive[j] && s.partner[j] === i) names.push(nameOf(j));
  if (s.partner[p] !== i && s.sex[i] === 0) names[0] += ' (as his second wife)';
  return names.filter(Boolean).join(' & ');
}
function houseLine(s: Society, b: Band): string {
  const yr = (d: number) => Math.floor(d / YEAR_DAYS) + 1;
  const now = b.house ? `The house of ${b.house.name} since year ${yr(b.house.from)} (${b.house.rulers} ruler${b.house.rulers === 1 ? '' : 's'})` : '';
  const before = (s.houses ?? []).filter((h) => h.band === b.id).pop();
  const then = before ? `the house of ${before.name}, years ${yr(before.from)}–${yr(before.to)}` : '';
  return now && then ? `${now}; before them ${then}` : now || (then ? `Once ruled by ${then}` : '');
}

export class Engine {
  state: SimState | null = null;
  /** set when a day ends (plants changed: time to send nature again); whoever sends it clears it */
  dayEnded = false;

  get tick() { return this.state?.tick ?? 0; }
  get world() { return this.state?.world ?? null; }

  generate(o: GenerateOpts) {
    const world = generateWorld(o.seed, o.size, o.size);
    const weather = createWeather(world);
    const eco = createEcology(world);
    const fauna = createFauna(world);
    setPeopleCap(o.cap ?? DEFAULT_CAP);
    const society = createSociety(world, eco, fauna);
    society.pace = o.pace ?? 1;
    settleIn(society, world);
    this.state = { v: SAVE_VERSION, tick: START_TICK, world, weather, eco, fauna, society };
    for (let t = 0; t < (o.startDay ?? 0) * TICKS_PER_DAY; t++) this.step();
  }

  /**
   * One fixed simulation step. Systems run in this order:
   *   weather → ecology (a slice of rows) → wildfire → animals → people
   * Rule: systems only read/write sim state and use seeded RNG, never Math.random()
   * or wall-clock time, so a seed + inputs always replays the same history.
   */
  step() {
    const s = this.state;
    if (!s) return;
    const tick = ++s.tick;
    updateWeather(s.weather, tick);
    stepEcology(s.eco, s.world, s.weather, tick);
    stepFire(s.eco, s.world, s.weather, tick);
    stepFauna(s.fauna, s.world, s.eco, tick);
    stepSociety(s.society, s.world, s.eco, s.fauna, tick);
    if (tick % TICKS_PER_DAY === 0) this.dayEnded = true;
  }

  save(): Uint8Array {
    const s = this.state;
    if (!s) throw new Error('nothing to save');
    // the weather's noise functions are made from the seed at the start: rebuilt on load, not saved
    const { noise: _n, slow: _s, ...weather } = s.weather;
    return encodeState({ ...s, weather });
  }

  /** Load a save (migrated to this code first). Module-level state the systems keep is set up as a fresh run would have it. */
  load(bytes: Uint8Array) {
    const s = migrate(decodeState<SimState>(bytes));
    const fresh = createWeather(s.world);
    s.weather.noise = fresh.noise; s.weather.slow = fresh.slow; s.weather.seed = s.world.seed;
    setPeopleCap(s.society.alive.length);
    newRange(s.world); // the size of band mental maps
    setHumans(s.society.presence);
    this.state = s;
  }

  // ── snapshots ────────────────────────────────────────────────────────────────

  nature(): NatureSnapshot | null {
    const e = this.state?.eco;
    if (!e) return null;
    return {
      day: Math.floor(this.tick / TICKS_PER_DAY),
      grass: q(e.grass), shrub: q(e.shrub), trees: q(e.trees), snow: q(e.snow),
      vigor: q(e.vigor), soil: q(e.soil), berries: q(e.berries), flood: q(e.flood), silt: q(e.silt), char: q(e.char), cold: this.state!.weather.cold ?? 0,
    };
  }

  time(): { time: GameTime; seasonTemp: number } {
    const time = timeFromTick(this.tick);
    const w = this.state?.world;
    return { time, seasonTemp: seasonTemp(time.yearPhase) + (w ? climateCold(w.seed, this.tick / TICKS_PER_DAY) : 0) };
  }

  weather(): WeatherSnapshot | undefined {
    const w = this.state?.weather;
    if (!w) return undefined;
    return {
      gw: w.gw, gh: w.gh, cell: WCELL,
      cloud: w.cloud.slice(), rain: w.rain.slice(),
      anomaly: w.anomaly, windAngle: Math.atan2(w.windY, w.windX),
    };
  }

  /** what is burning (in view, with a margin) */
  fires(view?: View): FireSnapshot | undefined {
    const e = this.state?.eco;
    if (!e || !e.burning.length) return undefined;
    const idx: number[] = [], heat: number[] = [];
    for (const i of e.burning) {
      const x = i % e.width, y = (i - x) / e.width;
      if (!inside(view, x, y, 4)) continue;
      idx.push(i); heat.push(Math.min(255, Math.round(e.fire[i] * 255)));
    }
    return { idx: Int32Array.from(idx), heat: Uint8Array.from(heat) };
  }

  fauna(view?: View): FaunaSnapshot | undefined {
    const f = this.state?.fauna;
    if (!f) return undefined;
    const M = 4;
    let n = 0;
    for (let i = 0; i < f.n; i++) if (f.alive[i] && inside(view, f.x[i], f.y[i], M)) n++;
    const s: FaunaSnapshot = {
      count: n, uid: new Uint32Array(n), x: new Float32Array(n), y: new Float32Array(n),
      species: new Uint8Array(n), anim: new Uint8Array(n), facing: new Int8Array(n), flags: new Uint8Array(n),
      carcX: new Float32Array(0), carcY: new Float32Array(0),
    };
    let k = 0;
    for (let i = 0; i < f.n; i++) {
      if (!f.alive[i] || !inside(view, f.x[i], f.y[i], M)) continue;
      s.uid[k] = f.uid[i]; s.x[k] = f.x[i]; s.y[k] = f.y[i]; s.species[k] = f.species[i];
      s.anim[k] = f.anim[i]; s.facing[k] = f.facing[i];
      s.flags[k] = (f.sex[i] ? 1 : 0) | (f.age[i] < SPECIES[f.species[i]].maturity ? 2 : 0);
      k++;
    }
    const cs: number[] = [];
    for (let c = 0; c < f.cN; c++) if (f.meat[c] > 0 && inside(view, f.cx[c], f.cy[c], M)) cs.push(c);
    s.carcX = Float32Array.from(cs, (c) => f.cx[c]);
    s.carcY = Float32Array.from(cs, (c) => f.cy[c]);
    return s;
  }

  /** People (in view, if given) and every camp (the far view draws them all). */
  society(view?: View): SocietySnapshot | undefined {
    const st = this.state;
    if (!st) return undefined;
    const s = st.society, world = st.world, tick = st.tick;
    const M = 4;
    let n = 0;
    for (let i = 0; i < s.n; i++) if (s.alive[i] && inside(view, s.x[i], s.y[i], M)) n++;
    const out: SocietySnapshot = {
      count: n, uid: new Uint32Array(n), x: new Float32Array(n), y: new Float32Array(n), dir: new Uint8Array(n),
      moving: new Uint8Array(n), task: new Uint8Array(n), look: new Uint8Array(n), flags: new Uint8Array(n), emote: new Uint8Array(n), band: new Uint8Array(n), camps: [],
    };
    // bands that keep dogs: some of their adults have one at heel
    const dogs = new Set<number>();
    for (let i = 0; i < s.n; i++) if (s.alive[i] && s.knows[i] & K.dogs) dogs.add(s.band[i]);
    // goods worn: adults of bands with shells to spare wear necklaces, with ochre some paint their faces
    const worn = s.bands.map((b) => { const g = s.camps[b.camp]?.goods; return g ? (g.shells >= 3 ? 16 : 0) | (g.ochre >= 2 ? 32 : 0) : 0; });
    let k = 0;
    for (let i = 0; i < s.n; i++) {
      if (!s.alive[i] || !inside(view, s.x[i], s.y[i], M)) continue;
      out.uid[k] = s.uid[i]; out.x[k] = s.x[i]; out.y[k] = s.y[i]; out.dir[k] = s.dir[i]; out.moving[k] = s.moving[i];
      out.task[k] = s.task[i]; out.look[k] = s.look[i]; out.emote[k] = s.emote[i]; out.band[k] = (s.bands[s.band[i]]?.color ?? 0) | (s.age[i] >= 15 * YEAR_DAYS ? (worn[s.band[i]] ?? 0) & (s.uid[i] % 3 ? 48 : 32) : 0) | (s.bands[s.band[i]]?.chief && s.bands[s.band[i]].leader === i ? 64 : 0);
      const years = s.age[i] / YEAR_DAYS;
      out.flags[k] = (s.sex[i] ? 1 : 0) | (years < 15 ? 2 : 0) | (years >= 45 ? 4 : 0) |
        (s.hunterPref[i] > 0.5 || s.task[i] === Task.Hunt ? 8 : 0) | (s.carryFood[i] > 0.3 ? 16 : 0) | (s.carryWood[i] > 0.3 ? 32 : 0) | (s.carryMeat[i] > 0.3 ? 64 : 0) |
        // on the march adults carry the camp: poles and rolled hides, or baskets
        (s.task[i] === Task.Travel && years >= 15 ? (s.uid[i] % 2 ? 32 : 16) : 0) |
        (dogs.has(s.band[i]) && years >= 15 && (s.hunterPref[i] > 0.5 || s.uid[i] % 4 === 0) ? 128 : 0);
      if (s.pack[i] >= 0) out.flags[k] |= 112; // a trader's pack (food + wood + meat bits together)
      if (s.task[i] === Task.Fish) { const ti = Math.floor(s.y[i]) * world.width + Math.floor(s.x[i]); if (ti >= 0 && ti < world.biome.length && isWater(world.biome[ti])) out.task[k] = TASK_CANOE; }
      k++;
    }
    /** The band has broken camp and is on the march: its stores are on their backs. */
    const packed = (c: { band: number }) => !!s.bands[c.band]?.move?.started;
    // every band's camp in use, plus the last few abandoned ones (their traces)
    const shown = new Set([...s.camps.filter((c) => c.left < 0 || c.ruin || c.structures.some((t) => t.kind === 'pithouse' || t.kind === 'house')), ...s.camps.slice(-6)]);
    for (const c of shown) {
      out.camps.push({ id: c.id, x: c.x, y: c.y, active: c.left < 0, age: (c.left < 0 ? tick / TICKS_PER_DAY : c.left) - c.founded, fire: c.fire, food: c.left < 0 && !packed(c) ? c.food : 0, wood: c.left < 0 && !packed(c) ? c.wood : 0, hides: c.left < 0 && !packed(c) ? c.hides : 0, meat: c.left < 0 ? c.meat : 0, dried: c.left < 0 ? c.dried : 0,
        cooking: c.left < 0 && Array.from({ length: s.n }, (_, i) => i).some((i) => s.alive[i] && s.task[i] === Task.Cook && Math.hypot(s.x[i] - c.x, s.y[i] - c.y) < 1.6), structures: c.structures.map((t) => ({ ...t })), herd: c.left < 0 && c.herd ? { key: SPECIES[c.herd.species].key, n: c.herd.n } : undefined, ...campName(s, c) });
    }
    return out;
  }

  /** The person card for uid (null if there is no such person). */
  person(uid: number): PersonDetail | null {
    const s = this.state?.society;
    if (!s || !uid) return null;
    let i = -1;
    for (let k = 0; k < s.n; k++) if (s.uid[k] === uid) { i = k; break; }
    if (i < 0) return null;
    const tick = this.tick;
    const nameOf = (k: number) => (k >= 0 && s.uid[k] ? s.name[k] + (s.alive[k] ? '' : ' †') : null);
    const children: string[] = [], siblings: string[] = [];
    let grandchildren = 0;
    const m = s.mother[i];
    for (let k = 0; k < s.n; k++) {
      if (!s.alive[k]) continue;
      if (s.mother[k] === i || s.father[k] === i) children.push(s.name[k]);
      else if (m >= 0 && k !== i && s.mother[k] === m) siblings.push(`${s.sex[k] ? 'brother' : 'sister'} ${s.name[k]}`);
      else if (s.mother[k] >= 0 && s.mother[s.mother[k]] === i) grandchildren++;
    }
    const b = s.bands[s.band[i]];
    const years = s.age[i] / YEAR_DAYS;
    return {
      uid, name: s.name[i], age: Math.floor(years), male: s.sex[i] === 1, alive: s.alive[i] === 1,
      band: (b?.name ?? '') + (b?.chief && b.leader === i ? ' (chief)' : '') + (s.craft[i] ? ` (${CRAFT_NAMES[s.craft[i]]})` : s.estate[i] === EST.noble || s.estate[i] === EST.landless || (s.estate[i] === EST.farmer && s.age[i] >= 16 * YEAR_DAYS) ? ` (${EST_NAMES[s.estate[i]]})` : '') + (s.captive[i] >= 0 ? ` (captive, taken from ${s.bands[s.captive[i]]?.name ?? 'another band'})` : ''), bandColor: b?.color ?? 0, look: s.look[i],
      flags: (years < 15 ? 2 : 0) | (years >= 45 ? 4 : 0) | (s.hunterPref[i] > 0.5 ? 8 : 0),
      task: s.task[i], why: s.captive[i] >= 0 ? `${s.why[i]} • a captive of ${b?.name}` : s.why[i],
      energy: s.energy[i], thirst: s.thirst[i], fatigue: s.fatigue[i], cold: s.cold[i], health: s.health[i],
      partner: partnerNames(s, i, nameOf), mother: s.mother[i] >= 0 ? nameOf(s.mother[i]) : null, father: s.father[i] >= 0 ? nameOf(s.father[i]) : null, children, grandmother: m >= 0 && s.mother[m] >= 0 ? nameOf(s.mother[m]) : null, siblings, grandchildren,
      knows: ALL_KNOWLEDGE.filter((_, k) => personKnows(s, i, k)).map((d) => d.key), standing: s.standing[i], had: s.ills.filter((_, k) => (s.had[i] >>> k) & 1).map((x) => x.name),
      mood: s.mood[i], moodWhy: moodFactors(s, i, Math.floor(tick / TICKS_PER_DAY)).sort((a, c) => Math.abs(c[1]) - Math.abs(a[1])).slice(0, 4).map(([w, v]) => `${v > 0 ? '+' : '-'}${w}`),
      x: s.x[i], y: s.y[i], log: s.logs[i].filter((e) => !e.m).slice(-6).map((e) => ({ day: e.day, text: e.text })), life: s.logs[i].filter((e) => e.m).map((e) => ({ day: e.day, text: e.text })),
    };
  }

  /** Versions of the territory and paths last put in a detail (the caller keeps them per viewer). */
  get territoryVersion() { return this.state?.society.territoryVersion ?? -1; }
  get pathVersion() { return this.state?.society.pathVersion ?? -1; }

  /** The slow-changing facts for the panels. Territory and paths go in only if asked for (they are big). */
  detail(withTerritory: boolean, withPaths: boolean): SocietyDetail | null {
    const st = this.state;
    if (!st) return null;
    const s = st.society, world = st.world;
    const day = Math.floor(st.tick / TICKS_PER_DAY);
    /** does anyone in band b know this (second mask)? */
    const bandKnows2 = (b: { id: number }, bit: number) => { for (let i = 0; i < s.n; i++) if (s.alive[i] && s.band[i] === b.id && s.knows2[i] & bit) return true; return false; };
    const bands = s.bands.map((b) => {
      let size = 0, adults = 0;
      for (let i = 0; i < s.n; i++) if (s.alive[i] && s.band[i] === b.id) { size++; if (s.age[i] >= 15 * YEAR_DAYS) adults++; }
      const c = s.camps[b.camp];
      const herd0 = c && c.left < 0 && c.herd ? `${c.herd.n} ${HERD_NAMES[SPECIES[c.herd.species].key] ?? SPECIES[c.herd.species].name.toLowerCase()}` : undefined;
      const herd = c && c.left < 0 && c.oxen ? (herd0 ? `${herd0}, a yoke of oxen` : 'a yoke of oxen') : herd0;
      return { id: b.id, name: b.name, color: b.color, size, era: bandEra(s, b), herd, leader: b.leader !== undefined && b.leader >= 0 && s.alive[b.leader] && s.band[b.leader] === b.id ? `${s.name[b.leader]} (${temperWord(s, b.leader)})${b.regency ? `, regent for the young ${b.regency.name}` : ''}` : '', goods: goodsLine(s, b), land: Math.round(landKnownShare(world, b) * 100), scouts: !!b.party, trek: !!b.move?.long, feud: (b.grudge ?? []).map((g, k) => (g >= 0.8 && s.bands[k] ? s.bands[k].name : '')).filter(Boolean).join(', '), raiding: !!b.war && !b.war.struck, captives: [...Array(s.n).keys()].filter((i) => s.alive[i] && s.band[i] === b.id && s.captive[i] >= 0).length, sick: b.sick?.name ?? '', identity: identity(b.culture, { copper: bandKnows2(b, K2.copper), shrine: bandKnows2(b, K2.shrine), canoe: bandKnows2(b, K2.canoe) }), builds: b.culture?.house ? `${PLAN_NAMES[b.culture.house.plan]} houses of ${WALL_NAMES[b.culture.house.wall]}, ${LAYOUT_NAMES[b.culture.layout ?? 0]}` : '', mood: bandMoodWords(s, b, day), crafts: (b.crafts ?? []).map((n, k) => (n ? `${n} ${CRAFT_NAMES[k]}${n > 1 ? 's' : ''}` : '')).filter(Boolean).join(', '), rule: b.outlaw !== undefined ? 'Outlaws in the woods: they live by what they can take' : b.polity === 'absolute' ? `An absolute monarchy${b.leaderName ? `, ${b.leaderName}` : ''}: a standing army behind the throne` : b.polity === 'feudal' ? `A feudal lordship${b.leaderName ? `, Lord ${b.leaderName}` : ''}${b.tributaries ? ` with ${b.tributaries} vassal peoples` : ''}` : b.polity === 'crown' ? `A crown ruling through officials${b.leaderName ? `, ${b.leaderName}` : ''}` : b.polity === 'empire' ? `An empire${b.leaderName ? `, Emperor ${b.leaderName}` : ''}${b.tributaries ? ` over ${b.tributaries} peoples` : ''}` : b.polity === 'king' ? `A kingdom${b.leaderName ? `, King ${b.leaderName}` : ''}` : b.polity === 'republic' ? 'A republic: the assembly makes the law' : b.polity === 'riders' ? `Horse lords${b.leaderName ? ` under ${b.leaderName}` : ''}` : b.polity === 'temple' ? 'The temple keepers hold the store' : b.league !== undefined ? (b.league === b.id ? 'Head of a market league' : `In the market league of ${s.bands[b.league]?.name ?? '?'}`) : '', ties: bandTies(s, b), estates: estateLine(s, b), faith: faithLine(s, b), faithId: b.faith ?? -1, revealed: b.faith !== undefined && s.faiths[b.faith]?.kind === 'revealed', house: houseLine(s, b), rulers: (b.reigns ?? []).slice(-4).map((r) => `${r.name}${r.heir ? ' (heir)' : ''} from year ${Math.floor(r.from / DAYS_PER_YEAR) + 1}`).join(', '), adults, children: size - adults, x: c?.x ?? 0, y: c?.y ?? 0, known: [...b.known], next: eraNext(s, b) };
    }).filter((b) => b.size > 0);
    return { day, bands, annals: s.annals, events: s.events.slice(-40).map((e) => ({ ...e })), bandEvents: s.bands.map((b) => (bands.some((x) => x.id === b.id) ? (s.bandEvents[b.id] ?? []).map((e) => ({ ...e })) : [])), marks: s.marks.map((m) => ({ ...m })), paths: withPaths ? pathList(s) : undefined, routes: routeList(s), territory: withTerritory ? { cols: Math.ceil(world.width / TERR), cell: TERR, owner: s.territory.slice() } : undefined };
  }
}

/** What the map calls a camp: the band at home there with its era, or the ruins of whoever left it. */
function campName(s: Society, c: Society['camps'][number]): { name?: string; era?: number } {
  const b = c.left < 0 ? s.bands[c.band] : undefined;
  if (b && b.camp === c.id) return { name: b.name, era: bandEra(s, b) };
  if (c.ruin && c.structures.some((t) => t.kind !== 'field')) return { name: `Ruins of ${c.ruin.of}`, era: -1 };
  return {};
}
