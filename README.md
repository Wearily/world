# Island Sim

2D pixel-art island civilization sim. Vite + TypeScript + PixiJS v8, simulation running in a Web Worker.

**Live:** https://wearily.github.io/world/ (deployed by `.github/workflows/pages.yml` on every push to `main`).

```bash
npm install
npm run dev        # http://localhost:5173  (add ?seed=anything)
npm test           # worldgen invariant tests (Vitest)
npm run build
npm run shot -- "/?seed=adrian" shots/map.png   # headless screenshot (needs dev server running)
```

**Start with `CLAUDE.md`,** then `docs/` (VISION, ARCHITECTURE, ROADMAP, ART-GUIDE, DECISIONS).

## Pick up in Claude Code

1. Unzip, `git init`, `npm install`, and `npx playwright install chromium` (for screenshots).
2. Open the folder in VS Code with Claude Code. `CLAUDE.md` loads automatically.
3. A suggested first prompt:
   > Read CLAUDE.md and docs/ROADMAP.md. We're starting Phase 2 (world and ecology, no humans). Do 2.0 (hide demos, fix straight rivers), then plan 2.1 and 2.2 (seasons, soilWater, vegetation fields with a heatmap overlay). Show me the plan before writing code.

Controls: drag or WASD to pan · mouse wheel to zoom · space to play/pause. No HUD for now; the seed comes from `?seed=`.
Open `/?sprites` for the character sheet and `/?buildings` for the building sheet. The demo settlement is fixed at the Village era.

## Layout

```
src/
  main.ts              Pixi app + input, talks to the worker (no HUD for now)
  sim/                 pure TS, no DOM; safe to run in the worker or in tests
    sim.worker.ts      owns the authoritative state + fixed-tick loop (10 ticks/s × speed)
    protocol.ts        the only contract between the main thread and the worker
    worldgen.ts        elevation → drainage (priority-flood) → rivers/lakes → moisture → biomes
    biomes.ts          biome ids, palettes, Whittaker-style classify()
    clock.ts           tick → day / season / year
    rng.ts             seeded PRNG + hashes (never use Math.random() in the sim)
    roles.ts           tribe roles + eras (Camp / Village / Town)
    buildingTypes.ts   building catalog: era, category, worker roles, footprint, housing/storage, cost, build time, upgrade path
  render/
    terrain.ts         paints pixel-art tiles procedurally, one texture per 32×32-tile chunk
    camera.ts          pan/zoom with integer-friendly zoom steps for crisp pixels
    constants.ts       TILE = 16 px, CHUNK = 32 tiles
    sprites/painter.ts procedural painter + materials (thatch, logs, daub, plaster, stone, shingle, clay tile, slate…)
    sprites/buildings.ts every building's art + auto-generated construction stages, cached textures
    buildingSheet.ts   ?buildings debug page
    settlementDemo.ts  DEMO ONLY: lays out a Camp / Village / Town around the tribe
    sprites/pixelArt.ts  string-grid → texture toolkit ('.' = transparent, chars map to a palette)
    sprites/tribesman.ts tribe member: 10×15 px, head/body/legs/prop parts, 4 dirs × 4 walk frames
    spriteSheet.ts     ?sprites debug page: every role/direction/frame + a random crowd
    tribeDemo.ts       DEMO ONLY: 20 wanderers on the main thread; delete once the sim moves people
tests/worldgen.test.ts determinism, ocean border, land %, every river drains to the sea
```

## Rules

- **The sim never imports Pixi or the DOM.** The renderer only reads snapshots.
- **Determinism:** the same seed + the same inputs give the same history. All randomness goes through `rng.ts`.
- **New systems** go in `step()` in `sim.worker.ts`, in a fixed order.
- **Tests:** add an invariant test whenever a system adds a conserved quantity (food, population).

## Next steps

1. Plants as per-tile density grids (grow, spread, get eaten); seasons change growth rates.
2. Animals: simple agents with hunger and fear; predator/prey.
3. ~10 humans with needs (utility AI) and a visible thought log; click to inspect.
4. Gathering, building, farms; foot-traffic paths that turn into roads.
5. Relationships, then factions, then leaders.
6. Discoveries and a tech tree.
7. Simulation level of detail for distant settlements.

Terrain is painted at 16 px per tile on a 320×320 map, so a person is about one tile tall. Terrain textures use about 100 MB of GPU memory at this size; if that becomes a problem, only paint the chunks near the camera.

## Sprites

The sprites are drawn in code: each one is a list of strings where every character is a pixel, mapped through a palette. A tribe member is built from parts (head + body + legs + role prop), so one set of drawings covers every combination of 4 skin tones, 5 hair colors, 2 hair styles and 5 roles: villager, gatherer (basket), hunter (spear), elder (gray hair, beard, staff) and leader (feathers, bone necklace). The left-facing frames are mirrored copies of the right-facing ones. To add a role, add a tunic color and a case in `prop()`.

## Buildings

There are 22 building types across three eras, and each has a category, the roles that work there, a footprint in tiles, and cost / build time / capacity:
- **Camp:** tent, campfire, drying rack, knapping spot, totem
- **Village:** round hut, longhouse, granary, farm plot, workshop, shrine, well, palisade, watchtower
- **Town:** timber house, town hall, warehouse, smithy, temple, market stall, stone wall, stone tower

Each later-era building can record which earlier building it replaces (`upgradesFrom`), so the tribe can rebuild as it advances.

The art is in `sprites/buildings.ts`. Each sprite is its footprint × 16 px wide and its footprint × 16 px + `rise` tall, drawn in the same 3/4 top-down view as the people. Shared shape helpers (`gable`, `roundHut`) take a wall material and a roof material, so a new building is usually a few lines.

**Construction stages** (Planned → Foundation → Frame → Complete) are generated automatically from the finished drawing. Farm plots use the same four stages as crop growth instead: Tilled → Sprouts → Growing → Ripe.

## Known issues

- In flat areas some rivers run in straight lines, because the drainage pass breaks ties in a fixed order. Fix: add tiny seeded jitter to the elevation before the drainage pass.
- Demo walkers move in straight lines and can walk through buildings, so they can cut across rivers or rocky ground. That's fine until real pathfinding exists.
- Low ground next to inland lakes gets classified as beach.
