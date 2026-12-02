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
- **The first world snapshot is cloned, not transferred,** so the worker keeps its copy. That's about 8 MB at 640².
- **Phase 2 adds per-tick snapshots.** Animal positions and changed vegetation will need small snapshots each tick: transfer typed arrays (`postMessage(msg, { transfer })`), or send only what changed. See `ROADMAP.md`.

## Simulation (`src/sim`)

### `worldgen.ts` pipeline (deterministic from the seed string)

Feature sizes are in tiles. Default map: 640×640, ~40% land.

1. **Shape.** A main body plus 3–5 seeded lobes (soft union → peninsulas, bays), domain-warped; islets offshore.
2. **Elevation.** Shape (saturating inland, plus a gentle dome for drainage) + rolling hills (fbm) + ridged mountain belts (ridged noise masked by a low-frequency "range" field).
   - Sea level is a percentile, so land is always ~40%.
   - **Rank redistribution of land heights:** `h = rank^2.4` — mostly lowland, rare peaks. Order is preserved.
   - Ocean depth from a blurred land mask (smooth shelves) plus raw depth.
3. **Drainage (priority-flood)** on the raw heights (same flow directions as after ranking, but depression depths are comparable everywhere).
   - Ties on flats are broken by smooth noise, so rivers meander instead of running straight.
   - Filled depressions deeper than `LAKE_DEPTH` become **lakes**.
4. **Rain.** A seeded prevailing wind carries humidity in from the sea, marching along the wind's dominant axis. Rising ground squeezes rain out; air that crossed a range is dry → rain shadows. Blurred, ±35% regional noise, normalised by the median.
5. **Rivers.** Rain-weighted flow accumulation (capped per tile): stream / river / big river at 450 / 3000 / 12000.
6. **Moisture** = rain percentile among land tiles (+ per-seed aridity, + riparian bonus within 6 tiles of fresh water, + noise).
7. **Temperature** = per-seed climate base + latitude (north cold) − altitude lapse + noise, moderated near the coast.
8. **Biomes.** `classifyLand` / `classifyOcean` in `biomes.ts` (27 biomes: special terrain first — ice, rock, alpine, coast, wetlands — then Whittaker t × m). A majority filter removes single-tile speckle.

**`WorldData` fields:**
- Typed arrays: `elevation`, `moisture`, `temperature` (Float32); `biome`, `river` (0–3), `coast` (distance to ocean) (Uint8); `flow` (Int32)
- `windAngle`, `stats` (land fraction, river/lake tiles, gen time, per-biome counts)

**Tuning:** `npm run worldmap -- <seed> [out.png]` renders 1 px/tile and prints biome shares.

**Tests** (`tests/worldgen.test.ts`): determinism, ocean border, land ~40%, fields finite and in range, sea level matches ocean biomes, every river drains to the sea, lakes < 8% of land, ≥ 13 land biomes and none over 25%, no inland beaches.

### `clock.ts`
- 240 ticks/day (24 s at 1×; `DAY_SCALE` = 2 against the original 120), 10 days/season, 4 seasons/year (a year is 16 minutes at 1×). Per-tick work and chances in the band sim scale by 1/DAY_SCALE; walking is per second.
- `timeFromTick(tick)` → `{ day, season, year, dayProgress, yearPhase }`; `seasonTemp(phase)` (±0.2, peak mid-summer), `dailyTemp`.

### `climate.ts` (weather)
- A grid of 16×16-tile cells (40×40 on the default map): `cloud`, `rain` (now) and `rainDay` (EMA over a day).
- 3D noise sampled in a frame moving with the wind (which wobbles ±25° around the prevailing direction): fronts sweep across the island.
- Rain bias = cell climatology (worldgen moisture) + season (wetter spring/autumn) + a slow multi-year anomaly (droughts, wet spells).

### `ecology.ts` (plants as fields)
- Per tile: `soil` water, `snow`, `grass`/`shrub`/`trees` cover, `berries`, `vigor` (today's growth multiplier). Capacities per biome (`BIOME_CAPACITY`), ±15% per tile.
- Each land tile updates once per in-game day (exactly `height` rows per day, a slice per tick).
- Daily: snow falls below freezing and melts into the soil; soil gains rain, loses evaporation and plant uptake, stays damp beside rivers/lakes; vigor = temperature window (dormant below ~0.25) × water × no snow; logistic growth to capacity × vigor, trees shade grass, spread from greener neighbours, drought/frost stress; berries ripen in late summer–autumn.
- `graze(eco, i, kind, amount)` is the hook for animals.
- Cost: ~0.35 ms per tick on 640².
- **Tests** (`tests/ecology.test.ts`): determinism, one pass per day, fields in range and zero on water, seasons (vigor, snow, berries), stability over 3 years, grazing and regrowth.

### `species.ts` + `fauna.ts` (animals)
- **Catalog:** 23 species (rabbit, hare, marmot, tortoise, capybara, deer, elk, reindeer, bison, horse, antelope, goat, tapir, boar, monkey, bear, fox, lynx, wolf, lion, jaguar, snow leopard, crocodile). Habitat per biome and temperature, diet (`eats`) and `prey`, mass, walk/run speed, stamina, sight, group size, litter, gestation, breeding window, maturity, lifespan, metabolism, thirst, active hours, hibernation, defence, kill chance, fishing, scavenging.
- **Cast per island** (`chooseCast`): species with enough weighted habitat (> 0.6% of land) are eligible; a seeded ~80% of plant eaters (at least 3), then ~75% of hunters whose prey is present.
- **State (struct-of-arrays):** position, target, age, lifespan, energy, thirst, stamina, state + timer, target, herd, pregnancy, facing, animation hint; free list; `uid` for the renderer.
- **Each tick:** rebuild a spatial hash (8×8-tile cells); herd centroids every 10 ticks; carcasses rot. Per animal: physiology (energy burn ×2 running, more in the cold for non-hardy species, much less hibernating; thirst eased by damp forage), death (starved, thirst, age), a decision every 4 ticks, then the action.
- **Decisions (priority):** flee the nearest visible predator (stalking hunters are only noticed close up; grazing/drowsy animals notice less) → hibernate / sleep outside active hours (unless hungry) → drink (fresh-water flow field; skips very far water unless desperate) → carrion → hunt (stalk briskly, creep, burst sprint; packs and lions take bigger prey) or track toward prey up to 40 tiles → graze/browse (grazing walk across neighbouring tiles; eats the ecology fields) → mate in season (solitary species find the nearest ready partner anywhere) → rest / wander with the herd toward good habitat.
- **Feeding:** daily intake ∝ mass^0.75. Physiology runs at `METABOLISM_SCALE` 0.35 because days are short next to walking distance (a hungry animal has about a week).
- **Carcasses:** kills and deaths leave meat that rots over ~6 days; killers, their pack and scavengers eat from it.
- **Migrants:** each season, a species down to < 3 animals gets 4 migrants on good habitat (small populations die out by chance).
- **Cost:** ~1–2 ms per tick with ~2–3k animals.
- **Tests** (`tests/fauna.test.ts`): determinism, sensible casts (≥ 3 plant eaters, hunters have prey), casts differ between islands, finite positions and needs in range, animals on walkable ground, bounded populations, most of the cast alive after 2 years, births and kills happen, migrants restore a lost species.

### Snapshots
- `time` (every 100 ms): GameTime, speed, the weather grid, the season temperature offset, and every live animal (uid, position, species, animation, facing, sex/young flags) plus carcass positions (transferred).
- `nature` (once per day): ecology fields quantised to bytes, transferred. `?day=N` fast-forwards N days at generation.

### Catalogs (pure data)
- **`roles.ts`:** 7 roles (villager, gatherer, hunter, farmer, crafter, elder, leader) and 3 eras (Camp, Village, Town).
- **`buildingTypes.ts`:** 22 buildings. Each has an era, category, worker roles, jobs, footprint, housing/storage, cost, build days and `upgradesFrom`. Construction stages 0–3.

## Rendering (`src/render`)

- **Layers:** `worldLayer` (moved by the camera) → `groundLayer` (terrain chunks) + `entities`.
  - `entities` uses `sortableChildren`, with `zIndex` = bottom y in pixels. That's how people walk behind buildings.
  - Farms use `zIndex = -1e6`, because they're flat ground.
- **Terrain** (`terrain.ts`, art in `terrainArt.ts`):
  - **Overview:** one texture at 4 px per tile for the whole map, painted once (~1 s). Shown alone below zoom 0.5 and underneath detail as a fallback.
  - **Detail:** a 512×512 canvas per 32×32-tile chunk, painted only for chunks in view at zoom ≥ 0.5, centre first, within a per-frame budget. At most 64 are kept; least recently seen are dropped. `setView()` each frame, `invalidate(chunks)` to repaint.
  - **Shores:** per-pixel "landness" interpolated between tile centres plus noise → rounded, wiggly coasts and lake shores; foam on the sea, wet sand / damp earth on land.
  - **Rivers:** each river tile draws quadratic curves from its inflow edges to its outflow edge through a jittered centre, widening downstream, with darker banks and a short run into the lake or sea at the mouth.
  - **Biome borders:** the biome lookup is domain-warped (two scales), skipped where the 5×5 neighbourhood is uniform.
  - **Ground:** 3-tone grain, bilinear hillshade, broad tone patches, and per-biome textures (strata, ripples, pools, faceted rock, heather, lichen, coral).
  - **Plants:** per-biome weighted sprite lists, candidate spots jittered across tile edges, thinned by a clumping noise into groves and clearings, soft shadows, drawn back to front.
  - **`setCleared(mask)`** turns tiles into trodden dirt with no plants (used by the settlement demo; later roads, fields, fire).
- **Nature on the map** (`terrain.setNature`): ground browns with low vigor (drought, winter), grazed grass shows dirt, snow cover in patches, lakes freeze when cold, leaf litter under deciduous trees. Plants are drawn in proportion to their cover; deciduous trees turn (colder first), go bare and bud; conifers carry snow; berry bushes fruit only with berries. Each chunk stores a coarse signature (mean vigor, snow, cover, leaf stage, ice); only chunks that changed visibly are repainted, swapped in place. The overview refreshes in the background and uploads once.
- **Atmosphere** (`atmosphere.ts`): cloud shadows (and white cloud tops when zoomed out) from the weather grid, upsampled with noise; rain streaks or snowflakes spawned only where it rains in view; a night tint and warm dawn/dusk, darker under storms.
- **Heatmaps** (`heatmap.ts`, V key): grass, shrub, trees, soil, snow, vigor, berries.
- **Animals** (`animals.ts`): a sprite per live animal, interpolated between snapshots, culled to the view, shown at zoom ≥ 0.5; walk/run cycles, eat and sleep poses, mirrored when facing left; carcass marks. Art from `sprites/animals.ts`: one procedural quadruped generator driven by a body plan per species (torso, legs, neck, head, snout, ears, tail, horns/antlers, mane, hump, beard, tusks, coat pattern), plus tortoise and crocodile shapes; male/female/young variants.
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

- Worldgen at 640² takes ~1.3 s in the worker.
- The overview paints in ~1 s; a detail chunk in ~50 ms (one per frame budget). Moving chunk painting to a worker (OffscreenCanvas) would remove the hitch.
- GPU: overview ~26 MB + up to 64 detail chunks × 1 MB.
