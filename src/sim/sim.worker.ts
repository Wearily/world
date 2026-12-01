// The simulation lives here, off the main thread, so the UI never stutters.
// The worker owns the authoritative state; the main thread only gets snapshots.

import { TICKS_PER_SECOND, timeFromTick } from './clock';
import type { FromSim, ToSim } from './protocol';
import { generateWorld, type WorldData } from './worldgen';

let world: WorldData | null = null;
let tick = 0;
let speed = 1;

const send = (msg: FromSim) => self.postMessage(msg);

/**
 * One fixed simulation step. Systems get added here in order, e.g.:
 *   plants(world, tick); animals(world, tick); humans(world, tick); ...
 * Rule: systems only read/write sim state and use seeded RNG, never Math.random()
 * or wall-clock time, so a seed + inputs always replays the same history.
 */
function step() {
  tick++;
}

// Fixed timestep: every 100 ms run `speed` ticks (0 = paused).
setInterval(() => {
  if (!world || speed === 0) return;
  for (let i = 0; i < speed; i++) step();
  send({ type: 'time', time: timeFromTick(tick), speed });
}, 1000 / TICKS_PER_SECOND);

self.onmessage = (e: MessageEvent<ToSim>) => {
  const msg = e.data;
  switch (msg.type) {
    case 'generate':
      world = generateWorld(msg.seed, msg.size, msg.size);
      tick = 0;
      // Structured clone (~1.5 MB at 256²) so the worker keeps its own copy.
      send({ type: 'world', world });
      send({ type: 'time', time: timeFromTick(tick), speed });
      break;
    case 'setSpeed':
      speed = msg.speed;
      send({ type: 'time', time: timeFromTick(tick), speed });
      break;
  }
};
