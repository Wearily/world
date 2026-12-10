// Plants, soil water and snow as per-tile fields (not entities). Pure TS, deterministic.
//
// Every land tile is updated once per in-game day, a slice of rows per tick (the whole
// map refreshes once a day). One daily update:
//
//   temperature = base (worldgen) + season offset
//   snow        += precipitation when cold; melts into the soil when warm
//   soil water  += rain (from the weather grid) + melt; −= evaporation (warmer = faster)
//                  and plant uptake; held up beside rivers and lakes
//   vigor       = how well plants grow today: temperature window × water (0 = dormant)
//   grass/shrub/trees grow logistically toward their biome capacity × vigor; trees shade
//                  grass; plants spread from greener neighbours; drought and frost thin them
//   berries     ripen on shrubs in late summer/autumn, rot in winter
//
// Animals (later) eat grass/shrub/berries through graze(); dead animals will feed `fertility`.

import { Biome } from './biomes';
import { DAYS_PER_YEAR, TICKS_PER_DAY, seasonTemp } from './clock';
import { tileRainDay, type Weather } from './climate';
import { hash2 } from './rng';
import { SEA_LEVEL, type WorldData } from './worldgen';

/** Carrying capacity per biome: [grass, shrub, trees], each 0..1 cover. */
const CAPACITY: Record<number, [number, number, number]> = {
  [Biome.Beach]: [0.15, 0.05, 0.03],
  [Biome.Grassland]: [0.95, 0.2, 0.08],
  [Biome.Shrubland]: [0.55, 0.75, 0.15],
  [Biome.Forest]: [0.4, 0.45, 0.9],
  [Biome.Rainforest]: [0.3, 0.5, 1],
  [Biome.Savanna]: [0.8, 0.3, 0.15],
  [Biome.Desert]: [0.08, 0.1, 0.01],
  [Biome.Marsh]: [0.85, 0.4, 0.2],
  [Biome.Taiga]: [0.3, 0.35, 0.85],
  [Biome.Tundra]: [0.45, 0.2, 0.03],
  [Biome.Mountain]: [0.08, 0.05, 0],
  [Biome.Snow]: [0, 0, 0],
  [Biome.Cliffs]: [0.15, 0.1, 0.02],
  [Biome.Dunes]: [0.2, 0.08, 0],
  [Biome.Mangrove]: [0.2, 0.3, 0.9],
  [Biome.Bog]: [0.6, 0.35, 0.15],
  [Biome.Steppe]: [0.7, 0.2, 0.02],
  [Biome.Heath]: [0.4, 0.8, 0.08],
  [Biome.Woodland]: [0.7, 0.4, 0.45],
  [Biome.TemperateRainforest]: [0.35, 0.5, 1],
  [Biome.AlpineMeadow]: [0.85, 0.15, 0],
  [Biome.Badlands]: [0.08, 0.1, 0.01],
};

/** Growth rates per day at full vigor. */
const RATE = { grass: 0.18, shrub: 0.05, trees: 0.012 };

export interface Ecology {
  width: number;
  height: number;
  soil: Float32Array; // soil water 0..1
  snow: Float32Array; // snowpack 0..1
  grass: Float32Array; // cover 0..1
  shrub: Float32Array;
  trees: Float32Array;
  berries: Float32Array; // ripe fruit 0..1
  /** fish stock 0..1 in lakes, rivers and shallow sea (0 elsewhere); capF = its capacity */
  fish: Float32Array;
  capF: Float32Array;
  vigor: Float32Array; // today's growth multiplier 0..1 (0 = dormant/brown)
  capG: Float32Array;
  capS: Float32Array;
  capT: Float32Array;
  /** 1 = land tile the ecology updates */
  active: Uint8Array;
  /** soil water floor from nearby rivers/lakes (0 = none) */
  wetFloor: Float32Array;
  // ── water on the move ──
  /** water each tile shed today (rain and melt the soil could not hold, plus seepage) */
  runoff: Float32Array;
  /** river level: today's flow over the river's long-run mean flow (1 = normal; river tiles only) */
  level: Float32Array;
  /** flood water standing on the floodplain, 0..1 */
  flood: Float32Array;
  /** fresh silt left by floods, 0..1: fertile ground that fades over a year or so */
  silt: Float32Array;
  /** long-run island runoff per unit of rain weight (the yardstick for river levels) */
  runoffMean: number;
  /** total rain weight that drains to the sea (Σ discharge at outlets) */
  rainWeight: number;
  /** floodplain tiles (indices), for the daily flood pass */
  plain: Int32Array;
  /** fire burning on a tile, 0..1 (wildfire.ts) */
  fire: Float32Array;
  /** charred ground, 0..1, greening again over a year or so */
  char: Float32Array;
  /** tiles burning now */
  burning: number[];
  /** charred tiles left (the daily fade skips the map when none) */
  charLeft?: number;
  /** next row to update */
  cursor: number;
  /** completed daily passes over the whole map */
  days: number;
  /** the year's wetness as the plants feel it (the weather's slow anomaly: < -0.35 drought, > 0.45 a wet year); crops read it */
  wet?: number;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function createEcology(world: WorldData): Ecology {
  const { width, height } = world;
  const N = width * height;
  const e: Ecology = {
    width, height,
    soil: new Float32Array(N), snow: new Float32Array(N),
    grass: new Float32Array(N), shrub: new Float32Array(N), trees: new Float32Array(N),
    berries: new Float32Array(N), vigor: new Float32Array(N),
    fish: new Float32Array(N), capF: new Float32Array(N),
    capG: new Float32Array(N), capS: new Float32Array(N), capT: new Float32Array(N),
    active: new Uint8Array(N), wetFloor: new Float32Array(N),
    runoff: new Float32Array(N), level: new Float32Array(N).fill(1), flood: new Float32Array(N), silt: new Float32Array(N),
    runoffMean: 0, rainWeight: 0, plain: new Int32Array(0),
    fire: new Float32Array(N), char: new Float32Array(N), burning: [], charLeft: 0,
    cursor: 0, days: 0,
  };
  {
    const plain: number[] = [];
    for (let i = 0; i < N; i++) {
      if (world.floodplain[i] > 0) plain.push(i);
      const d = world.flow[i];
      if (world.elevation[i] >= SEA_LEVEL && (d < 0 || world.elevation[d] < SEA_LEVEL)) e.rainWeight += world.discharge[i];
    }
    e.plain = Int32Array.from(plain);
  }
  // fish: lakes, rivers (bigger rivers hold more), shallow sea and reefs
  for (let i = 0; i < N; i++) {
    const b = world.biome[i];
    const f = b === Biome.Lake ? 0.8 : b === Biome.Reef ? 0.9 : b === Biome.Shallows ? 0.5 : world.river[i] ? 0.3 + world.river[i] * 0.15 : 0;
    if (!f) continue;
    e.capF[i] = f * (0.8 + hash2(i % width, (i / width) | 0, 302) * 0.4);
    e.fish[i] = e.capF[i] * 0.8;
  }
  for (let i = 0; i < N; i++) {
    const b = world.biome[i];
    const cap = CAPACITY[b];
    if (world.elevation[i] < SEA_LEVEL || !cap) continue;
    const x = i % width, y = (i / width) | 0;
    // capacity varies a little tile to tile, so cover isn't uniform
    const v = 0.85 + hash2(x, y, 300) * 0.3;
    e.capG[i] = clamp01(cap[0] * v);
    e.capS[i] = clamp01(cap[1] * v);
    e.capT[i] = clamp01(cap[2] * (0.8 + hash2(x, y, 301) * 0.4));
    e.active[i] = 1;
    // start mature: trees near capacity, grass and shrubs a bit below
    e.grass[i] = e.capG[i] * 0.7;
    e.shrub[i] = e.capS[i] * 0.8;
    e.trees[i] = e.capT[i] * 0.95;
    e.soil[i] = world.moisture[i] * 0.7;
    e.vigor[i] = 0.5;
  }
  // rivers and lakes keep the soil next to them damp
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const fresh = world.river[i] > 0 || world.biome[i] === Biome.Lake;
      if (!fresh) continue;
      const r = world.river[i] >= 2 || world.biome[i] === Biome.Lake ? 2 : 1;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const j = ny * width + nx;
        const f = Math.max(dx < 0 ? -dx : dx, dy < 0 ? -dy : dy) <= 1 ? 0.6 : 0.4;
        if (f > e.wetFloor[j]) e.wetFloor[j] = f;
      }
    }
  }
  return e;
}

/** Rows to update at this tick: exactly `height` rows per TICKS_PER_DAY ticks. */
const rowsAt = (e: Ecology, tick: number) => {
  const day = tick % TICKS_PER_DAY || TICKS_PER_DAY; // 1..TICKS_PER_DAY
  return Math.floor((day * e.height) / TICKS_PER_DAY) - Math.floor(((day - 1) * e.height) / TICKS_PER_DAY);
};

/** Run one tick's slice of the daily update. */
export function stepEcology(e: Ecology, world: WorldData, wx: Weather, tick: number) {
  const phase = (tick / TICKS_PER_DAY / DAYS_PER_YEAR) % 1;
  const season = seasonTemp(phase) + (wx.cold ?? 0); // a cold age shortens the summers
  e.wet = wx.anomaly;
  // berries ripen from late summer into autumn (phase ~0.4–0.7)
  const fruiting = Math.max(0, Math.sin(Math.PI * (phase - 0.35) / 0.35)) * (phase > 0.35 && phase < 0.7 ? 1 : 0);
  const rows = rowsAt(e, tick);
  const { width } = e;
  for (let r = 0; r < rows; r++) {
    const y = e.cursor;
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (e.active[i]) updateTile(e, world, wx, i, x, y, season, fruiting);
      if (e.capF[i] > 0) {
        // fish breed back toward capacity; slowly under ice and in cold water
        const F = e.fish[i], warmth = clamp01((world.temperature[i] + season) * 2);
        e.fish[i] = clamp01(F + 0.15 * (F + 0.05) * (1 - F / e.capF[i]) * warmth * (isFrozen(world, i, season) ? 0.3 : 1));
      }
    }
    e.cursor++;
    if (e.cursor >= e.height) { e.cursor = 0; e.days++; routeRivers(e, world); }
  }
}

/**
 * Once a day: route today's runoff down the drainage network (every tile sends its water to the
 * tile below it), compare each river's flow with its long-run mean, and let high water out onto
 * the flood plain. Floods rise fast and drain slowly; the flattest ground holds water longest.
 */
export function routeRivers(e: Ecology, w: WorldData) {
  const N = e.width * e.height;
  const q = new Float32Array(N);
  let total = 0;
  for (let i = 0; i < N; i++) { const r = e.runoff[i]; q[i] = r; total += r; }
  const order = w.drainOrder;
  for (let j = order.length - 1; j >= 0; j--) {
    const i = order[j], d = w.flow[i];
    if (d >= 0) q[d] += q[i];
  }
  // the yardstick: a running mean (a plain average for the first year, then slow)
  const today = total / Math.max(1e-6, e.rainWeight);
  e.runoffMean += (today - e.runoffMean) * Math.max(1 / (e.days + 1), 1 / (DAYS_PER_YEAR * 2));
  const unit = Math.max(1e-6, e.runoffMean);
  for (let i = 0; i < N; i++) {
    if (!w.river[i]) continue;
    const ratio = q[i] / (w.discharge[i] * unit);
    e.level[i] += (ratio - e.level[i]) * 0.45; // the river takes a day or two to rise and fall
  }
  for (let k = 0; k < e.plain.length; k++) {
    const i = e.plain[k], src = w.floodSrc[i];
    const f = w.floodplain[i] / 255;
    // the most prone ground floods at 2.2× the usual flow, the edges of the plain only in big floods
    // (no floods until the rivers' yardstick has settled, a few days in)
    const thr = 2.2 + (1 - f) * 3;
    const target = e.days < 6 ? 0 : Math.min(1, Math.max(0, (e.level[src] - thr) / 1.5));
    const marshy = w.biome[i] === Biome.Marsh || w.biome[i] === Biome.Bog;
    const cur = e.flood[i];
    e.flood[i] = target > cur ? target : Math.max(target, cur - 0.3 * (1 - f * 0.5) * (marshy ? 0.6 : 1));
  }
}

function updateTile(e: Ecology, world: WorldData, wx: Weather, i: number, x: number, y: number, season: number, fruiting: number) {
  const t = world.temperature[i] + season;
  const rain = tileRainDay(wx, x, y) * (0.6 + world.moisture[i] * 0.8); // wetter climates catch more

  // Snow: precipitation falls as snow below freezing; melts above
  let soil = e.soil[i], snow = e.snow[i];
  let inflow = 0;
  if (t < 0.12) snow = Math.min(1, snow + rain * 0.5);
  else { soil += rain * 0.55; inflow += rain * 0.55; }
  if (snow > 0 && t > 0.14) {
    const melt = Math.min(snow, (t - 0.14) * 0.6);
    snow -= melt;
    soil += melt * 0.6;
    inflow += melt * 0.6; // snowmelt on still-frozen or soaked ground runs off: the spring flood
  }
  // what the ground can't take runs off to the rivers: overflow of a soaked soil, a share of
  // fresh water that grows as the soil fills, and a little seepage that keeps rivers running
  e.runoff[i] = Math.max(0, soil - 0.95) + inflow * Math.min(1, soil) * Math.min(1, soil) * 0.6 + soil * 0.02;
  // standing flood water soaks the ground, drowns low growth and leaves silt behind
  const fl = e.flood[i];
  if (fl > 0.15) { soil = 1; e.silt[i] = Math.min(1, e.silt[i] + fl * 0.12); }
  e.silt[i] *= 0.985;
  // Evaporation (warmer and less shaded = faster) and plant uptake
  const cover = e.grass[i] * 0.5 + e.shrub[i] * 0.6 + e.trees[i] * 0.9;
  const evap = Math.max(0, t) * 0.09 * (1 - e.trees[i] * 0.4);
  soil -= soil * (evap + cover * 0.035);
  soil = Math.max(soil, e.wetFloor[i]);
  soil = clamp01(soil);

  // Vigor: temperature window × water. Frozen or snow-covered = dormant.
  // growth starts around t 0.25 (so temperate winters go dormant, tropics stay evergreen)
  const tf = clamp01((t - 0.24) / 0.2) * clamp01((1.05 - t) / 0.2);
  const wf = clamp01((soil - 0.06) / 0.35);
  const vigor = tf * wf * (1 - snow * 0.9);
  e.vigor[i] += (vigor - e.vigor[i]) * 0.5;

  // Growth: logistic toward capacity; trees shade out grass and shrubs
  let G = e.grass[i], S = e.shrub[i], T = e.trees[i];
  const kG = e.capG[i] * (1 - T * 0.55), kS = e.capS[i] * (1 - T * 0.35), kT = e.capT[i];
  // grasses regrow from their crowns and shrubs resprout, so cropped ground recovers in days
  const g0 = kG > 0 ? G + 0.08 : 0, s0 = kS > 0 ? S + 0.04 : 0, t0 = Math.max(T, kT > 0 ? 0.004 : 0);
  const sb = 1 + e.silt[i] * 0.8; // silt: fast, lush growth on the flood plain
  G += RATE.grass * g0 * (1 - G / Math.max(kG * (1 + e.silt[i] * 0.25), 1e-3)) * vigor * sb;
  S += RATE.shrub * s0 * (1 - S / Math.max(kS, 1e-3)) * vigor * sb;
  if (fl > 0.15) { G *= 1 - 0.12 * fl; S *= 1 - 0.06 * fl; e.berries[i] *= 0.5; }
  T += RATE.trees * t0 * (1 - T / Math.max(kT, 1e-3)) * vigor;

  // Spread: colonise from greener neighbours (helps grazed or burned patches recover)
  if (vigor > 0.1) {
    const w = world.width, h = world.height;
    const n = (dx: number, dy: number) => {
      const nx = x + dx, ny = y + dy;
      return nx < 0 || ny < 0 || nx >= w || ny >= h ? i : ny * w + nx;
    };
    const a = n(-1, 0), b = n(1, 0), c = n(0, -1), d = n(0, 1);
    const gN = (e.grass[a] + e.grass[b] + e.grass[c] + e.grass[d]) * 0.25;
    const tN = (e.trees[a] + e.trees[b] + e.trees[c] + e.trees[d]) * 0.25;
    if (gN > G && G < kG) G += (gN - G) * 0.08 * vigor;
    if (tN > T && T < kT) T += (tN - T) * 0.01 * vigor;
  }

  // Stress: drought thins grass and shrubs; hard frost burns back grass a little
  if (wf < 0.25 && t > 0.3) { G -= G * 0.04 * (1 - wf * 4); S -= S * 0.01 * (1 - wf * 4); }
  if (t < 0.05) G -= G * 0.02;
  // Over capacity (e.g. trees grew in): relax down
  if (G > kG) G -= (G - kG) * 0.1;
  if (S > kS) S -= (S - kS) * 0.05;

  e.grass[i] = clamp01(G);
  e.shrub[i] = clamp01(S);
  e.trees[i] = clamp01(T);
  e.soil[i] = soil;
  e.snow[i] = clamp01(snow);

  // Berries: ripen on healthy shrubs in season, rot otherwise
  const target = e.shrub[i] * fruiting * Math.min(1, 0.4 + vigor);
  const B = e.berries[i];
  e.berries[i] = clamp01(target > B ? B + (target - B) * 0.25 : B - B * 0.2);
}

/**
 * An animal eats from tile i. Returns how much food it got (0..amount).
 * kind: 'grass' | 'shrub' | 'berries'.
 */
/** Lake ice: frozen when the lake is cold enough this season (the renderer draws the same). */
export const FREEZE_T = 0.07;
export function isFrozen(world: WorldData, i: number, seasonOffset: number): boolean {
  return world.biome[i] === Biome.Lake && world.temperature[i] + seasonOffset < FREEZE_T;
}

export function graze(e: Ecology, i: number, kind: 'grass' | 'shrub' | 'berries' | 'fish', amount: number): number {
  const f = e[kind];
  const got = Math.min(f[i], amount);
  f[i] -= got;
  return got;
}

/** Averages over active land tiles — for tests, balancing and the population graph later. */
export function ecologyStats(e: Ecology) {
  let n = 0, g = 0, s = 0, t = 0, soil = 0, snow = 0, b = 0, v = 0;
  for (let i = 0; i < e.active.length; i++) {
    if (!e.active[i]) continue;
    n++; g += e.grass[i]; s += e.shrub[i]; t += e.trees[i]; soil += e.soil[i]; snow += e.snow[i]; b += e.berries[i]; v += e.vigor[i];
  }
  const d = Math.max(1, n);
  return { tiles: n, grass: g / d, shrub: s / d, trees: t / d, soil: soil / d, snow: snow / d, berries: b / d, vigor: v / d };
}

export const BIOME_CAPACITY = CAPACITY;
