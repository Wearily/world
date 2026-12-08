// The global world: one island that runs forever on a server, watched from browsers at /global/.
// The server owns the world (an Engine, the same one the single-player worker drives), steps it
// on wall-clock time, saves it to disk every few minutes and on shutdown, and sends each browser
// the people and animals in its view.
//
//   npm run server                     # ws://localhost:8787/ws, saves in ./data
// Env: PORT, DATA_DIR (a Railway volume, e.g. /data), SEED, YEAR_SECONDS (3600: an hour a year),
//      CAP (people), SAVE_MINUTES (5), BUILD (defaults to Railway's commit sha).

import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { WebSocketServer, type WebSocket } from 'ws';
import { DAYS_PER_YEAR, TICKS_PER_DAY } from '../src/sim/clock';
import { Engine, SAVE_VERSION, type View } from '../src/sim/engine';
import { DEFAULT_SIZE } from '../src/sim/worldgen';
import { GLOBAL_PROTOCOL, type FromServer, type ToSim } from '../src/sim/protocol';
import { decodeState, encodeState, worldHash } from '../src/sim/save';
import { Store } from './store';

const env = process.env;
const PORT = Number(env.PORT ?? 8787);
const DATA_DIR = env.DATA_DIR ?? (existsSync('/data') ? '/data' : './data');
const SEED = env.SEED ?? 'adrian';
const YEAR_SECONDS = Number(env.YEAR_SECONDS ?? 3600);
const CAP = env.CAP ? Number(env.CAP) : undefined;
const SAVE_MS = Number(env.SAVE_MINUTES ?? 5) * 60_000;
const BUILD = env.BUILD ?? env.RAILWAY_GIT_COMMIT_SHA ?? 'dev';
/** wall-clock ms per tick: an hour a year is 375 ms (the single-player game at 1x is 100) */
const TICK_MS = (YEAR_SECONDS * 1000) / (DAYS_PER_YEAR * TICKS_PER_DAY);

// ── the world ─────────────────────────────────────────────────────────────────
const store = new Store(DATA_DIR);
const engine = new Engine();
const saved = store.load();
if (saved) {
  const meta = store.meta();
  const v = decodeState<{ v: number }>(saved).v;
  // new code changes the world from here on: keep the save as it was first
  if (meta && (meta.build !== BUILD || v !== SAVE_VERSION)) store.backup(v !== SAVE_VERSION ? `migrate-v${v}-to-v${SAVE_VERSION}` : 'new-build');
  engine.load(saved);
  console.log(`loaded the world at day ${Math.floor(engine.tick / TICKS_PER_DAY)} (save v${v}, build ${meta?.build ?? '?'} → ${BUILD})`);
} else {
  console.log(`no save in ${DATA_DIR}: making the island "${SEED}"`);
  engine.generate({ seed: SEED, size: DEFAULT_SIZE, cap: CAP });
}
const world = engine.world!;
const hash = worldHash(world);
/** the island for browsers that cannot make the same one from the seed */
let worldGz: Buffer | null = null;

let saving = false;
async function checkpoint(fast = false) {
  if (saving || !engine.state) return;
  saving = true;
  try {
    const t0 = performance.now();
    const size = await store.save(engine.save(), { build: BUILD, saveVersion: SAVE_VERSION, tick: engine.tick, savedAt: new Date().toISOString(), seed: world.seed }, fast);
    console.log(`saved day ${Math.floor(engine.tick / TICKS_PER_DAY)}: ${(size / 1e6).toFixed(1)} MB in ${Math.round(performance.now() - t0)} ms`);
  } catch (e) { console.error('save failed', e); } finally { saving = false; }
}
if (!saved) void checkpoint();

// ── viewers ───────────────────────────────────────────────────────────────────
interface Viewer { ws: WebSocket; view: View | null; selected: number; terr: number; paths: number; nature: boolean }
const viewers = new Set<Viewer>();
const send = (v: Viewer, msg: FromServer) => { if (v.ws.readyState === v.ws.OPEN && v.ws.bufferedAmount < 4e6) v.ws.send(encodeState(msg)); };

function onMessage(v: Viewer, data: Buffer) {
  let msg: ToSim;
  try { msg = decodeState<ToSim>(new Uint8Array(data)); } catch { return; }
  if (msg.type === 'view') {
    const r = msg.view;
    if ([r.x0, r.y0, r.x1, r.y1].every(Number.isFinite)) v.view = r;
  } else if (msg.type === 'select') {
    v.selected = Number(msg.uid) || 0;
    send(v, { type: 'person', person: engine.person(v.selected) });
  }
  // generate, setSpeed and setPace are the single-player game's: nobody changes the global world
}

// ── the loop: wall-clock paces it, the sim never sees the time ───────────────
let next = performance.now(), lastDetail = 0, lastPerson = 0, lastSave = performance.now();
let behind = 0;
setInterval(() => {
  const now = performance.now();
  let ran = 0;
  while (now >= next && ran < 40) { engine.step(); next += TICK_MS; ran++; }
  if (now - next > 60_000) { behind += Math.round((now - next) / TICK_MS); next = now; } // asleep too long: don't race to catch up
  if (!ran) return;
  const time = engine.time(), weather = engine.weather();
  const nature = engine.dayEnded ? engine.nature() : null;
  engine.dayEnded = false;
  const detailDue = now - lastDetail > 2000, personDue = now - lastPerson > 1000;
  if (detailDue) lastDetail = now;
  if (personDue) lastPerson = now;
  // the detail is the same for everyone; territory and paths go only to whoever lacks the latest
  let plain: ReturnType<Engine['detail']> = null, full: ReturnType<Engine['detail']> = null;
  for (const v of viewers) {
    if (!v.view) continue;
    if (nature || v.nature) { const n = nature ?? engine.nature(); if (n) send(v, { type: 'nature', nature: n }); v.nature = false; }
    send(v, { type: 'time', ...time, speed: 1, actual: 1, weather, fauna: engine.fauna(v.view), society: engine.society(v.view), fires: engine.fires(v.view) });
    if (detailDue) {
      const fresh = v.terr !== engine.territoryVersion || v.paths !== engine.pathVersion;
      const d = fresh ? (full ??= engine.detail(true, true)) : (plain ??= engine.detail(false, false));
      if (d) send(v, { type: 'detail', detail: d });
      v.terr = engine.territoryVersion; v.paths = engine.pathVersion;
    }
    if (personDue && v.selected) send(v, { type: 'person', person: engine.person(v.selected) });
  }
  if (now - lastSave > SAVE_MS) { lastSave = now; void checkpoint(); }
}, Math.min(100, TICK_MS / 2));

// ── http + websocket ──────────────────────────────────────────────────────────
const http = createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  const url = req.url ?? '/';
  if (url.startsWith('/health')) {
    const s = engine.state?.society;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ ok: true, build: BUILD, seed: world.seed, day: Math.floor(engine.tick / TICKS_PER_DAY), year: Math.floor(engine.tick / TICKS_PER_DAY / DAYS_PER_YEAR) + 1, people: s ? s.alive.reduce((a, b) => a + b, 0) : 0, bands: s?.bands.length ?? 0, viewers: viewers.size, behindTicks: behind }));
  } else if (url.startsWith('/world')) {
    worldGz ??= gzipSync(encodeState(world), { level: 6 });
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Encoding', 'gzip');
    res.end(worldGz);
  } else {
    res.statusCode = 404;
    res.end('The global island: connect a browser to /global/ on the game site.');
  }
});
const wss = new WebSocketServer({ server: http, path: '/ws', perMessageDeflate: { threshold: 1024 }, maxPayload: 64 * 1024 });
wss.on('connection', (ws) => {
  const v: Viewer = { ws, view: null, selected: 0, terr: -1, paths: -1, nature: true };
  viewers.add(v);
  ws.on('message', (d) => onMessage(v, d as Buffer));
  ws.on('close', () => viewers.delete(v));
  ws.on('error', () => viewers.delete(v));
  send(v, { type: 'hello', seed: world.seed, size: world.width, worldHash: hash, build: BUILD, protocol: GLOBAL_PROTOCOL, tickMs: TICK_MS, yearSeconds: YEAR_SECONDS });
});
http.listen(PORT, () => console.log(`global island "${world.seed}" on :${PORT} (a year every ${YEAR_SECONDS} s, ${TICK_MS.toFixed(0)} ms a tick), saves in ${DATA_DIR}`));

// Railway sends SIGTERM before a redeploy: save first (fast zip), then go
let stopping = false;
for (const sig of ['SIGTERM', 'SIGINT'] as const) process.on(sig, async () => {
  if (stopping) return;
  stopping = true;
  console.log(`${sig}: saving before exit`);
  while (saving) await new Promise((r) => setTimeout(r, 50));
  await checkpoint(true);
  process.exit(0);
});
