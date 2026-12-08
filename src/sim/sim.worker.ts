// The single-player game's simulation lives here, off the main thread, so the UI never stutters.
// The worker drives an Engine (engine.ts, shared with the global server) and posts snapshots.

import { TICKS_PER_SECOND } from './clock';
import { Engine } from './engine';
import type { FromSim, ToSim } from './protocol';

const engine = new Engine();
let speed = 0; // main starts it once the first view is on screen

const send = (msg: FromSim, transfer: Transferable[] = []) => self.postMessage(msg, { transfer });

function sendNature() {
  const nature = engine.nature();
  if (!nature) return;
  send({ type: 'nature', nature }, [
    nature.grass.buffer, nature.shrub.buffer, nature.trees.buffer, nature.snow.buffer,
    nature.vigor.buffer, nature.soil.buffer, nature.berries.buffer, nature.flood!.buffer, nature.silt!.buffer,
  ] as ArrayBuffer[]);
}

let selected = 0;
let lastPerson = 0;
const sendPerson = () => send({ type: 'person', person: engine.person(selected) });

let sentPaths = -1, sentTerr = -1;
function sendDetail() {
  const detail = engine.detail(engine.territoryVersion !== sentTerr, engine.pathVersion !== sentPaths);
  if (!detail) return;
  send({ type: 'detail', detail });
  sentTerr = engine.territoryVersion;
  sentPaths = engine.pathVersion;
}

function sendTime() {
  const fs = engine.fauna();
  const transfer = fs ? [fs.uid, fs.x, fs.y, fs.species, fs.anim, fs.facing, fs.flags, fs.carcX, fs.carcY].map((a) => a.buffer as ArrayBuffer) : [];
  const ss = engine.society();
  if (ss) transfer.push(...[ss.uid, ss.x, ss.y, ss.dir, ss.moving, ss.task, ss.look, ss.flags, ss.emote, ss.band].map((a) => a.buffer as ArrayBuffer));
  send({ type: 'time', ...engine.time(), speed, actual, weather: engine.weather(), fauna: fs, society: ss, fires: engine.fires() }, transfer);
}

// Fixed timestep: every 100 ms run `speed` ticks (0 = paused).
// High speeds run as many of the asked-for ticks as fit in the slot (wall-clock is only used to
// pace the loop, never inside the sim, so histories stay deterministic). The speed actually
// reached is reported so the label can say so honestly.
const SLOT_MS = 1000 / TICKS_PER_SECOND;
let lastDetail = 0;
let lastNature = 0, doneTicks = 0, rateFrom = 0, actual = 0;
setInterval(() => {
  if (!engine.state || speed === 0) { actual = 0; return; }
  const t0 = performance.now();
  for (let i = 0; i < speed; i++) {
    engine.step();
    doneTicks++;
    if (performance.now() - t0 > SLOT_MS * 0.85) break; // can't keep up: run slower than asked
  }
  const now = performance.now();
  if (now - rateFrom > 1000) { actual = (doneTicks * 1000) / (now - rateFrom) / TICKS_PER_SECOND; doneTicks = 0; rateFrom = now; }
  // plants change slowly; at high speed the main thread repaints them at most every 1.5 s
  if (engine.dayEnded && now - lastNature > 1500) { sendNature(); engine.dayEnded = false; lastNature = now; }
  if (now - lastDetail > 1000) { sendDetail(); lastDetail = now; }
  if (selected && now - lastPerson > 300) { sendPerson(); lastPerson = now; }
  sendTime();
}, SLOT_MS);

self.onmessage = (e: MessageEvent<ToSim>) => {
  const msg = e.data;
  switch (msg.type) {
    case 'generate':
      engine.generate(msg);
      sentPaths = -1; sentTerr = -1; engine.dayEnded = false;
      // Structured clone (~8 MB at 640²) so the worker keeps its own copy.
      send({ type: 'world', world: engine.world! });
      sendNature();
      sendTime();
      sendDetail();
      break;
    case 'setSpeed':
      speed = msg.speed;
      sendTime();
      break;
    case 'setPace':
      if (engine.state) engine.state.society.pace = msg.pace;
      break;
    case 'select':
      selected = msg.uid;
      sendPerson();
      break;
    case 'view':
      break; // the worker sends everything; only the global server trims to the view
  }
};
