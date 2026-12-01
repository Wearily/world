// The simulation lives here, off the main thread, so the UI never stutters.
// The worker owns the authoritative state; the main thread only gets snapshots.

import { TICKS_PER_DAY, TICKS_PER_SECOND, seasonTemp, timeFromTick } from './clock';
import { WCELL, createWeather, updateWeather, type Weather } from './climate';
import { createEcology, stepEcology, type Ecology } from './ecology';
import type { FromSim, NatureSnapshot, ToSim, WeatherSnapshot } from './protocol';
import { generateWorld, type WorldData } from './worldgen';

let world: WorldData | null = null;
let weather: Weather | null = null;
let eco: Ecology | null = null;
let tick = 0;
let speed = 1;

const send = (msg: FromSim, transfer: Transferable[] = []) => self.postMessage(msg, { transfer });

/**
 * One fixed simulation step. Systems run in this order:
 *   weather → ecology (a slice of rows) → (animals, humans later)
 * Rule: systems only read/write sim state and use seeded RNG, never Math.random()
 * or wall-clock time, so a seed + inputs always replays the same history.
 */
function step() {
  if (!world || !weather || !eco) return;
  tick++;
  updateWeather(weather, tick);
  stepEcology(eco, world, weather, tick);
  if (tick % TICKS_PER_DAY === 0) sendNature();
}

const q = (f: Float32Array) => {
  const out = new Uint8Array(f.length);
  for (let i = 0; i < f.length; i++) out[i] = f[i] * 255 + 0.5;
  return out;
};

function sendNature() {
  if (!eco) return;
  const nature: NatureSnapshot = {
    day: Math.floor(tick / TICKS_PER_DAY),
    grass: q(eco.grass), shrub: q(eco.shrub), trees: q(eco.trees), snow: q(eco.snow),
    vigor: q(eco.vigor), soil: q(eco.soil), berries: q(eco.berries),
  };
  send({ type: 'nature', nature }, [
    nature.grass.buffer, nature.shrub.buffer, nature.trees.buffer, nature.snow.buffer,
    nature.vigor.buffer, nature.soil.buffer, nature.berries.buffer,
  ] as ArrayBuffer[]);
}

function weatherSnapshot(): WeatherSnapshot | undefined {
  if (!weather) return undefined;
  return {
    gw: weather.gw, gh: weather.gh, cell: WCELL,
    cloud: weather.cloud.slice(), rain: weather.rain.slice(),
    anomaly: weather.anomaly, windAngle: Math.atan2(weather.windY, weather.windX),
  };
}

function sendTime() {
  const time = timeFromTick(tick);
  send({ type: 'time', time, speed, weather: weatherSnapshot(), seasonTemp: seasonTemp(time.yearPhase) });
}

// Fixed timestep: every 100 ms run `speed` ticks (0 = paused).
setInterval(() => {
  if (!world || speed === 0) return;
  for (let i = 0; i < speed; i++) step();
  sendTime();
}, 1000 / TICKS_PER_SECOND);

self.onmessage = (e: MessageEvent<ToSim>) => {
  const msg = e.data;
  switch (msg.type) {
    case 'generate':
      world = generateWorld(msg.seed, msg.size, msg.size);
      weather = createWeather(world);
      eco = createEcology(world);
      tick = 0;
      updateWeather(weather, tick);
      for (let t = 0; t < (msg.startDay ?? 0) * TICKS_PER_DAY; t++) step();
      // Structured clone (~8 MB at 640²) so the worker keeps its own copy.
      send({ type: 'world', world });
      sendNature();
      sendTime();
      break;
    case 'setSpeed':
      speed = msg.speed;
      sendTime();
      break;
  }
};
