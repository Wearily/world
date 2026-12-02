// Weather: a coarse grid of cloud and rain that drifts with the prevailing wind.
// Pure TS, deterministic from the seed and the tick.
//
// Each weather cell covers WCELL×WCELL tiles. Cloud/rain come from 3D noise
// (x, y, time) sampled in a frame that moves with the wind, so fronts sweep across the
// island. How easily a cell rains depends on its climate (the worldgen moisture of its
// tiles), the season (wetter spring and autumn) and a slow multi-year wet/dry anomaly
// that produces droughts and wet spells.

import { createNoise3D, type NoiseFunction3D } from 'simplex-noise';
import { DAYS_PER_YEAR, TICKS_PER_DAY } from './clock';
import { hashSeed, mulberry32 } from './rng';
import { SEA_LEVEL, type WorldData } from './worldgen';

export const WCELL = 16;
/** How far fronts move, in weather cells per day. */
/** Weather is recomputed every this many ticks. */
const WEATHER_EVERY = 4;
const FRONT_SPEED = 0.8; // weather cells per day (~13 tiles): fronts drift, they don't race

export interface Weather {
  gw: number;
  gh: number;
  /** 0..1 cloud cover per cell */
  cloud: Float32Array;
  /** 0..1 rain intensity per cell (now) */
  rain: Float32Array;
  /** rain per cell, exponentially averaged over about a day (what the soil feels) */
  rainDay: Float32Array;
  /** per-cell climatology: how wet this region usually is, 0..1 */
  wetness: Float32Array;
  /** -1..1 slow island-wide anomaly: < -0.4 drought, > 0.4 wet spell */
  anomaly: number;
  windX: number;
  windY: number;
  noise: NoiseFunction3D;
  slow: NoiseFunction3D;
}

export function createWeather(world: WorldData): Weather {
  const gw = Math.ceil(world.width / WCELL), gh = Math.ceil(world.height / WCELL);
  const rng = mulberry32(hashSeed(world.seed) ^ 0x5eed5);
  const wetness = new Float32Array(gw * gh);
  for (let cy = 0; cy < gh; cy++) {
    for (let cx = 0; cx < gw; cx++) {
      let sum = 0, n = 0;
      for (let y = cy * WCELL; y < Math.min(world.height, (cy + 1) * WCELL); y++) {
        for (let x = cx * WCELL; x < Math.min(world.width, (cx + 1) * WCELL); x++) {
          const i = y * world.width + x;
          sum += world.elevation[i] < SEA_LEVEL ? 0.5 : world.moisture[i];
          n++;
        }
      }
      wetness[cy * gw + cx] = sum / n;
    }
  }
  const wx: Weather = {
    gw, gh, wetness,
    cloud: new Float32Array(gw * gh),
    rain: new Float32Array(gw * gh),
    rainDay: new Float32Array(gw * gh),
    anomaly: 0,
    windX: Math.cos(world.windAngle),
    windY: Math.sin(world.windAngle),
    noise: createNoise3D(rng),
    slow: createNoise3D(rng),
  };
  // the weather at tick 0, so every caller (worker, scripts, tests) starts from the same state
  updateWeather(wx, 0);
  return wx;
}

/** Wetter in spring and autumn, driest in high summer. */
export function seasonWetness(yearPhase: number): number {
  return 0.06 * Math.cos(4 * Math.PI * (yearPhase - 0.125)) - 0.04 * Math.sin(2 * Math.PI * (yearPhase - 0.125));
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Advance the weather to `tick`. Cheap: gw×gh cells (40×40 on the default map). */
export function updateWeather(wx: Weather, tick: number) {
  // fronts move ~13 tiles a day: refreshing every few ticks (0.3 s of game time) looks and
  // averages the same, at a quarter of the cost
  if (tick % WEATHER_EVERY !== 0) return;
  const days = tick / TICKS_PER_DAY;
  const phase = (days / DAYS_PER_YEAR) % 1;
  // slow anomaly: changes over a few years
  wx.anomaly = wx.slow(days / (DAYS_PER_YEAR * 1.7), 0.5, 0.5) * 0.9;
  // wind wobbles ±25° around the prevailing direction over days
  const base = Math.atan2(wx.windY, wx.windX);
  const ang = base + wx.slow(days / 6, 3.1, 7.7) * 0.45;
  const dx = Math.cos(ang) * FRONT_SPEED * days, dy = Math.sin(ang) * FRONT_SPEED * days;
  const bias = seasonWetness(phase) + wx.anomaly * 0.18;
  const decay = WEATHER_EVERY / TICKS_PER_DAY; // EMA rate per update
  for (let cy = 0; cy < wx.gh; cy++) {
    for (let cx = 0; cx < wx.gw; cx++) {
      const k = cy * wx.gw + cx;
      const x = (cx - dx) / 9, y = (cy - dy) / 9, z = days * 0.08;
      const n = wx.noise(x, y, z) * 0.7 + wx.noise(x * 2.3, y * 2.3, z * 1.7) * 0.3;
      const v = n + (wx.wetness[k] - 0.5) * 0.7 + bias;
      wx.cloud[k] = smooth(-0.15, 0.45, v);
      wx.rain[k] = smooth(0.25, 0.7, v);
      wx.rainDay[k] += (wx.rain[k] - wx.rainDay[k]) * decay;
    }
  }
}

/**
 * Rain (0..1, day-averaged) over tile (x, y), interpolated between cell centres. (Reading
 * the cell value directly made snowfall and soil water change in 16-tile squares.)
 */
export function tileRainDay(wx: Weather, x: number, y: number): number {
  const fx = Math.max(0, (x + 0.5) / WCELL - 0.5), fy = Math.max(0, (y + 0.5) / WCELL - 0.5);
  const x0 = Math.min(wx.gw - 1, Math.floor(fx)), y0 = Math.min(wx.gh - 1, Math.floor(fy));
  const x1 = Math.min(wx.gw - 1, x0 + 1), y1 = Math.min(wx.gh - 1, y0 + 1);
  const tx = Math.min(1, fx - x0), ty = Math.min(1, fy - y0);
  const r = wx.rainDay;
  const a = r[y0 * wx.gw + x0] * (1 - tx) + r[y0 * wx.gw + x1] * tx;
  const b = r[y1 * wx.gw + x0] * (1 - tx) + r[y1 * wx.gw + x1] * tx;
  return a * (1 - ty) + b * ty;
}
