// Animals: struct-of-arrays agents with a utility-driven state machine. Pure TS, deterministic.
//
// Per island: chooseCast() picks which species live here (enough habitat, seeded, predators
// only if their prey is present). spawnFauna() places them in groups on good habitat.
//
// Each tick, every animal:
//   physiology  energy burns (more when running, in the cold; less asleep/hibernating),
//               thirst rises, age advances, pregnancy counts down → birth
//   death       starvation, thirst, old age (or eaten)
//   decide      every few ticks (staggered): flee a predator in sight > hibernate/sleep by
//               its active hours > drink > hunt (predators) / graze or seek food (plant
//               eaters) > mate in season > rest or wander (herds keep together)
//   act         move (steering around water and cliffs-free), graze the ecology fields,
//               drink at fresh water (a precomputed flow field leads there), chase, kill
//
// Neighbour queries use a uniform spatial hash rebuilt every tick (8×8-tile cells).

import { Biome, isWater } from './biomes';
import { DAYS_PER_YEAR, TICKS_PER_DAY, TICKS_PER_SECOND, seasonTemp } from './clock';
import { climateCold } from './climate';
import { graze, isFrozen, type Ecology } from './ecology';
import { hashSeed, mulberry32 } from './rng';
import { SPECIES, SPECIES_BY_KEY, type Species } from './species';
import { SEA_LEVEL, type WorldData } from './worldgen';

export const MAX_ANIMALS = 12000;
export const MAX_CARCASSES = 3000;
const DT = 1 / TICKS_PER_SECOND; // sim-seconds per tick
const DAY = 1 / TICKS_PER_DAY; // days per tick
const CELL = 8; // spatial hash cell (tiles)
const DECIDE_EVERY = 4; // ticks between routine decisions
/**
 * Days are short (12 sim-seconds) next to how far an animal walks (~10–15 tiles a day), so
 * physiology runs slower than the catalog's nominal rates: a hungry animal has about a week
 * to find food. Plant impact is unchanged (animals still eat exactly what they burn).
 */
const METABOLISM_SCALE = 0.35;
const THIRST_SCALE = 0.5;

export const State = { Wander: 0, Graze: 1, Seek: 2, Drink: 3, Rest: 4, Sleep: 5, Flee: 6, Hunt: 7, Eat: 8 } as const;
export const STATE_NAMES = ['wander', 'graze', 'seek food', 'drink', 'rest', 'sleep', 'flee', 'hunt', 'eat'];
export const Cause = { Starved: 0, Thirst: 1, Age: 2, Eaten: 3 } as const;
/** Animation hint for the renderer. */
export const Anim = { Stand: 0, Walk: 1, Run: 2, Eat: 3, Sleep: 4 } as const;

export interface Fauna {
  n: number; // slots in use (high-water mark)
  alive: Uint8Array;
  uid: Uint32Array;
  species: Uint8Array;
  sex: Uint8Array; // 0 female, 1 male
  x: Float32Array; y: Float32Array; // tiles (float)
  tx: Float32Array; ty: Float32Array; // movement target
  age: Float32Array; // days
  lifespan: Float32Array; // this animal's lifespan (days)
  energy: Float32Array; thirst: Float32Array; stamina: Float32Array;
  state: Uint8Array; stateT: Float32Array; // seconds in state
  target: Int32Array; // prey / threat slot
  herd: Int32Array;
  pregnant: Float32Array; // days to birth (0 = not)
  facing: Int8Array; // -1 left, 1 right
  /** where a fleeing animal is running from when that isn't another animal (people) */
  fearX: Float32Array; fearY: Float32Array;
  anim: Uint8Array;
  /** a person this predator is stalking (person index + 1, 0 none): people.ts keeps tx/ty on them and settles the attack */
  quarry: Int32Array;
  /** people this animal has killed (a man-eater from the first, hunted down by the band) */
  maneater: Uint8Array;
  free: number[];
  nextUid: number;
  rng: () => number;
  /** species indices living on this island */
  cast: number[];
  /** bit masks over species indices (≤ 32 species) */
  preyMask: Uint32Array; predatorMask: Uint32Array;
  // derived per species
  dailyCover: Float32Array; bite: Float32Array; foodPerCover: Float32Array; capPop: Int32Array;
  /** population at spawn: the reference for 'this species has become scarce' */
  refPop: Int32Array;
  // world-derived
  waterDist: Uint16Array; waterNext: Int32Array; // step toward the nearest fresh water
  // spatial hash
  gw: number; gh: number; cellStart: Int32Array; cellItems: Int32Array;
  // herds
  herdX: Float32Array; herdY: Float32Array; herdN: Uint16Array; nextHerd: number;
  // bookkeeping
  count: Int32Array; births: Int32Array; deaths: Int32Array; // deaths[species * 4 + cause]
  /** hunting stats per species: [hunts started, attacks, kills, gave up] */
  hunts: Int32Array;
  /** animals that arrived by recolonise() */
  migrants: number;
  /** balancing counters per species: energy eaten from carcasses, energy burned, meat rotted (kg) */
  ateMeat: Float64Array; burned: Float64Array; rotted: Float64Array;
  /** recolonise() on/off (balance runs switch it off to see the real dynamics) */
  migrantsOn: boolean;
  /** kills by people per species, recent (fades by a tenth each season) */
  hunted: Float32Array;
  /** species people hunted out: no migrants come to save them (docs/PROGRESSION.md §7, track 1) */
  gone: Uint8Array;
  // carcasses: meat (kg) left where an animal died; rots over a few days
  cx: Float32Array; cy: Float32Array; meat: Float32Array; cAge: Float32Array; cMass: Float32Array; cN: number; cFree: number[];
}

const inSeason = (phase: number, [a, b]: [number, number]) => (a <= b ? phase >= a && phase <= b : phase >= a || phase <= b);

/** Habitat suitability (0..1) of tile i for species s. */
export function habitat(sp: Species, world: WorldData, i: number): number {
  const b = world.biome[i] as Biome;
  if (isWater(b)) return 0;
  const h = sp.habitat[b] ?? 0;
  if (h === 0) return 0;
  const t = world.temperature[i];
  const [lo, hi] = sp.temp;
  const tf = t < lo ? Math.max(0, 1 - (lo - t) / 0.06) : t > hi ? Math.max(0, 1 - (t - hi) / 0.06) : 1;
  return h * tf;
}

/** Which species live on this island. Deterministic from the seed. */
export function chooseCast(world: WorldData): { cast: number[]; area: Float32Array } {
  const rng = mulberry32(hashSeed(world.seed) ^ 0xca57);
  const area = new Float32Array(SPECIES.length);
  for (let i = 0; i < world.biome.length; i += 3) {
    if (world.elevation[i] < SEA_LEVEL) continue;
    for (let s = 0; s < SPECIES.length; s++) area[s] += habitat(SPECIES[s], world, i) * 3;
  }
  const land = world.biome.length * world.stats.landFraction;
  const eligible = (s: number) => area[s] > land * 0.006;
  const isHunter = (sp: Species) => sp.prey.length > 0;
  const plantEaters = SPECIES.map((_, s) => s).filter((s) => !isHunter(SPECIES[s]) && eligible(s));
  let cast = plantEaters.filter(() => rng() < 0.8);
  // at least three plant eaters (or all there are), favouring the most habitat
  for (const s of [...plantEaters].sort((a, b) => area[b] - area[a])) {
    if (cast.length >= Math.min(3, plantEaters.length)) break;
    if (!cast.includes(s)) cast.push(s);
  }
  const present = new Set(cast.map((s) => SPECIES[s].key));
  const hunters = SPECIES.map((_, s) => s).filter((s) => isHunter(SPECIES[s]) && eligible(s) && SPECIES[s].prey.some((p) => present.has(p)));
  let chosen = hunters.filter(() => rng() < 0.75);
  if (!chosen.length && hunters.length) chosen = [hunters.sort((a, b) => area[b] - area[a])[0]];
  cast = [...cast, ...chosen].sort((a, b) => a - b);
  return { cast, area };
}

export function createFauna(world: WorldData): Fauna {
  // module state must not leak from a previous run (determinism)
  seasonNow = seasonTemp(0); worldNow = world; ecoNow = null; humans = null;
  const S = SPECIES.length;
  const { cast, area } = chooseCast(world);
  const gw = Math.ceil(world.width / CELL), gh = Math.ceil(world.height / CELL);
  const f: Fauna = {
    n: 0,
    alive: new Uint8Array(MAX_ANIMALS), uid: new Uint32Array(MAX_ANIMALS), species: new Uint8Array(MAX_ANIMALS), sex: new Uint8Array(MAX_ANIMALS),
    x: new Float32Array(MAX_ANIMALS), y: new Float32Array(MAX_ANIMALS), tx: new Float32Array(MAX_ANIMALS), ty: new Float32Array(MAX_ANIMALS),
    age: new Float32Array(MAX_ANIMALS), lifespan: new Float32Array(MAX_ANIMALS),
    energy: new Float32Array(MAX_ANIMALS), thirst: new Float32Array(MAX_ANIMALS), stamina: new Float32Array(MAX_ANIMALS),
    state: new Uint8Array(MAX_ANIMALS), stateT: new Float32Array(MAX_ANIMALS), target: new Int32Array(MAX_ANIMALS).fill(-1),
    herd: new Int32Array(MAX_ANIMALS).fill(-1), pregnant: new Float32Array(MAX_ANIMALS),
    facing: new Int8Array(MAX_ANIMALS).fill(1), anim: new Uint8Array(MAX_ANIMALS),
    fearX: new Float32Array(MAX_ANIMALS), fearY: new Float32Array(MAX_ANIMALS),
    quarry: new Int32Array(MAX_ANIMALS), maneater: new Uint8Array(MAX_ANIMALS),
    free: [], nextUid: 1, rng: mulberry32(hashSeed(world.seed) ^ 0xfa17a),
    cast, preyMask: new Uint32Array(S), predatorMask: new Uint32Array(S),
    dailyCover: new Float32Array(S), bite: new Float32Array(S), foodPerCover: new Float32Array(S), capPop: new Int32Array(S), refPop: new Int32Array(S),
    waterDist: new Uint16Array(0), waterNext: new Int32Array(0),
    gw, gh, cellStart: new Int32Array(gw * gh + 1), cellItems: new Int32Array(MAX_ANIMALS),
    herdX: new Float32Array(MAX_ANIMALS), herdY: new Float32Array(MAX_ANIMALS), herdN: new Uint16Array(MAX_ANIMALS), nextHerd: 0,
    count: new Int32Array(S), births: new Int32Array(S), deaths: new Int32Array(S * 4), hunts: new Int32Array(S * 4), migrants: 0, migrantsOn: true, hunted: new Float32Array(S), gone: new Uint8Array(S), ateMeat: new Float64Array(S), burned: new Float64Array(S), rotted: new Float64Array(3),
    cx: new Float32Array(MAX_CARCASSES), cy: new Float32Array(MAX_CARCASSES), meat: new Float32Array(MAX_CARCASSES),
    cAge: new Float32Array(MAX_CARCASSES), cMass: new Float32Array(MAX_CARCASSES), cN: 0, cFree: [],
  };
  const present = new Set(cast);
  for (let s = 0; s < S; s++) {
    const sp = SPECIES[s];
    // intake ∝ mass^0.75 (a bison eats ~1.5 tiles of full grass a day, a rabbit ~0.03);
    // grazing ~25% of the day covers the daily need
    f.dailyCover[s] = 0.012 * Math.pow(sp.mass, 0.75);
    f.bite[s] = f.dailyCover[s] / (0.25 * TICKS_PER_DAY);
    f.foodPerCover[s] = sp.metabolism / f.dailyCover[s];
    // slower physiology: smaller bites, same energy per mouthful → same share of the day grazing
    f.dailyCover[s] *= METABOLISM_SCALE;
    f.bite[s] *= METABOLISM_SCALE;
    f.capPop[s] = Math.max(40, Math.round((area[s] * sp.density) / 1000 * 2));
    for (const key of sp.prey) {
      const p = SPECIES_BY_KEY.get(key);
      if (p === undefined || !present.has(p) || !present.has(s)) continue;
      f.preyMask[s] |= 1 << p;
      f.predatorMask[p] |= 1 << s;
    }
  }
  buildWaterField(f, world);
  spawnFauna(f, world, area);
  f.refPop.set(f.count);
  return f;
}

/** BFS from fresh water (rivers, lakes) over land: distance and next step toward water. */
function buildWaterField(f: Fauna, world: WorldData) {
  const { width, height } = world;
  const N = width * height;
  const dist = new Uint16Array(N).fill(65535);
  const next = new Int32Array(N).fill(-1);
  const queue = new Int32Array(N);
  let qh = 0, qt = 0;
  for (let i = 0; i < N; i++) {
    if (world.river[i] > 0 || world.biome[i] === Biome.Lake) { dist[i] = 0; next[i] = i; queue[qt++] = i; }
  }
  const DX = [1, -1, 0, 0], DY = [0, 0, 1, -1];
  while (qh < qt) {
    const c = queue[qh++];
    const cx = c % width, cy = (c / width) | 0;
    for (let k = 0; k < 4; k++) {
      const x = cx + DX[k], y = cy + DY[k];
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const n = y * width + x;
      if (dist[n] !== 65535 || world.elevation[n] < SEA_LEVEL || world.terrain[n] === 3) continue;
      dist[n] = dist[c] + 1;
      next[n] = c;
      queue[qt++] = n;
    }
  }
  f.waterDist = dist;
  f.waterNext = next;
}

function spawnFauna(f: Fauna, world: WorldData, area: Float32Array) {
  const rng = f.rng;
  for (const s of f.cast) {
    const sp = SPECIES[s];
    const good: number[] = [];
    for (let i = 0; i < world.biome.length; i += 2) {
      const h = habitat(sp, world, i);
      if (h >= 0.5 && (!sp.waterside || f.waterDist[i] <= 2)) good.push(i);
    }
    if (!good.length) continue;
    let want = Math.min(900, Math.max(6, Math.round((area[s] * sp.density) / 1000)));
    // hunters start in proportion to the game there is (prey are placed first): no island
    // begins with more wolves than its herds can carry
    if (f.preyMask[s]) {
      let preyKg = 0;
      for (let p = 0; p < SPECIES.length; p++) if (f.preyMask[s] & (1 << p)) preyKg += f.count[p] * SPECIES[p].mass;
      const carry = Math.round((preyKg * 0.12) / sp.mass);
      want = Math.max(4, Math.min(want, carry));
      f.capPop[s] = Math.max(8, Math.min(f.capPop[s], carry * 2));
    }
    let placed = 0;
    while (placed < want) {
      const c = good[Math.floor(rng() * good.length)];
      const gx = c % world.width, gy = (c / world.width) | 0;
      const size = sp.group > 1 ? Math.max(2, Math.round(sp.group * (0.5 + rng()))) : 1;
      const herd = size > 1 ? f.nextHerd++ : -1;
      for (let k = 0; k < size && placed < want; k++) {
        const x = gx + 0.5 + (rng() - 0.5) * 4, y = gy + 0.5 + (rng() - 0.5) * 4;
        if (!walkable(sp, world, x, y)) continue;
        const a = addAnimal(f, s, x, y, rng() < 0.5 ? 1 : 0, sp.maturity * 0.6 + rng() * sp.lifespan * 0.6);
        if (a < 0) return;
        f.herd[a] = herd;
        f.energy[a] = (sp.prey.length ? 0.8 : 0.65) + rng() * 0.2;
        f.thirst[a] = rng() * 0.3;
        placed++;
      }
    }
  }
}

/**
 * Once a season, a species down to its last couple of animals gets a few migrants (swimming
 * across, over winter ice, washed up). Small populations die out by chance even when the
 * system is balanced; without this, an island would lose its predators for good.
 */
export function recolonise(f: Fauna, world: WorldData) {
  const rng = f.rng;
  for (const s of f.cast) {
    f.hunted[s] *= 0.9;
    if (f.count[s] >= 3 || f.gone[s]) continue;
    // down to the last few while people were still killing them: hunted out, and no one comes to replace them
    if (f.hunted[s] >= 4) { f.gone[s] = 1; continue; }
    const sp = SPECIES[s];
    for (let tries = 0; tries < 400; tries++) {
      const i = Math.floor(rng() * world.biome.length);
      if (habitat(sp, world, i) < 0.6 || (sp.waterside && f.waterDist[i] > 2)) continue;
      const x = (i % world.width) + 0.5, y = ((i / world.width) | 0) + 0.5;
      const herd = f.nextHerd++;
      for (let k = 0; k < 4; k++) {
        const a = addAnimal(f, s, x + (rng() - 0.5) * 2, y + (rng() - 0.5) * 2, k % 2, sp.maturity + rng() * sp.lifespan * 0.3);
        if (a >= 0) { f.herd[a] = sp.group > 1 ? herd : -1; f.energy[a] = 0.9; f.migrants++; }
      }
      break;
    }
  }
}

export function addAnimal(f: Fauna, s: number, x: number, y: number, sex: number, age: number): number {
  const i = f.free.length ? f.free.pop()! : f.n < MAX_ANIMALS ? f.n++ : -1;
  if (i < 0) return -1;
  const sp = SPECIES[s];
  f.alive[i] = 1;
  f.uid[i] = f.nextUid++;
  f.species[i] = s;
  f.sex[i] = sex;
  f.x[i] = x; f.y[i] = y; f.tx[i] = x; f.ty[i] = y;
  f.age[i] = age;
  f.lifespan[i] = sp.lifespan * (0.75 + f.rng() * 0.5);
  f.energy[i] = 0.8; f.thirst[i] = 0; f.stamina[i] = 1;
  f.state[i] = State.Rest; f.stateT[i] = f.rng() * 2;
  f.target[i] = -1; f.herd[i] = -1; f.pregnant[i] = 0; f.quarry[i] = 0; f.maneater[i] = 0;
  f.facing[i] = f.rng() < 0.5 ? -1 : 1; f.anim[i] = Anim.Stand;
  f.count[s]++;
  return i;
}

export function kill(f: Fauna, i: number, cause: number): number {
  if (!f.alive[i]) return -1;
  f.alive[i] = 0;
  const sp = SPECIES[f.species[i]];
  const mass = sp.mass * (f.age[i] < sp.maturity ? 0.3 : 1) * (cause === Cause.Starved ? 0.5 : 1);
  const c = addCarcass(f, f.x[i], f.y[i], mass * 0.6);
  f.count[f.species[i]]--;
  f.deaths[f.species[i] * 4 + cause]++;
  f.free.push(i);
  return c;
}

function addCarcass(f: Fauna, x: number, y: number, meat: number): number {
  const c = f.cFree.length ? f.cFree.pop()! : f.cN < MAX_CARCASSES ? f.cN++ : -1;
  if (c < 0) return -1;
  f.rotted[1] += meat;
  f.cx[c] = x; f.cy[c] = y; f.meat[c] = meat; f.cMass[c] = meat; f.cAge[c] = 0;
  return c;
}

/** Rot: carcasses lose 10% a day and are gone after 10 days. */
function stepCarcasses(f: Fauna) {
  for (let c = 0; c < f.cN; c++) {
    if (f.meat[c] <= 0) continue;
    f.cAge[c] += DAY;
    f.rotted[0] += f.meat[c] * 0.1 * DAY;
    f.meat[c] -= f.meat[c] * 0.1 * DAY;
    if (f.cAge[c] > 10 || f.meat[c] < 0.3) { f.rotted[0] += f.meat[c]; f.meat[c] = 0; f.cFree.push(c); }
  }
}

/** Nearest carcass with meat within r tiles, or -1. */
export function nearestCarcass(f: Fauna, x: number, y: number, r: number): number {
  let best = -1, bd = r * r;
  for (let c = 0; c < f.cN; c++) {
    if (f.meat[c] <= 0) continue;
    const d2 = (f.cx[c] - x) ** 2 + (f.cy[c] - y) ** 2;
    if (d2 < bd) { bd = d2; best = c; }
  }
  return best;
}

/** Eat from carcass c this tick; returns true while there's meat and room. */
function eatCarcass(f: Fauna, i: number, c: number): boolean {
  if (c < 0 || f.meat[c] <= 0) return false;
  const sp = SPECIES[f.species[i]];
  const meal = sp.mass * 0.15; // kg that fills it from empty (hunters gorge)
  const bite = Math.min(f.meat[c], meal / 30); // ~3 s to eat a full meal
  f.meat[c] -= bite;
  f.rotted[2] += bite;
  f.energy[i] = Math.min(1, f.energy[i] + bite / meal);
  f.ateMeat[f.species[i]] += bite / meal;
  // parents provision their young (same family) wherever they wait nearby
  if (sp.prey.length && f.herd[i] >= 0 && f.age[i] > sp.maturity) {
    near(f, f.x[i], f.y[i], 20, (k) => {
      if (k !== i && f.herd[k] === f.herd[i] && f.age[k] < sp.maturity && f.energy[k] < 0.9) {
        f.energy[k] = Math.min(1, f.energy[k] + (bite / meal) * 0.6);
      }
    });
  }
  return f.energy[i] < 0.99 && f.meat[c] > 0;
}

const tileOf = (world: WorldData, x: number, y: number) => {
  const tx = Math.floor(x), ty = Math.floor(y);
  if (tx < 0 || ty < 0 || tx >= world.width || ty >= world.height) return -1;
  return ty * world.width + tx;
};

/** Season temperature offset of the current tick (frozen lakes can be crossed). */
let seasonNow = 0;
let worldNow: WorldData | null = null;
let ecoNow: Ecology | null = null;

/**
 * Condition 0.5..1: how well an animal can run and fight. The young, the old, the starving
 * and the parched are weak — and predators pick them out, as in real food chains.
 */
export function condition(f: Fauna, i: number): number {
  const sp = SPECIES[f.species[i]];
  let c = 1;
  if (f.age[i] < sp.maturity * 0.5) c -= 0.25;
  if (f.age[i] > f.lifespan[i] * 0.8) c -= 0.25;
  if (f.energy[i] < 0.35) c -= (0.35 - f.energy[i]) * 1.2;
  if (f.thirst[i] > 0.7) c -= 0.15;
  return Math.max(0.5, c);
}

export function walkable(sp: Species, world: WorldData, x: number, y: number): boolean {
  const i = tileOf(world, x, y);
  if (i < 0) return false;
  const b = world.biome[i];
  if (b === Biome.Lake) return !!sp.swims || isFrozen(world, i, seasonNow);
  if (isWater(b)) return false;
  const t = world.terrain[i];
  if (t === 3 && !sp.climbs) return false; // cliffs: climbers only
  if (t === 2 && sp.mass >= 200 && !sp.climbs) return false; // too heavy for steep ground
  if (world.river[i] === 3 && !sp.swims && sp.mass < 80) return false; // big rivers: swim or wade deep
  return true;
}

function plantFood(_f: Fauna, eco: Ecology, sp: Species, i: number): number {
  if (i < 0) return 0;
  const e = sp.eats;
  const v = (e.grass ?? 0) * eco.grass[i] + (e.shrub ?? 0) * eco.shrub[i] + (e.berries ?? 0) * eco.berries[i] * 2;
  return v * (1 - eco.snow[i] * snowCost(sp));
}

/** How much snow cover cuts grazing: cold-hardy grazers paw down through it. */
const snowCost = (sp: Species) => 0.7 * (1 - sp.hardy * 0.6);

// ── spatial hash ─────────────────────────────────────────────────────────────

function rebuildHash(f: Fauna) {
  const { gw, gh, cellStart, cellItems } = f;
  cellStart.fill(0);
  const cellOf = (i: number) => Math.min(gh - 1, Math.max(0, (f.y[i] / CELL) | 0)) * gw + Math.min(gw - 1, Math.max(0, (f.x[i] / CELL) | 0));
  for (let i = 0; i < f.n; i++) if (f.alive[i]) cellStart[cellOf(i) + 1]++;
  for (let c = 0; c < gw * gh; c++) cellStart[c + 1] += cellStart[c];
  const fill = cellStart.slice(0, gw * gh);
  for (let i = 0; i < f.n; i++) if (f.alive[i]) cellItems[fill[cellOf(i)]++] = i;
}

/** Calls fn(j, d²) for animals within r tiles of (x, y). Return true from fn to stop. */
export function near(f: Fauna, x: number, y: number, r: number, fn: (j: number, d2: number) => boolean | void) {
  const c0x = Math.max(0, ((x - r) / CELL) | 0), c1x = Math.min(f.gw - 1, ((x + r) / CELL) | 0);
  const c0y = Math.max(0, ((y - r) / CELL) | 0), c1y = Math.min(f.gh - 1, ((y + r) / CELL) | 0);
  const r2 = r * r;
  for (let cy = c0y; cy <= c1y; cy++) {
    for (let cx = c0x; cx <= c1x; cx++) {
      const c = cy * f.gw + cx;
      for (let k = f.cellStart[c]; k < f.cellStart[c + 1]; k++) {
        const j = f.cellItems[k];
        if (!f.alive[j]) continue;
        const dx = f.x[j] - x, dy = f.y[j] - y, d2 = dx * dx + dy * dy;
        if (d2 <= r2 && fn(j, d2)) return;
      }
    }
  }
}

// ── the tick ─────────────────────────────────────────────────────────────────

/**
 * People, as the animals see them (set by the people sim before each fauna step).
 * `stalking` marks someone creeping up on prey: only noticed close up.
 */
export interface HumanPresence { n: number; x: Float32Array; y: Float32Array; stalking: Uint8Array }
let humans: HumanPresence | null = null;
export function setHumans(h: HumanPresence | null) { humans = h; hGridDirty = true; }

// People binned into coarse cells, so an animal looks only at those near it (not at all of them)
const HCELL = 8;
let hGridDirty = true, hGW = 0, hGH = 0;
let hStart = new Int32Array(0), hItems = new Int32Array(0);
function humanGrid() {
  if (!hGridDirty || !humans || !worldNow) return;
  hGridDirty = false;
  hGW = Math.ceil(worldNow.width / HCELL); hGH = Math.ceil(worldNow.height / HCELL);
  if (hStart.length !== hGW * hGH + 1) hStart = new Int32Array(hGW * hGH + 1);
  else hStart.fill(0);
  if (hItems.length < humans.x.length) hItems = new Int32Array(humans.x.length);
  const cellOf = (h: number) => Math.min(hGH - 1, Math.max(0, Math.floor(humans!.y[h] / HCELL))) * hGW + Math.min(hGW - 1, Math.max(0, Math.floor(humans!.x[h] / HCELL)));
  for (let h = 0; h < humans.n; h++) hStart[cellOf(h) + 1]++;
  for (let c = 0; c < hGW * hGH; c++) hStart[c + 1] += hStart[c];
  const fill = hStart.slice(0, hGW * hGH);
  for (let h = 0; h < humans.n; h++) hItems[fill[cellOf(h)]++] = h;
}
/** each person within r of (x, y), roughly (callers check the exact distance) */
function humansNear(x: number, y: number, r: number, fn: (h: number) => void) {
  humanGrid();
  if (!humans || !humans.n || !hGW) return;
  const cx0 = Math.max(0, Math.floor((x - r) / HCELL)), cx1 = Math.min(hGW - 1, Math.floor((x + r) / HCELL));
  const cy0 = Math.max(0, Math.floor((y - r) / HCELL)), cy1 = Math.min(hGH - 1, Math.floor((y + r) / HCELL));
  for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
    const c = cy * hGW + cx;
    for (let k = hStart[c]; k < hStart[c + 1]; k++) fn(hItems[k]);
  }
}

/** Species that run from people: plant eaters and the small hunters. Big predators don't. */
const fearsPeople = (sp: Species) => sp.prey.length === 0 || sp.mass < 25;

export function stepFauna(f: Fauna, world: WorldData, eco: Ecology, tick: number) {
  const phase = (tick / TICKS_PER_DAY / DAYS_PER_YEAR) % 1;
  const season = seasonTemp(phase) + climateCold(world.seed, tick / TICKS_PER_DAY);
  seasonNow = season;
  worldNow = world;
  ecoNow = eco;
  const dp = (tick % TICKS_PER_DAY) / TICKS_PER_DAY;
  const night = dp < 0.22 || dp > 0.8;
  rebuildHash(f);
  if (tick % 10 === 0) updateHerds(f);
  stepCarcasses(f);
  if (f.migrantsOn && tick % (TICKS_PER_DAY * DAYS_PER_YEAR / 4) === TICKS_PER_DAY * 2) recolonise(f, world);
  const n = f.n;
  for (let i = 0; i < n; i++) {
    if (!f.alive[i]) continue;
    const s = f.species[i], sp = SPECIES[s];
    const ti = tileOf(world, f.x[i], f.y[i]);

    // physiology
    const st = f.state[i];
    const hibernating = st === State.Sleep && sp.hibernates && season < -0.08;
    let burn = sp.metabolism * METABOLISM_SCALE * DAY;
    if (hibernating) burn *= 0.15;
    else if (st === State.Sleep || st === State.Rest) burn *= 0.75;
    if (f.anim[i] === Anim.Run) burn *= 2;
    const t = ti >= 0 ? world.temperature[ti] + season : 0.5;
    if (t < 0.22 && !hibernating) burn *= 1 + (0.22 - t) * 2.5 * (1 - sp.hardy);
    if (f.age[i] < sp.maturity) burn *= 0.8; // young need less
    f.energy[i] -= burn;
    f.burned[s] += burn;
    if (!hibernating) {
      // grazers and browsers get much of their water from fresh plants
      const forage = (sp.eats.grass ?? 0) + (sp.eats.shrub ?? 0) > 0 && ti >= 0 ? eco.soil[ti] * 0.75 : 0;
      const meatWater = sp.diet === 'carnivore' ? 0.5 : 1; // meat is ~70% water
      const snowWater = ti >= 0 && eco.snow[ti] > 0.3 ? 0.3 : 1; // in snow country they eat snow
      f.thirst[i] += sp.thirst * THIRST_SCALE * DAY * (1 - forage) * meatWater * snowWater;
    }
    f.age[i] += DAY;
    if (f.anim[i] === Anim.Run) f.stamina[i] = Math.max(0, f.stamina[i] - DT / sp.stamina);
    else f.stamina[i] = Math.min(1, f.stamina[i] + DT / (sp.stamina * 3));
    if (f.pregnant[i] > 0) {
      f.pregnant[i] -= DAY;
      if (f.pregnant[i] <= 0) { f.pregnant[i] = 0; giveBirth(f, world, i); }
    }
    if (f.energy[i] <= 0) { kill(f, i, Cause.Starved); continue; }
    if (f.thirst[i] >= 1) { kill(f, i, Cause.Thirst); continue; }
    if (f.age[i] > f.lifespan[i]) { kill(f, i, Cause.Age); continue; }

    if (sp.fishes && ti >= 0 && f.waterDist[ti] <= 1 && f.state[i] !== State.Sleep) {
      f.energy[i] = Math.min(1, f.energy[i] + sp.fishes * METABOLISM_SCALE * DAY * 2);
    }
    f.stateT[i] += DT;
    // fire: everything runs from it (checked now and then, while anything burns)
    if (eco.burning.length && ti >= 0 && (tick + i) % 6 === 0 && f.state[i] !== State.Flee) {
      const fx = fireNear(eco, world, ti);
      if (fx >= 0) scare(f, i, (fx % world.width) + 0.5, Math.floor(fx / world.width) + 0.5);
    }
    if ((tick + i) % DECIDE_EVERY === 0) decide(f, world, eco, i, sp, ti, season, phase, night);
    act(f, world, eco, i, sp, ti);
  }
}

/** A burning tile within 2 of tile ti (or -1). */
export function fireNear(eco: Ecology, world: WorldData, ti: number, r = 2): number {
  const w = world.width, x = ti % w, y = (ti - x) / w;
  for (let dy = -r; dy <= r; dy++) {
    const yy = y + dy;
    if (yy < 0 || yy >= world.height) continue;
    for (let dx = -r; dx <= r; dx++) {
      const xx = x + dx;
      if (xx < 0 || xx >= w) continue;
      const j = yy * w + xx;
      if (eco.fire[j] > 0.1) return j;
    }
  }
  return -1;
}

function updateHerds(f: Fauna) {
  const H = f.nextHerd;
  f.herdX.fill(0, 0, H); f.herdY.fill(0, 0, H); f.herdN.fill(0, 0, H);
  for (let i = 0; i < f.n; i++) {
    const h = f.herd[i];
    if (!f.alive[i] || h < 0) continue;
    f.herdX[h] += f.x[i]; f.herdY[h] += f.y[i]; f.herdN[h]++;
  }
  for (let h = 0; h < H; h++) if (f.herdN[h]) { f.herdX[h] /= f.herdN[h]; f.herdY[h] /= f.herdN[h]; }
}

function setState(f: Fauna, i: number, s: number) {
  if (f.state[i] !== s) { f.state[i] = s; f.stateT[i] = 0; if (s !== State.Hunt) f.quarry[i] = 0; }
}

/** A hungry predator goes after a person (people.ts chose them, and moves tx/ty with them). */
export function stalkPerson(f: Fauna, i: number, person: number, x: number, y: number) {
  setState(f, i, State.Hunt);
  f.stateT[i] = 0; f.target[i] = -1; f.quarry[i] = person + 1; f.tx[i] = x; f.ty[i] = y;
}

/** Driven off (by a crowd, a fire, a spear): it runs from (x, y). */
export function scare(f: Fauna, i: number, x: number, y: number) {
  f.quarry[i] = 0; f.target[i] = -1; f.fearX[i] = x; f.fearY[i] = y;
  setState(f, i, State.Flee); f.stateT[i] = 0;
}

function decide(f: Fauna, world: WorldData, eco: Ecology, i: number, sp: Species, ti: number, season: number, phase: number, night: boolean) {
  const s = f.species[i];
  const st = f.state[i];
  const rng = f.rng;
  if (st === State.Hunt || st === State.Eat) return; // committed; act() ends these
  if (st === State.Flee && f.stateT[i] < 2.5) return;

  // 1. danger: the nearest predator that eats us, within sight (less at our sleepy time)
  if (f.predatorMask[s]) {
    const sleepy = (sp.activity === 'day' && night) || (sp.activity === 'night' && !night);
    // heads down grazing, or drowsy: less alert
    const r = sp.sight * (sleepy ? 0.55 : 1) * (st === State.Graze ? 0.75 : 1);
    let best = -1, bestD = Infinity;
    near(f, f.x[i], f.y[i], r, (j, d2) => {
      if (!(f.predatorMask[s] & (1 << f.species[j]))) return;
      const pj = SPECIES[f.species[j]];
      if (f.state[j] === State.Sleep) return; // a sleeping predator isn't a threat
      if (pj.waterside && d2 > 9) return; // crocodiles only matter up close
      // a stalking hunter creeping in is only noticed close up
      if (f.state[j] === State.Hunt && f.anim[j] !== Anim.Run && d2 > (r * 0.35) ** 2) return;
      // a predator that isn't hunting is watched, not fled, until it comes close
      // (grazers spend their lives within sight of resting lions)
      if (f.state[j] !== State.Hunt && d2 > (r * 0.3) ** 2) return;
      if (d2 < bestD) { bestD = d2; best = j; }
    });
    if (best >= 0) {
      f.target[i] = best;
      setState(f, i, State.Flee);
      f.stateT[i] = 0;
      return;
    }
  }
  // 1b. people: most animals run from them; big predators back off from a group of three or more
  if (humans && !fearsPeople(sp) && st !== State.Eat) {
    let close = 0, sx = 0, sy = 0;
    const hs = humans;
    humansNear(f.x[i], f.y[i], 5, (h) => {
      const d2 = (hs.x[h] - f.x[i]) ** 2 + (hs.y[h] - f.y[i]) ** 2;
      if (d2 < 25) { close++; sx += hs.x[h]; sy += hs.y[h]; }
    });
    if (close >= 3) {
      f.target[i] = -1; f.fearX[i] = sx / close; f.fearY[i] = sy / close;
      setState(f, i, State.Flee); f.stateT[i] = 0;
      return;
    }
  }
  if (humans && fearsPeople(sp)) {
    const sleepy = (sp.activity === 'day' && night) || (sp.activity === 'night' && !night);
    const r = sp.sight * 0.7 * (sleepy ? 0.55 : 1) * (st === State.Graze ? 0.75 : 1);
    let bd = r * r, k = -1;
    const hs = humans;
    humansNear(f.x[i], f.y[i], r, (h) => {
      const d2 = (hs.x[h] - f.x[i]) ** 2 + (hs.y[h] - f.y[i]) ** 2;
      const lim = hs.stalking[h] ? (r * 0.3) ** 2 : bd;
      if (d2 < lim && d2 < bd) { bd = d2; k = h; }
    });
    if (k >= 0) {
      f.target[i] = -1;
      f.fearX[i] = humans.x[k]; f.fearY[i] = humans.y[k];
      setState(f, i, State.Flee);
      f.stateT[i] = 0;
      return;
    }
  }

  // 2. hibernation and sleep
  if (sp.hibernates && season < -0.08 && f.energy[i] > 0.2) { setState(f, i, State.Sleep); return; }
  const sleepTime = (sp.activity === 'day' && night) || (sp.activity === 'night' && !night);
  if (sleepTime && f.energy[i] > 0.45 && f.thirst[i] < 0.7) { setState(f, i, State.Sleep); return; } // hungry animals skip sleep
  if (st === State.Sleep && !sleepTime) setState(f, i, State.Rest);

  // 3. thirst
  const wd = ti >= 0 ? f.waterDist[ti] : 65535;
  // the farther the water, the sooner they set off (a day's walk is only ~12 tiles)
  // (grazers; hunters get water from meat and stay on their range)
  const early = sp.prey.length ? 0 : Math.min(0.35, wd * 0.009);
  // a starving animal eats first, unless it's desperately thirsty
  const starving = f.energy[i] < 0.2 && f.thirst[i] < 0.8;
  if (sp.thirst > 0 && !starving && f.thirst[i] > 0.55 - early && (early > 0 || wd < 40 || f.thirst[i] > 0.85)) { setState(f, i, State.Drink); return; }
  if (st === State.Drink && f.thirst[i] > 0.05 && !starving) return;

  // 4. food: hunt
  const hunter = f.preyMask[s] !== 0;
  const carrion = hunter || sp.scavenges;
  // a known carcass is worth going back to before getting really hungry
  if (carrion && f.energy[i] < (hunter ? 0.85 : 0.7)) {
    // hungry hunters follow the smell of carrion (and circling birds) from far off
    const c = nearestCarcass(f, f.x[i], f.y[i], hunter ? (f.energy[i] < 0.5 ? 60 : 25) : 12);
    if (c >= 0) {
      f.target[i] = c;
      f.tx[i] = f.cx[c]; f.ty[i] = f.cy[c];
      setState(f, i, State.Eat);
      return;
    }
  }
  // hunt whatever chance passes while not full; trek after prey only when really hungry
  if (hunter && f.energy[i] < 0.85) {
    const prey = findPrey(f, i, sp);
    if (prey >= 0) { f.target[i] = prey; setState(f, i, State.Hunt); f.hunts[s * 4]++; return; }
  }
  if (hunter && f.energy[i] < 0.6) {
    // nothing in sight: follow tracks/scent toward the nearest prey within range, or roam far
    if (!sp.waterside && !(st === State.Wander && f.stateT[i] < 10)) {
      let bx = -1, by = -1, bd = Infinity;
      const maxMass = sp.mass * 3.2;
      near(f, f.x[i], f.y[i], 40, (j, d2) => {
        const pj = SPECIES[f.species[j]];
        if (d2 < bd && (f.preyMask[s] & (1 << f.species[j])) && pj.mass * (f.age[j] < pj.maturity ? 0.3 : 1) <= maxMass) { bd = d2; bx = f.x[j]; by = f.y[j]; }
      });
      if (bx < 0) {
        const a = rng() * Math.PI * 2;
        bx = f.x[i] + Math.cos(a) * 25; by = f.y[i] + Math.sin(a) * 25;
      }
      if (walkable(sp, world, bx, by)) { f.tx[i] = bx; f.ty[i] = by; setState(f, i, State.Wander); return; }
    }
  }
  // 4b. food: plants
  const eatsPlants = (sp.eats.grass ?? 0) + (sp.eats.shrub ?? 0) + (sp.eats.berries ?? 0) > 0;
  if (eatsPlants && f.energy[i] < (sp.diet === 'carnivore' ? (sp.eats.grass ? 0.7 : 0.45) : 0.85)) {
    if (st === State.Graze && plantFood(f, eco, sp, ti) > 0.08) return;
    if (plantFood(f, eco, sp, ti) > 0.15) { setState(f, i, State.Graze); return; }
    if (st === State.Seek && f.stateT[i] < 6) return;
    if (pickSpot(f, world, eco, i, sp, true)) { setState(f, i, State.Seek); return; }
  }

  // 5. mating: in season, adults look for a partner; solitary species travel to find one
  const ready = (j: number) => f.age[j] > sp.maturity && f.energy[j] > 0.4 && (f.sex[j] === 1 || f.pregnant[j] === 0);
  // predators hold territories: no breeding while the range is already full of their kind
  let crowded = false;
  if (f.preyMask[s] !== 0 && ready(i)) {
    // solitary hunters share their range with one mate; packs and prides exclude other packs
    const range = Math.min(30, 10 + Math.sqrt(sp.mass) * 3); // lions' ranges were 50 tiles: nobody bred
    let rivals = 0;
    near(f, f.x[i], f.y[i], range, (j) => {
      if (j === i || f.species[j] !== s || f.age[j] <= sp.maturity) return;
      if (sp.group > 1 ? f.herd[j] !== f.herd[i] : true) rivals++;
      return rivals > 1;
    });
    crowded = rivals > 1;
    // in a pack or pride only the leading pair breeds: a full pack stops growing
    if (!crowded && sp.group > 1 && f.herd[i] >= 0 && f.herdN[f.herd[i]] > sp.group * 1.3) crowded = true;
  }
  if (f.preyMask[s] === 0) {
    // grown young of solitary grazers leave the family (otherwise warrens snowball in one spot)
    if (sp.group === 1 && f.herd[i] >= 0 && f.age[i] > sp.maturity && f.age[i] < sp.maturity * 2) {
      f.herd[i] = -1;
      if (pickSpot(f, world, eco, i, sp, true)) { setState(f, i, State.Seek); return; }
    }
    // crowding: too many of their own kind close by (competition, stress, disease) and they don't breed
    if (ready(i) && inSeason(phase, sp.breed)) {
      const limit = sp.group * 2 + sp.density * 1.2; // a herd doesn't crowd itself
      let n = 0;
      near(f, f.x[i], f.y[i], 8, (j) => { if (j !== i && f.species[j] === s) n++; return n > limit; });
      crowded = n > limit;
    }
  }
  // dispersal: a young adult hunter born into a full range leaves to find its own
  // (a young wolf leaves the pack and may found a new one elsewhere)
  if (crowded && f.age[i] < sp.maturity * 2 && !(st === State.Wander && f.stateT[i] < 25)) {
    for (let k = 0; k < 6; k++) {
      const a = rng() * Math.PI * 2, r = 30 + rng() * 30;
      const x = f.x[i] + Math.cos(a) * r, y = f.y[i] + Math.sin(a) * r;
      if (!walkable(sp, world, x, y) || habitat(sp, world, tileOf(world, x, y)) < 0.3) continue;
      if (sp.group > 1 ? f.nextHerd < MAX_ANIMALS : f.herd[i] >= 0) f.herd[i] = sp.group > 1 ? f.nextHerd++ : -1;
      f.tx[i] = x; f.ty[i] = y;
      setState(f, i, State.Wander);
      return;
    }
  }
  if (!crowded && ready(i) && inSeason(phase, sp.breed) && f.count[s] < f.capPop[s]) {
    let mate = -1, md = Infinity;
    const fits = (j: number, d2: number) => { if (f.species[j] === s && f.sex[j] !== f.sex[i] && ready(j) && d2 < md) { md = d2; mate = j; } };
    const lone = sp.group > 1 && (f.herd[i] < 0 || f.herdN[f.herd[i]] < 2);
    if (sp.group > 1 && !lone) near(f, f.x[i], f.y[i], 8, fits);
    else {
      // solitary (or a lone disperser of a pack species) and thinly spread: find the nearest
      // ready partner anywhere (there are few)
      for (let j = 0; j < f.n; j++) if (f.alive[j] && j !== i) fits(j, (f.x[j] - f.x[i]) ** 2 + (f.y[j] - f.y[i]) ** 2);
    }
    if (mate >= 0 && md < 9) {
      const female = f.sex[i] === 0 ? i : mate;
      // a lone wolf that finds a mate founds a pack with it
      if (sp.group > 1 && f.herd[i] !== f.herd[mate]) {
        if (lone) f.herd[i] = f.herd[mate] >= 0 ? f.herd[mate] : f.herd[i];
        else if (f.herd[mate] < 0 || f.herdN[f.herd[mate]] < 2) f.herd[mate] = f.herd[i];
        if (f.herd[i] < 0 && f.nextHerd < MAX_ANIMALS) f.herd[i] = f.herd[mate] = f.nextHerd++;
      }
      if (f.pregnant[female] === 0 && rng() < 0.3) f.pregnant[female] = sp.gestation * (0.9 + rng() * 0.2);
    } else if (mate >= 0 && !(st === State.Wander && f.stateT[i] < 6)) {
      f.tx[i] = (f.x[i] + f.x[mate]) / 2; f.ty[i] = (f.y[i] + f.y[mate]) / 2; // meet halfway
      setState(f, i, State.Wander);
      return;
    }
  }

  // 6. idle: rest a while, or wander (with the herd, toward good habitat)
  if (st === State.Rest && f.stateT[i] < 2 + rng() * 6) return;
  if (st === State.Wander && f.stateT[i] < 8) return;
  if (rng() < 0.35) { setState(f, i, State.Rest); return; }
  if (pickSpot(f, world, eco, i, sp, false)) setState(f, i, State.Wander);
  else setState(f, i, State.Rest);
}

/** Choose a nearby tile to walk to: food (if hungry) × habitat, pulled toward the herd. */
function pickSpot(f: Fauna, world: WorldData, eco: Ecology, i: number, sp: Species, forFood: boolean): boolean {
  const rng = f.rng;
  let bx = 0, by = 0, best = -1;
  const h = f.herd[i];
  const hx = h >= 0 && f.herdN[h] > 1 ? f.herdX[h] : f.x[i], hy = h >= 0 && f.herdN[h] > 1 ? f.herdY[h] : f.y[i];
  const far = Math.hypot(hx - f.x[i], hy - f.y[i]) > (forFood ? 9 : 5);
  for (let k = 0; k < 8; k++) {
    const r = forFood ? 3 + rng() * (k < 4 ? 6 : 20) : 2 + rng() * 7;
    const a = rng() * Math.PI * 2;
    const x = (far ? hx : f.x[i]) + Math.cos(a) * r, y = (far ? hy : f.y[i]) + Math.sin(a) * r;
    if (!walkable(sp, world, x, y)) continue;
    const ti = tileOf(world, x, y);
    if (sp.waterside && f.waterDist[ti] > 2) continue;
    let score = habitat(sp, world, ti) + rng() * 0.2;
    if (forFood) score = plantFood(f, eco, sp, ti) * (0.4 + habitat(sp, world, ti));
    // grazers that must drink keep within a day or two of water
    if (sp.thirst > 0.1 && !sp.prey.length) score *= 1 / (1 + Math.max(0, f.waterDist[ti] - 8) * 0.04);
    if (score > best) { best = score; bx = x; by = y; }
  }
  if (best <= 0) return false;
  f.tx[i] = bx; f.ty[i] = by;
  return true;
}

function findPrey(f: Fauna, i: number, sp: Species): number {
  const s = f.species[i];
  const mask = f.preyMask[s];
  // pack size nearby lets wolves and lions tackle bigger prey
  let pack = 1;
  if (f.herd[i] >= 0) near(f, f.x[i], f.y[i], 4, (j) => { if (j !== i && f.herd[j] === f.herd[i]) pack++; });
  const maxMass = sp.mass * (1.6 + pack * 1.6);
  const r = sp.waterside ? 3 : sp.sight;
  let best = -1, bestScore = 0;
  near(f, f.x[i], f.y[i], r, (j, d2) => {
    const ps = f.species[j];
    if (!(mask & (1 << ps))) return;
    const pm = SPECIES[ps].mass * (f.age[j] < SPECIES[ps].maturity ? 0.3 : 1);
    if (pm > maxMass) return;
    // pick out the weak: a hunter's eye goes to the slow, the young, the old
    let score = Math.min(pm, sp.mass * 2) / (1 + Math.sqrt(d2)) / Math.pow(condition(f, j), 3);
    // prey switching: hunters key on what's common; a species fallen well below its usual
    // numbers is mostly ignored, so it can recover
    const common = Math.min(1, f.count[ps] / Math.max(4, f.refPop[ps] * 0.5)) ** 2;
    // a species down to a remnant is only taken by a hunter that is really hungry
    if (common < 0.2 && f.energy[i] > 0.4) return;
    score *= common;
    if (score > bestScore) { bestScore = score; best = j; }
  });
  return best;
}

function giveBirth(f: Fauna, world: WorldData, i: number) {
  const s = f.species[i], sp = SPECIES[s], rng = f.rng;
  const n = sp.litter[0] + Math.floor(rng() * (sp.litter[1] - sp.litter[0] + 1));
  if (f.herd[i] < 0 && f.nextHerd < MAX_ANIMALS) f.herd[i] = f.nextHerd++; // mother and young stay together
  for (let k = 0; k < n; k++) {
    const x = f.x[i] + (rng() - 0.5), y = f.y[i] + (rng() - 0.5);
    if (!walkable(sp, world, x, y)) continue;
    const a = addAnimal(f, s, x, y, rng() < 0.5 ? 1 : 0, 0);
    if (a < 0) return;
    f.herd[a] = f.herd[i];
    f.energy[a] = 0.75;
    f.births[s]++;
  }
}

// ── acting ──────────────────────────────────────────────────────────────────

function act(f: Fauna, world: WorldData, eco: Ecology, i: number, sp: Species, ti: number) {
  const s = f.species[i];
  f.anim[i] = Anim.Stand;
  switch (f.state[i]) {
    case State.Wander:
    case State.Seek: {
      const tracking = f.preyMask[f.species[i]] !== 0 && f.energy[i] < 0.6;
      if (move(f, world, i, sp, f.tx[i], f.ty[i], sp.walk * (tracking ? 1.6 : 1)) < 0.3) {
        setState(f, i, f.state[i] === State.Seek ? State.Graze : State.Rest);
      }
      break;
    }
    case State.Graze: {
      f.anim[i] = Anim.Eat;
      if (ti < 0) break;
      // grazing walk: when this patch is cropped, amble to the best neighbouring tile
      if (plantFood(f, eco, sp, ti) < 0.12) {
        if (Math.hypot(f.tx[i] - f.x[i], f.ty[i] - f.y[i]) < 0.3 || tileOf(world, f.tx[i], f.ty[i]) === ti) {
          let best = -1, bx = 0, by = 0;
          const cx = Math.floor(f.x[i]), cy = Math.floor(f.y[i]);
          // look two tiles out (a herd crops its own patch fast), a little against distance
          for (let k = 0; k < 12; k++) {
            const r = k < 8 ? 1 : 2, a = f.rng() * Math.PI * 2;
            const nx = k < 8 ? cx + [1, -1, 0, 0, 1, 1, -1, -1][k] : cx + Math.round(Math.cos(a) * r), ny = k < 8 ? cy + [0, 0, 1, -1, 1, -1, 1, -1][k] : cy + Math.round(Math.sin(a) * r);
            if (!walkable(sp, world, nx + 0.5, ny + 0.5)) continue;
            const v = plantFood(f, eco, sp, ny * world.width + nx) - (r - 1) * 0.04 + f.rng() * 0.02;
            if (v > best) { best = v; bx = nx + 0.2 + f.rng() * 0.6; by = ny + 0.2 + f.rng() * 0.6; }
          }
          if (best < 0.12) { setState(f, i, State.Seek); pickSpot(f, world, eco, i, sp, true); break; }
          f.tx[i] = bx; f.ty[i] = by;
        }
        move(f, world, i, sp, f.tx[i], f.ty[i], sp.walk * 0.8);
        f.anim[i] = Anim.Walk;
        break;
      }
      const e = sp.eats, b = f.bite[s] * (1 - eco.snow[ti] * snowCost(sp));
      let got = 0;
      // eat the kind with the best (preference × availability) first
      const pb = e.berries ?? 0, pg = e.grass ?? 0, ps = e.shrub ?? 0;
      if (pb > 0 && eco.berries[ti] > 0.05) got += graze(eco, ti, 'berries', b * 0.6) * pb * 2;
      if (pg > 0 && pg * eco.grass[ti] >= ps * eco.shrub[ti]) got += graze(eco, ti, 'grass', b) * pg;
      else if (ps > 0) got += graze(eco, ti, 'shrub', b) * ps;
      f.energy[i] = Math.min(1, f.energy[i] + got * f.foodPerCover[s]);
      if (f.energy[i] > 0.97) setState(f, i, State.Rest);
      break;
    }
    case State.Drink: {
      if (ti >= 0 && f.waterDist[ti] <= 1) {
        f.anim[i] = Anim.Eat;
        f.thirst[i] = Math.max(0, f.thirst[i] - 0.06);
        if (f.thirst[i] < 0.05) setState(f, i, State.Rest);
      } else if (ti >= 0 && f.waterNext[ti] >= 0) {
        const nx = f.waterNext[ti] % world.width + 0.5, ny = ((f.waterNext[ti] / world.width) | 0) + 0.5;
        move(f, world, i, sp, nx, ny, f.thirst[i] > 0.85 ? sp.run : sp.walk * (f.waterDist[ti] > 6 ? 2 : 1.3)); // trot when it's far
      } else setState(f, i, State.Rest);
      break;
    }
    case State.Rest:
      break;
    case State.Sleep:
      f.anim[i] = Anim.Sleep;
      break;
    case State.Flee: {
      const j = f.target[i];
      let ax = f.x[i] - (j >= 0 && f.alive[j] ? f.x[j] : j < 0 && f.fearX[i] ? f.fearX[i] : f.x[i] - f.facing[i]);
      let ay = f.y[i] - (j >= 0 && f.alive[j] ? f.y[j] : j < 0 && f.fearX[i] ? f.fearY[i] : f.y[i]);
      const d = Math.hypot(ax, ay) || 1;
      ax /= d; ay /= d;
      move(f, world, i, sp, f.x[i] + ax * 3, f.y[i] + ay * 3, (f.stamina[i] > 0.05 ? sp.run : sp.walk * 1.5) * condition(f, i));
      if (f.stateT[i] > 5) setState(f, i, State.Rest);
      break;
    }
    case State.Hunt: {
      if (f.quarry[i]) {
        // after a person: creep in, then rush; the attack itself is people.ts's (physiology)
        const d = Math.hypot(f.tx[i] - f.x[i], f.ty[i] - f.y[i]);
        if (d > sp.sight * 1.6 || f.stateT[i] > 40) { setState(f, i, State.Rest); break; }
        if (d < 0.6) { f.anim[i] = Anim.Stand; break; }
        const rush = d < 3;
        move(f, world, i, sp, f.tx[i], f.ty[i], rush ? sp.run * (f.stamina[i] > 0.7 ? 1.15 : 1) : d > 6 ? sp.run * 0.45 : sp.walk * 0.9);
        if (!rush) f.anim[i] = Anim.Walk;
        break;
      }
      const j = f.target[i];
      if (j < 0 || !f.alive[j]) { setState(f, i, State.Rest); break; }
      const d = Math.hypot(f.x[j] - f.x[i], f.y[j] - f.y[i]);
      if (d > sp.sight * 1.6 || f.stateT[i] > 30) { setState(f, i, State.Rest); f.hunts[f.species[i] * 4 + 3]++; break; } // gave up
      if (d < 0.7) { attack(f, i, j); break; }
      // stalk at a creep until close (or spotted), then burst
      const spotted = f.state[j] === State.Flee && f.target[j] === i;
      const sprint = d < 2.5 || spotted;
      const approach = d > 6 ? sp.run * 0.45 : sp.walk * 0.9; // trot in quietly, creep the last stretch
      // ambush burst: faster than the prey for the first second or two while fresh
      const burst = f.stamina[i] > 0.7 ? 1.25 : 1.05;
      const speed = !sprint ? approach : f.stamina[i] > 0.05 ? sp.run * (sp.waterside ? 1.4 : burst) : sp.walk;
      move(f, world, i, sp, f.x[j], f.y[j], speed);
      if (!sprint) f.anim[i] = Anim.Walk;
      break;
    }
    case State.Eat: {
      const c = f.target[i];
      if (c < 0 || f.meat[c] <= 0) { setState(f, i, State.Rest); break; }
      if (Math.hypot(f.cx[c] - f.x[i], f.cy[c] - f.y[i]) > 0.8) {
        if (move(f, world, i, sp, f.cx[c], f.cy[c], sp.walk * 1.5) < 0.05) setState(f, i, State.Rest);
        else if (f.state[i] === State.Eat) f.anim[i] = Anim.Walk;
        break;
      }
      f.anim[i] = Anim.Eat;
      if (!eatCarcass(f, i, c)) setState(f, i, State.Rest);
      break;
    }
  }
}

function attack(f: Fauna, i: number, j: number) {
  const sp = SPECIES[f.species[i]], pj = SPECIES[f.species[j]], rng = f.rng;
  let pack = 0;
  if (f.herd[i] >= 0) near(f, f.x[i], f.y[i], 3, (k) => { if (k !== i && f.herd[k] === f.herd[i]) pack++; });
  const young = f.age[j] < pj.maturity;
  f.hunts[f.species[i] * 4 + 1]++;
  const weak = 1 - condition(f, j); // 0..0.5
  // refuge: on its own best ground (goats on cliffs, deer in thickets) prey escapes more often
  const refuge = habitat(pj, worldNow!, tileOf(worldNow!, f.x[j], f.y[j])) >= 0.9 ? 0.3 : 0;
  const chance = Math.min(0.95, (sp.kill ?? 0.3) * (1 - pj.defense * (young ? 0.3 : 1)) + Math.min(0.3, pack * 0.1) + (f.state[j] === State.Sleep ? 0.25 : 0) + weak) * (1 - refuge);
  if (rng() < chance) {
    const c = kill(f, j, Cause.Eaten);
    f.hunts[f.species[i] * 4 + 2]++;
    // the hunter feeds on the carcass; its pack joins
    f.target[i] = c;
    setState(f, i, State.Eat);
    if (f.herd[i] >= 0) near(f, f.x[i], f.y[i], 20, (k) => {
      if (k !== i && f.herd[k] === f.herd[i] && f.energy[k] < 0.9) { f.target[k] = c; setState(f, k, State.Eat); }
    });
  } else {
    // failed: the prey bolts, the hunter is winded
    f.stamina[i] *= 0.4;
    f.target[j] = i;
    setState(f, j, State.Flee);
    f.stamina[j] = Math.max(f.stamina[j], 0.5);
    setState(f, i, State.Rest);
  }
}

/** Steer toward (gx, gy); sidestep obstacles. Returns the remaining distance. */
function move(f: Fauna, world: WorldData, i: number, sp: Species, gx: number, gy: number, speed: number): number {
  const dx = gx - f.x[i], dy = gy - f.y[i];
  const d = Math.hypot(dx, dy);
  if (d < 0.05) return d;
  // ground slows you: steep slopes (unless you climb), deep snow (unless cold-hardy), thick forest for big bodies
  const ti = tileOf(world, f.x[i], f.y[i]);
  if (ti >= 0) {
    const t = world.terrain[ti];
    if (!sp.climbs) speed *= t === 2 ? 0.5 : t === 1 ? 0.85 : 1;
    if (ecoNow && ecoNow.snow[ti] > 0.4 && sp.hardy < 0.8) speed *= 0.6;
    if (ecoNow && sp.mass >= 200 && ecoNow.trees[ti] > 0.7) speed *= 0.75;
  }
  const step = Math.min(d, speed * DT);
  const base = Math.atan2(dy, dx);
  for (const off of [0, 0.6, -0.6, 1.3, -1.3, 2.2, -2.2]) {
    const a = base + off;
    const nx = f.x[i] + Math.cos(a) * step, ny = f.y[i] + Math.sin(a) * step;
    if (walkable(sp, world, nx, ny)) {
      f.x[i] = nx; f.y[i] = ny;
      if (Math.abs(Math.cos(a)) > 0.2) f.facing[i] = Math.cos(a) > 0 ? 1 : -1;
      f.anim[i] = speed > sp.walk * 1.6 ? Anim.Run : Anim.Walk;
      return d - step;
    }
  }
  // boxed in: give up on this target
  setState(f, i, State.Rest);
  return 0;
}

/** Population per species on this island (cast only). */
export function faunaCounts(f: Fauna): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of f.cast) out[SPECIES[s].key] = f.count[s];
  return out;
}

