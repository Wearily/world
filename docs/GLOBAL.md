# The global island

One island that runs forever on a server, watched from browsers at https://world.akayvan.com/global/ (an aquarium: watch only for now).

## Shape

```
 browsers (/global/)                     server (Railway, server/index.ts)
 same renderer and HUD  ◀── snapshots ── Engine (src/sim/engine.ts): the same sim the
 island made from seed  ── view, select ─▶   single-player worker drives, stepped on wall clock
 no speed, no pause                       saves to a volume every 5 min and on SIGTERM
```

- **Engine** (`src/sim/engine.ts`): the world, `step()`, snapshots, `save()`/`load()`. The worker (`sim.worker.ts`) and the server both drive one.
- **Time:** a year an hour (`YEAR_SECONDS=3600`): 375 ms a tick, a day is 90 s. People move at about a quarter of single-player 1x speed.
- **Messages:** the same `FromSim` shapes as the worker, plus `hello` (seed, world hash, build, pace). Binary, with the save codec (`src/sim/save.ts`), deflated by the socket.
  - People and animals only in the viewer's view (`view` message, plus a margin); camps, panels and nature go to everyone.
  - The browser makes the island from the seed in a worker and checks its hash; if it differs it downloads `/world`.
  - If the server's build differs from the page's, the page reloads (at most every 10 minutes).
- **Saves** (`server/store.ts`): `DATA_DIR/world.bin.gz` (~10 MB), the last 3 kept. Before a new build or a migration touches the world, the save is copied to `DATA_DIR/backups/` (the last 20).

## Keeping it in step with the game

The live island is always a save from an older build. Every content change must load it:

1. **New fields** on saved state (Society, Band, Camp, Fauna, Ecology…): read them with a default in code (`b.x ?? 0`), or bump `SAVE_VERSION` in `engine.ts` and add a migration that fills them.
2. **Bumped `SAVE_VERSION`:** run `node --import ./scripts/ts-hook.mjs scripts/fixture.ts` to add `tests/fixtures/save-v<N>.bin.gz`. Keep the old fixtures: `tests/save.test.ts` loads every one with the current code.
3. **Anything kept outside saved state** (module-level `let`s that last beyond a tick) must be rebuilt in `Engine.load`. `npm run resume -- <seed> <years> <days>` checks a long run resumes exactly in a fresh process.
4. History after a deploy differs from what the old code would have done. That is expected: the backup is the way back.

## Running it

```bash
npm run server                      # ws://localhost:8787, saves in ./data
npm run dev                         # then http://localhost:5173/global/ (?server=ws://host:port to point elsewhere)
```

Env: `PORT`, `DATA_DIR`, `SEED`, `YEAR_SECONDS`, `CAP`, `SAVE_MINUTES`, `BUILD` (default: Railway's commit sha).

## Railway setup (once)

1. New project → Deploy from GitHub repo `Wearily/world`, branch `main`. It builds the `Dockerfile` (`railway.json`).
2. Add a **volume** mounted at `/data`.
3. Variables: `SEED=<the curated seed>`. Optional: `YEAR_SECONDS`, `CAP`.
4. Settings → Networking → Generate domain. Then in GitHub: Settings → Secrets and variables → Actions → Variables → `GLOBAL_SERVER = wss://<that domain>`, and re-run the Pages deploy.
5. Health: `https://<domain>/health` (day, year, people, viewers).

Changing `SEED` later does nothing while a save exists: delete `/data/world*.bin.gz` (the backups stay) to start a new island.
