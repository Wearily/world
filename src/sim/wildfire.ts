// Wildfire: dry grass, scrub and woods burn. Lightning starts fires in the dry season (more in a
// drought), a camp fire can get away in the wind; fire runs downwind through dry fuel, rain puts
// it out, and it leaves charred ground that greens again (the grass comes back first, the trees
// take years). People and animals get out of its way; what it reaches in a camp burns.
//
// Pure TS, seeded only by hashes of (tile, tick), so it needs no generator state of its own. The
// fire lives in the ecology (eco.fire, eco.char, eco.burning) and is saved with it.

import { DAYS_PER_YEAR, TICKS_PER_DAY } from './clock';
import { WCELL, type Weather } from './climate';
import type { Ecology } from './ecology';
import { hash2, hashSeed } from './rng';
import type { WorldData } from './worldgen';

/** at most this many tiles burn at once (a bound on cost; a big fire just spreads slower) */
const MAX_BURNING = 2500;
/** spread is checked every few ticks */
const SPREAD_EVERY = 4;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Fire's fields, added to an ecology (new runs, and old saves on load). */
export function addFireFields(e: Ecology) {
  const N = e.width * e.height;
  e.fire ??= new Float32Array(N);
  e.char ??= new Float32Array(N);
  e.burning ??= [];
}

/** What there is to burn on a tile, 0..~1.5 */
export const fuelAt = (e: Ecology, i: number) => e.grass[i] * 0.9 + e.shrub[i] * 0.7 + e.trees[i] * 0.5;

/** How dry a tile is for fire, 0..1: dry soil, dead grass, no snow. */
export function dryness(e: Ecology, i: number): number {
  if (e.snow[i] > 0.05 || e.flood[i] > 0.1) return 0;
  return clamp01((0.42 - e.soil[i]) / 0.3) * (1.15 - 0.4 * e.vigor[i]);
}

/** Set a tile alight if it will take. Returns whether it did. */
export function ignite(e: Ecology, i: number, heat = 0.4): boolean {
  if (!e.active[i] || e.fire[i] > 0 || e.burning.length >= MAX_BURNING) return false;
  if (fuelAt(e, i) < 0.12 || dryness(e, i) < 0.15) return false;
  e.fire[i] = heat;
  e.burning.push(i);
  return true;
}

const rainAt = (wx: Weather, x: number, y: number) => {
  const cx = Math.min(wx.gw - 1, Math.floor(x / WCELL)), cy = Math.min(wx.gh - 1, Math.floor(y / WCELL));
  return wx.rain[cy * wx.gw + cx];
};

/**
 * One tick of fire. Burning tiles eat their fuel, grow hotter or die down, and now and then catch
 * their neighbours (far likelier downwind); rain damps them. Once a day, lightning may strike dry
 * country, and the charred ground fades a little.
 */
export function stepFire(e: Ecology, w: WorldData, wx: Weather, tick: number) {
  const seed = hashSeed(w.seed) ^ 0xf17e;
  if (tick % TICKS_PER_DAY === 0) daily(e, wx, tick, seed);
  const list = e.burning;
  if (!list.length) return;
  const { width } = e;
  const spread = tick % SPREAD_EVERY === 0;
  const wl = Math.hypot(wx.windX, wx.windY) || 1;
  const ux = wx.windX / wl, uy = wx.windY / wl, gust = Math.min(1.5, wl);
  const end = list.length;
  fresh.length = 0;
  let k = 0;
  for (let n = 0; n < end; n++) {
    const i = list[n];
    const x = i % width, y = (i - x) / width;
    let heat = e.fire[i];
    const fuel = fuelAt(e, i);
    const rain = rainAt(wx, x, y);
    // the fire wants what fuel there is: grass flares and is gone, woods burn long
    const want = clamp01(fuel * 1.1) * (1 - rain * 1.5);
    heat += (want - heat) * 0.02 - rain * 0.03;
    // it eats the fuel
    const bite = heat * 0.004;
    e.grass[i] = Math.max(0, e.grass[i] - bite * 3);
    e.shrub[i] = Math.max(0, e.shrub[i] - bite * 1.5);
    e.trees[i] = Math.max(0, e.trees[i] - bite * 0.6);
    e.berries[i] = Math.max(0, e.berries[i] - bite * 4);
    e.char[i] = Math.min(1, e.char[i] + heat * 0.01);
    if (heat < 0.04 || fuel < 0.03) { e.fire[i] = 0; continue; }
    e.fire[i] = heat;
    list[k++] = i;
    if (!spread || heat < 0.15) continue;
    // catch the neighbours: downwind runs, upwind creeps
    for (let d = 0; d < 8; d++) {
      const dx = DX[d], dy = DY[d];
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= e.height) continue;
      const j = ny * width + nx;
      if (e.fire[j] > 0 || !e.active[j]) continue;
      const along = (dx * ux + dy * uy) / (d < 4 ? 1 : Math.SQRT2);
      const wind = Math.max(0.15, 1 + along * gust * 1.6);
      const p = 0.035 * SPREAD_EVERY * heat * wind * clamp01(fuelAt(e, j) * 1.2) * dryness(e, j) * (d < 4 ? 1 : 0.6) * (1 - rainAt(wx, nx, ny) * 2);
      if (p > 0 && hash2(j, tick, seed) < p && k + fresh.length < MAX_BURNING) { e.fire[j] = 0.25; fresh.push(j); }
    }
  }
  // still burning, then what caught this tick (it spreads from the next)
  list.length = k;
  for (const j of fresh) list.push(j);
}

const fresh: number[] = []; // scratch, empty between ticks

const DX = [1, -1, 0, 0, 1, 1, -1, -1], DY = [0, 0, 1, -1, 1, -1, 1, -1];

function daily(e: Ecology, wx: Weather, tick: number, seed: number) {
  const day = Math.floor(tick / TICKS_PER_DAY);
  // lightning: a few strikes a day on the island; one may land on dry fuel and catch
  // (dry lightning comes with the summer storms, more in a drought)
  const phase = (day / DAYS_PER_YEAR) % 1;
  const summer = Math.max(0, Math.sin(Math.PI * (phase - 0.2) / 0.6));
  const drought = 1 + Math.max(0, -wx.anomaly) * 3;
  const strikes = 6;
  for (let k = 0; k < strikes; k++) {
    const x = Math.floor(hash2(day, k, seed + 1) * e.width), y = Math.floor(hash2(day, k, seed + 2) * e.height);
    const i = y * e.width + x;
    if (!e.active[i]) continue;
    const p = 0.09 * summer * drought * dryness(e, i) ** 2 * clamp01(fuelAt(e, i));
    if (hash2(day, k, seed + 3) < p) ignite(e, i, 0.5);
  }
  // charred ground greens again over a year or so (a pass over the map only while any is left)
  if (e.charLeft === undefined || e.charLeft > 0 || e.burning.length) {
    let left = 0;
    const c = e.char;
    for (let i = 0; i < c.length; i++) if (c[i] > 0) { c[i] = Math.max(0, c[i] - 0.004 - e.grass[i] * 0.01); if (c[i] > 0) left++; }
    e.charLeft = left;
  }
}
