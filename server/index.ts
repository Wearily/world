// The global world: one island that runs forever on a server, watched from browsers.
// The server owns the world (an Engine, the same one the single-player worker drives), steps it
// on wall-clock time, saves it every few minutes and on shutdown (to Postgres, or to disk without
// one), sends each browser the people and animals in its view, and serves the site itself
// (dist/: the live island at /, the single-player game at /play/).
//
//   npm run server                     # http://localhost:8787 (after npm run build), ws at /ws
// Env: PORT, DATABASE_URL (Postgres; without it saves go to DATA_DIR), DATA_DIR (./data, or a
//      Railway volume), WORLD (the world's name in the database: global), SEED, YEAR_SECONDS (3600:
//      an hour a year), CAP (people), SAVE_MINUTES (5), SITE_DIR (dist), BUILD (Railway's commit sha).

import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { WebSocketServer, type WebSocket } from 'ws';
import { DAYS_PER_YEAR, TICKS_PER_DAY } from '../src/sim/clock';
import { Engine, SAVE_VERSION, type View } from '../src/sim/engine';
import { DEFAULT_SIZE } from '../src/sim/worldgen';
import { GLOBAL_PROTOCOL, type FromServer, type ToSim } from '../src/sim/protocol';
import { decodeState, encodeState, worldHash } from '../src/sim/save';
import { FileStore, readSaveFile, type WorldStore } from './store';
import { PgStore } from './db';
import { siteHandler } from './static';

const env = process.env;
const PORT = Number(env.PORT ?? 8787);
const DATA_DIR = env.DATA_DIR ?? (existsSync('/data') ? '/data' : './data');
const DATABASE_URL = env.DATABASE_URL;
const SITE_DIR = env.SITE_DIR ?? 'dist';
const SEED = env.SEED ?? 'adrian';
const YEAR_SECONDS = Number(env.YEAR_SECONDS ?? 3600);
const CAP = env.CAP ? Number(env.CAP) : undefined;
const SAVE_MS = Number(env.SAVE_MINUTES ?? 5) * 60_000;
const BUILD = env.BUILD ?? env.RAILWAY_GIT_COMMIT_SHA ?? 'dev';
/** wall-clock ms per tick: an hour a year is 375 ms (the single-player game at 1x is 100) */
const TICK_MS = (YEAR_SECONDS * 1000) / (DAYS_PER_YEAR * TICKS_PER_DAY);

// ── the world: opened once the store answers (and, with Postgres, once no other server runs it) ──
const engine = new Engine();
let store: WorldStore | null = null;
let state: 'starting' | 'waiting for the previous server' | 'running' = 'starting';
let hash = '';
/** the island for browsers that cannot make the same one from the seed */
let worldGz: Buffer | null = null;

async function openStore(): Promise<WorldStore> {
  if (!DATABASE_URL) return new FileStore(DATA_DIR);
  const db = new PgStore({ url: DATABASE_URL, world: env.WORLD });
  await db.migrate();
  await db.lock(() => { state = 'waiting for the previous server'; console.log('db: another server runs the world; waiting for it to save and stop'); });
  // the first time on a database: bring over the world a volume kept
  if (!(await db.count())) {
    const old = readSaveFile(DATA_DIR);
    if (old) {
      const v = decodeState<{ v: number }>(new Uint8Array(gunzipSync(old.gz))).v;
      await db.insert(old.gz, old.meta ?? { build: 'volume', saveVersion: v, tick: 0, savedAt: new Date().toISOString(), seed: SEED }, 'import', `from ${DATA_DIR}`);
      console.log(`db: imported the world from ${DATA_DIR} (${(old.gz.length / 1e6).toFixed(1)} MB)`);
    }
  }
  return db;
}

async function openWorld() {
  for (let i = 1; ; i++) {
    try { store = await openStore(); break; } catch (e) {
      console.error(`store: can't open (${(e as Error).message}); try ${i}`);
      if (i >= 10) throw e;
      await new Promise((r) => setTimeout(r, Math.min(30_000, 2000 * i)));
    }
  }
  const saved = await store.load(); // throws rather than return null over a damaged world
  if (saved) {
    const meta = await store.meta();
    const v = decodeState<{ v: number }>(saved).v;
    // new code changes the world from here on: keep the save as it was first
    if (meta && (meta.build !== BUILD || v !== SAVE_VERSION)) await store.backup(v !== SAVE_VERSION ? `migrate-v${v}-to-v${SAVE_VERSION}` : 'new-build');
    engine.load(saved);
    console.log(`loaded the world at day ${Math.floor(engine.tick / TICKS_PER_DAY)} from ${store.kind} (save v${v}, build ${meta?.build ?? '?'} → ${BUILD})`);
  } else {
    console.log(`no save in ${store.kind}: making the island "${SEED}"`);
    engine.generate({ seed: SEED, size: DEFAULT_SIZE, cap: CAP });
  }
  hash = worldHash(engine.world!);
  state = 'running';
  if (!saved) await checkpoint();
  startLoop();
  console.log(`global island "${engine.world!.seed}" running (a year every ${YEAR_SECONDS} s, ${TICK_MS.toFixed(0)} ms a tick), saves to ${store.kind}`);
}

let saving = false;
async function checkpoint(fast = false) {
  if (saving || !engine.state || !store || state !== 'running') return;
  saving = true;
  try {
    const t0 = performance.now();
    const size = await store.save(engine.save(), { build: BUILD, saveVersion: SAVE_VERSION, tick: engine.tick, savedAt: new Date().toISOString(), seed: engine.world!.seed }, fast);
    console.log(`saved day ${Math.floor(engine.tick / TICKS_PER_DAY)}: ${(size / 1e6).toFixed(1)} MB in ${Math.round(performance.now() - t0)} ms`);
  } catch (e) { console.error('save failed', e); } finally { saving = false; }
}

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
function startLoop() {
next = performance.now(); lastSave = performance.now();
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
}

// ── http + websocket ──────────────────────────────────────────────────────────
const site = siteHandler(SITE_DIR);
const http = createServer((req, res) => {
  const url = req.url ?? '/';
  if (url.startsWith('/health')) {
    // 200 while waiting too: Railway stops the old server only once this one answers
    const s = state === 'running' ? engine.state?.society : null;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.end(JSON.stringify({ ok: true, state, store: store?.kind ?? null, build: BUILD, seed: engine.world?.seed ?? SEED, day: Math.floor(engine.tick / TICKS_PER_DAY), year: Math.floor(engine.tick / TICKS_PER_DAY / DAYS_PER_YEAR) + 1, people: s ? s.alive.reduce((a, b) => a + b, 0) : 0, bands: s?.bands.length ?? 0, viewers: viewers.size, behindTicks: behind }));
  } else if (url.startsWith('/world')) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    if (state !== 'running') { res.statusCode = 503; res.end(); return; }
    worldGz ??= gzipSync(encodeState(engine.world!), { level: 6 });
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Encoding', 'gzip');
    res.end(worldGz);
  } else if (!site?.(req, res)) {
    res.statusCode = 404;
    res.end(site ? 'Not found.' : 'The global island. No site build here (npm run build): connect a browser to /global/ on the game site.');
  }
});
const wss = new WebSocketServer({ server: http, path: '/ws', perMessageDeflate: { threshold: 1024 }, maxPayload: 64 * 1024 });
wss.on('connection', (ws) => {
  if (state !== 'running') { ws.close(1013, 'starting'); return; } // the page retries
  const v: Viewer = { ws, view: null, selected: 0, terr: -1, paths: -1, nature: true };
  viewers.add(v);
  ws.on('message', (d) => onMessage(v, d as Buffer));
  ws.on('close', () => viewers.delete(v));
  ws.on('error', () => viewers.delete(v));
  send(v, { type: 'hello', seed: engine.world!.seed, size: engine.world!.width, worldHash: hash, build: BUILD, protocol: GLOBAL_PROTOCOL, tickMs: TICK_MS, yearSeconds: YEAR_SECONDS });
});
http.listen(PORT, () => console.log(`listening on :${PORT}${site ? `, serving the site from ${SITE_DIR}` : ''}`));
openWorld().catch((e) => { console.error('could not open the world', e); process.exit(1); });

// Railway sends SIGTERM before a redeploy: save first (fast zip), then go
let stopping = false;
for (const sig of ['SIGTERM', 'SIGINT'] as const) process.on(sig, async () => {
  if (stopping) return;
  stopping = true;
  console.log(`${sig}: saving before exit`);
  while (saving) await new Promise((r) => setTimeout(r, 50));
  await checkpoint(true);
  await store?.close().catch(() => {});
  process.exit(0);
});
