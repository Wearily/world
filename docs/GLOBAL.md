# The global island

One island that runs forever on a server. Visitors open the site and watch it (an aquarium: watch only for now).

## Shape

```
 browser                                   Railway project
 ┌──────────────────────┐   GET /, /assets  ┌──────────────────────────────┐      ┌──────────┐
 │ global/index.html    │ ◀──────────────── │ world-server (Dockerfile)    │ ───▶ │ Postgres │
 │ same renderer + HUD  │   wss /ws         │  server/index.ts: the loop   │      │ snapshots│
 │ island made from seed│ ◀── snapshots ─── │  Engine (src/sim/engine.ts)  │      └──────────┘
 │ no speed, no pause   │ ── view, select ▶ │  site from dist/ (static.ts) │
 └──────────────────────┘                   └──────────────────────────────┘
```

- **One service** runs the world and serves the site: `/` is the live island, `/play/` the single-player game, `/health` and `/world` for tools. GitHub Pages (world.akayvan.com) still hosts the same build as a static copy; its `/global/` connects to this server (`GLOBAL_SERVER`).
- **Engine** (`src/sim/engine.ts`): the world, `step()`, snapshots, `save()`/`load()`. The browser worker (`sim.worker.ts`) and the server both drive one.
- **Time:** a year an hour (`YEAR_SECONDS=3600`): 375 ms a tick, a day is 90 s. People move at about a quarter of single-player 1x speed.
- **Messages:** the same `FromSim` shapes as the worker, plus `hello` (seed, world hash, build, pace). Binary, with the save codec (`src/sim/save.ts`), deflated by the socket.
  - People and animals only in the viewer's view (`view` message, plus a margin); camps, panels and nature go to everyone.
  - The browser makes the island from the seed in a worker and checks its hash; if it differs it downloads `/world`.
  - If the server's build differs from the page's, the page reloads (at most every 10 minutes).
  - The page connects to the server it came from, unless the build sets `VITE_GLOBAL_SERVER` (Pages) or the URL has `?server=`.

## Saves

- **Postgres** (`server/db.ts`, when `DATABASE_URL` is set): one row per save in `snapshots` (the codec's bytes, gzipped, ~12 MB, in a bytea). The sim state is never split into rows: the codec gives an exact resume and the migrations already handle old saves. Rows for things the site will query (chronicle, annals) can come later beside it.
  - Every 5 minutes and on SIGTERM. Kept: the last 12, the newest of each of the last 14 days, and the last 20 backups (~0.5 GB at most).
  - **Backups:** before a new build or a migration first runs on the world, the save it loaded is marked `backup` (note says why) instead of copied.
  - **One server per world:** a Postgres advisory lock. A new deploy starts, answers `/health` ("waiting for the previous server"), Railway stops the old one, which saves and lets go, and the new one loads that save. Nothing is lost between deploys.
  - **First run on a database:** if `snapshots` is empty and `DATA_DIR` holds a save (the old volume), it is imported (`kind = import`) and the island goes on from there.
  - A damaged latest save falls back to the one before; if none reads, the server stops rather than make a new island over it.
- **Files** (`server/store.ts`, no `DATABASE_URL`): `DATA_DIR/world.bin.gz`, the last 3 kept, backups in `DATA_DIR/backups/` (the last 20). For local runs.

To go back to a backup, insert a copy of the backup's row as the newest (`insert into snapshots (world, kind, note, tick, save_version, build, seed, bytes, data) select world, 'auto', 'restored', tick, save_version, build, seed, bytes, data from snapshots where id = <id>`) and restart the service.

## Keeping it in step with the game

The live island is always a save from an older build. Every content change must load it:

1. **New fields** on saved state (Society, Band, Camp, Fauna, Ecology…): read them with a default in code (`b.x ?? 0`), or bump `SAVE_VERSION` in `engine.ts` and add a migration that fills them.
2. **Bumped `SAVE_VERSION`:** run `node --import ./scripts/ts-hook.mjs scripts/fixture.ts` to add `tests/fixtures/save-v<N>.bin.gz`. Keep the old fixtures: `tests/save.test.ts` loads every one with the current code.
3. **Anything kept outside saved state** (module-level `let`s that last beyond a tick) must be rebuilt in `Engine.load`. `npm run resume -- <seed> <years> <days>` checks a long run resumes exactly in a fresh process.
4. History after a deploy differs from what the old code would have done. That is expected: the backup is the way back.

## Running it

```bash
npm run build && npm run server     # http://localhost:8787 (the live island; /play/ the game), saves in ./data
DATABASE_URL=postgres://… npm run server   # saves to Postgres instead
npm run dev                         # http://localhost:5173/global/ connects to the local server (?server=ws://host:port for another)
TEST_DATABASE_URL=postgres://… npx vitest run tests/server.test.ts   # the Postgres store's tests (skipped without it)
```

Env: `PORT`, `DATABASE_URL`, `WORLD` (the world's name in the database: `global`), `DATA_DIR`, `SEED`, `YEAR_SECONDS`, `CAP`, `SAVE_MINUTES`, `SITE_DIR` (`dist`), `BUILD` (default: Railway's commit sha).

## Railway setup (once)

1. New project → Deploy from GitHub repo `Wearily/world`, branch `main`. It builds the `Dockerfile` (`railway.json`): the site, then the server.
2. **+ New → Database → PostgreSQL.** In the world service's Variables add `DATABASE_URL = ${{Postgres.DATABASE_URL}}` (the private URL: no SSL needed, no egress cost).
3. Variables: `SEED=<the curated seed>`. Optional: `YEAR_SECONDS`, `CAP`.
4. Settings → Networking → Generate domain (or add a custom domain, e.g. `live.akayvan.com`, with the CNAME it shows). That URL is the site: the live island at `/`.
5. Optional, to keep world.akayvan.com/global/ working from Pages: GitHub → Settings → Secrets and variables → Actions → Variables → `GLOBAL_SERVER = wss://<that domain>`, and re-run the Pages deploy.
6. Health: `https://<domain>/health` (state, store, day, year, people, viewers).

**Moving an existing volume world into Postgres:** keep the volume mounted at `/data` for one deploy with `DATABASE_URL` set; the log says `db: imported the world from /data`. Then remove the volume (a service with a volume can't overlap deploys, so without it deploys have no gap).

Changing `SEED` later does nothing while a save exists. To start a new island: `delete from snapshots where world = 'global' and kind = 'auto'` (backups stay) or set `WORLD` to a new name.
