# Architecture

## Threads and data flow

```
main thread (render + UI)                     Web Worker (simulation)
──────────────────────────                    ───────────────────────
main.ts ── ToSim ──────────────────────────▶  sim.worker.ts
  generate {seed,size} / setSpeed               owns WorldData + tick
                                                setInterval 100ms → step() × speed
        ◀────────────────────────── FromSim ──
  world {WorldData}  (structured clone, once per map)
  time  {GameTime, speed}  (every interval)
```

- **The contract.** `src/sim/protocol.ts` is the only coupling between the two threads. Add new message types there.
- **The first world snapshot is cloned, not transferred,** so the worker keeps its copy. That's about 1.5 MB at 256².
- **Phase 2 adds per-tick snapshots.** Animal positions and changed vegetation will need small snapshots each tick: transfer typed arrays (`postMessage(msg, { transfer })`), or send only what changed. See `ROADMAP.md`.

## Simulation (`src/sim`)

### `worldgen.ts` pipeline (deterministic from the seed string)

1. **Elevation**
   - Fractal simplex noise (6 octaves).
   - Plus a lift toward the interior and a radial falloff, with domain warp for ragged coasts. This forces ocean at the map edge.
   - **Rank redistribution of land heights:** `h = (rank / landCount)²`, so most land is lowland. Order is preserved, so drainage is unaffected.
2. **Drainage (priority-flood).**
   - Flood inward from all ocean tiles using a min-heap. Each land tile's `flow[i]` points to the neighbour that reached it, which guarantees every land tile drains to the sea.
   - `filled[]` records the depression-filled heights. Tiles where `filled - elevation > 0.015` become **lakes**.
3. **Rivers.**
   - Flow accumulation runs in reverse flood order.
   - `river = 1` where accumulation ≥ the threshold (`max(40, land × 0.006)`), and `2` (big river) where it's ≥ 10× the threshold.
4. **Moisture.** Noise, plus a bonus within 12 tiles of water (BFS distance).
5. **Temperature.** Warmer to the south, colder with altitude, plus broad noise.
6. **Biomes.** Whittaker-style `classify(e, m, t, sea)` in `biomes.ts`. There are 16 biomes, from DeepOcean through Lake.

**`WorldData` fields:**
- Typed arrays: `elevation`, `moisture`, `temperature` (Float32); `biome`, `river` (Uint8); `flow` (Int32)
- Plus `stats`

**Tests** (`tests/worldgen.test.ts`):
- the same seed gives the same map
- different seeds give different maps
- the map border is ocean
- land is 20–60% of the map
- every river drains to the sea
- the biome mix is varied

### `clock.ts`
- 120 ticks/day, 10 days/season, 4 seasons/year.
- `timeFromTick(tick)` → `{ day, season, year, dayProgress }`.

### Catalogs (pure data)
- **`roles.ts`:** 7 roles (villager, gatherer, hunter, farmer, crafter, elder, leader) and 3 eras (Camp, Village, Town).
- **`buildingTypes.ts`:** 22 buildings. Each has an era, category, worker roles, jobs, footprint, housing/storage, cost, build days and `upgradesFrom`. Construction stages 0–3.

## Rendering (`src/render`)

- **Layers:** `worldLayer` (moved by the camera) → `groundLayer` (terrain chunks) + `entities`.
  - `entities` uses `sortableChildren`, with `zIndex` = bottom y in pixels. That's how people walk behind buildings.
  - Farms use `zIndex = -1e6`, because they're flat ground.
- **Terrain** (`terrain.ts`):
  - One canvas texture per 32×32-tile chunk (512×512 px), painted pixel by pixel.
  - **Ground:** grain from clustered 3-tone dithering, dithered blending toward neighbouring biomes within 4 px of a tile edge, and bilinear hillshade.
  - **Details:** rivers (a band through each tile that extends toward connected water), foam where shallows meet land, trees, bushes, rocks, grass tufts and flowers.
  - **Painting** is progressive (`update(budgetMs)` each frame, centre first). `paintAll()` paints everything at once.
  - **`setCleared(mask)`** turns tiles into trodden dirt with no trees and repaints only the affected chunks. The settlement demo uses this, and so will roads, fields and fire later.
- **Camera** (`camera.ts`):
  - Zoom steps are `[0.125 … 6]` and positions round to whole pixels, so pixel art stays crisp.
  - Drag, wheel and WASD.
  - `focus(x, y, zoom)` centres on a point. `fit()` shows the whole island.
- **The page signals readiness.** It sets `document.body.dataset.ready = '1'` once all terrain has painted (or a debug sheet has drawn). Screenshots wait for this.

## Sprites

- **`pixelArt.ts`:** text-grid sprites (one character per pixel, mapped through a palette), `layer()`, `mirror()` → texture.
- **`tribesman.ts`:**
  - A 10×15 px person assembled from parts: head (short or long hair) + body + legs (3 leg poses → a 4-frame walk) + a role prop overlay.
  - 4 directions. Left-facing frames are mirrored copies of right-facing ones.
- **`painter.ts`:** procedural painter (rect, line, ellipse, auto-outline) plus material functions (thatch, logs, daub, plaster, stone, shingle, clay tile, slate, dirt, soil).
- **`buildings.ts`:**
  - Shared shape helpers: `gable()` (walls, door, windows, roof slopes, chimney, stilts, open front) and `roundHut()` (huts and tents).
  - `ART[id] = { rise, draw }`.
  - Construction stages are generated from the finished drawing: stakes → dirt pad and foundation → walls with bare rafters → complete.
  - Farms use the stages as crop growth instead.
  - Textures are cached per `id:stage`.

## Performance notes

- Worldgen at 320² takes about 200 ms in the worker.
- Painting one terrain chunk takes about 10–25 ms. It's spread across frames.
- About 100 chunk textures × 1 MB of GPU memory. Fine on desktop. If it becomes a problem, only paint the chunks near the camera.
