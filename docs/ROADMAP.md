# Roadmap

## Phase 0: foundation ✅
- Vite + TS + Pixi app, sim running in a Worker, fixed tick, speed controls, seeded worldgen with tests.

## Phase 1: world and art baseline ✅
- **Island:** priority-flood rivers and lakes, 16 biomes, 16 px tiles, 320² map, progressive chunk painting, hillshade, biome edge blending.
- **People:** sprites with 7 roles × 4 directions × 4 walk frames.
- **Buildings:** a catalog of 22 types across 3 eras, art drawn in code, construction stages, farm growth.
- **Debug pages:** `?sprites`, `?buildings`. Throwaway demos of a tribe and a settlement on the map.

## Phase 2: world and ecology, no humans ⬅ CURRENT

**Done so far (2026-12-01):** animals (see 2.3/2.4), weather/seasons/vegetation (2.1/2.2/2.5), and before that 2.0, plus worldgen v2 (640² map, tile-scale features, wind + rain shadows, 27 biomes, meandering rivers) and an LOD terrain renderer (overview + in-view detail chunks, organic shores and biome borders, curved rivers, per-biome plants and ground textures).

**Goal:** the island is alive with no people on it. Plants grow and spread with the seasons, weather moves across the map, animals eat, flee, hunt, breed and die, and the food chain stays stable on its own for many in-game years.

### 2.0 Prep ✅
- **Hide the demos.** Add a `?humans=0` default (or a HUD toggle) that hides `TribeDemo` and `SettlementDemo`. Keep the code for later.
- **Fix the straight rivers** (known issue): add seeded jitter (±1e-4) to elevation before the drainage pass.

### 2.1 Seasons and climate (global) ✅
- **Season curve:** `seasonTemp(tick)` is a smooth sine over the year, plus a daily cycle. Each tile's temperature = base `temperature[i]` + the season offset.
- **Growth multiplier per season:** spring high, summer high (low if it's dry), autumn medium, winter ~0. Snow cover in winter applies to cold tiles only.
- **Weather field:**
  - A coarse grid (e.g. 40×40 cells over the map) for rain, cloud and wind, from 3D noise (x, y, time) drifting with the wind direction. It's cheap and looks like moving fronts.
  - It produces per-tile `rainfall` this tick, plus regional events: storm, drought, cold snap.
- **New sim state:** `soilWater: Float32Array` per tile. Rain raises it; evaporation (by temperature) and plant use lower it. Neighbouring water tiles keep it high.

### 2.2 Vegetation (fields, not entities) ✅ (fertility not yet)
Per-tile `Float32Array`s, all 0..1:
- **`grass`:** fast, eaten by grazers.
- **`shrub`:** berries and browse. Fruits seasonally into a separate `berries` field.
- **`trees`:** slow growth. Drops `seeds` to neighbours. Gives wood later.

How the fields behave:
- **Capacity per biome:** e.g. Forest has high tree capacity, Grassland high grass, Desert almost none.
- **Growth:** logistic, `dG = r · G · (1 − G / K) · growthMult(season, soilWater, temp)`.
- **Spread:** a little growth leaks to neighbouring tiles each day, so bare ground recovers.
- **Update cadence:** these fields don't need to update every tick. Update a rolling slice of rows each tick so the whole map refreshes about once per in-game day.
- **Nutrients (optional, closes the loop):** dead animals and dropped leaves raise `fertility`; growth multiplies by it.

### 2.3 Animals (entities, struct-of-arrays) ✅ first pass (23 species; fish and birds not yet)
- **Species catalog** (`src/sim/species.ts`, pure data). Starting set:

| Species | Diet | Biomes | Notes |
|---|---|---|---|
| Rabbit | grass | grassland, shrub, forest edge | fast breeding, flees everything |
| Deer | grass + shrub | forest, grassland | herds |
| Boar | omnivore (berries, roots, carrion) | forest, marsh | fights back |
| Wolf | carnivore (rabbit, deer) | forest, taiga, tundra | packs |
| Bear | omnivore | forest, taiga, mountain edge | solitary, sleeps through winter |
| Fish | plankton (abstract) | ocean shallows, lakes, rivers | a density field, not entities (cheap, used by humans later) |
| Birds | visual only at first | everywhere | ambient flocks for life on screen |

- **State per animal** (typed arrays):
  - `x, y` (float tiles), `species`, `age`, `energy` (hunger), `thirst`, `fear`
  - `state`, `stateTimer`, `targetId` / `targetX,Y`
  - `herdId`, `sex`, `pregnant`
- **Behavior = a state machine** (the same pattern humans will use later):
  - **States:** `wander → graze/browse → drink → rest/sleep → flee → hunt (stalk/chase) → eat carcass → mate → die`.
  - **Transitions** use simple utility scores: hunger, thirst, fear from nearby predators, time of day, season.
- **Neighbour queries:** a uniform spatial hash (e.g. 8×8-tile cells) for nearby predators, prey and mates. Never check every animal against every other.
- **Movement:**
  - Steering toward targets with avoidance of unwalkable tiles (water, except for fish and birds).
  - Short-range A* only when an animal is stuck. Flow fields toward water can be precomputed per lake or river.
- **Life cycle:**
  - Birth needs well-fed adults in breeding season.
  - Death comes from starvation, thirst, old age, predation or cold.
  - Corpses become `carrion` with a decay timer. Scavengers (boar, wolf) eat it. When it's gone, its nutrients go to the soil.
- **Spawning:** initial populations come from each biome's carrying capacity, about 1,500–3,000 animals on a 320² map. Target sim cost is under 5 ms per tick.

### 2.4 Food-chain balance (the hard part) — in progress: herbivores stable; predators cycle and rely on seasonal migrants when they crash
- **Tune toward stable predator–prey cycles** (Lotka–Volterra-like), not extinction or explosion.
- **Stabilisers:**
  - Prey refuges (dense forest slows chasers).
  - Hunting has an energy cost, and failed hunts are common.
  - Predators breed slowly.
  - Grazing pressure lowers `grass`, which caps herbivores.
  - Migration toward better food between seasons.
- **Headless balance test** in Vitest:
  - Run several seeds × 20 in-game years.
  - Assert that no species goes extinct, no population exceeds a cap, total biomass stays bounded, and there are no NaNs.
  - Log population curves to CSV for inspection.

### 2.5 Map update (rendering) — seasons, vegetation, snow, lake ice, weather, day/night and heatmaps ✅; animal sprites, population graph pending
- **Season visuals:** spring is greener, summer lusher or drier, autumn tints trees orange and brown, winter adds snow on cold tiles.
  - Cheapest path: a per-season palette for the terrain painter, repainting chunks gradually when the season changes (the same progressive queue).
  - Alternative: a tint or snow overlay layer.
- **Vegetation visible on the map:**
  - Grass density lightens or browns the ground.
  - Grazed-down areas look bare.
  - Repaint is rate-limited, via a chunk dirty flag driven by vegetation changes above a threshold.
- **Weather layer:** moving cloud shadows, rain streaks (particles in screen space), storm darkening, fog in the morning.
- **Day/night:** a global tint from `dayProgress`.
- **Animal sprites:** drawn in code like the tribesman, at 8–14 px, with 2–4 frame walk cycles in 4 directions, plus sleep/eat poses. Fish shown as shimmer, birds as small flocks.
- **Snapshots:**
  - Each tick the worker sends `Float32Array` positions plus a `Uint8Array` of species/state for animals in or near the camera view, or for all of them if there are under ~3k.
  - The main thread interpolates between snapshots so motion is smooth at 60 fps.
- **Debug overlays** (toggle keys): heatmaps of grass, soilWater, fertility, animal density by species, weather. Hovering an animal shows species, state, hunger and target.
- **A population graph panel** (small inline chart) for watching the food chain live.

### 2.6 Suggested order
1. Seasons and `soilWater` → vegetation fields → heatmap overlay (verify growth visually).
2. Spatial hash + one herbivore (rabbit) → balance against grass.
3. One predator (wolf) → predator–prey balance test.
4. The rest of the species, carrion and nutrients.
5. Seasonal terrain repaint, weather visuals, day/night.
6. Animal sprites, interpolation, inspector, population graph.

## Phase 3: humans, rule-based
- People become sim entities: needs (hunger, thirst, rest, safety, social, status), the same state-machine framework as animals, utility scores to pick actions, a job board (RimWorld-style).
- Gathering, hunting (hooks into the animal sim), farming (farm plots plus the season system), building (construction stages already drawn), roads that emerge from foot traffic.
- A visible **intent and memory log** per person ("Hungry → berries at (40,12) → saw wolf → fled").
- The building catalog becomes real: costs, build days, housing caps, storage.

## Phase 4: society
- Relationship graph (opinion values) and a values vector per person → factions (clustering) → leaders (an influence score).
- Knowledge system: discoveries earned by doing things; knowledge held by individuals, taught, lost on death, documented (oral → symbols → writing).
- Era progression Camp → Village → Town via the `upgradesFrom` paths.

## Phase 5: LLM decisions
- State machine for routine behavior, LLM for **state changes at decision points** for important characters, batched and asynchronous, never per tick. Each character's context = memories, knowledge, relationships, current situation.
- LLM-written chronicles and leader speeches.
- Cost controls: decision budget per in-game day, caching, cheap models for minor characters.

## Phase 6: you as a character (mic)
- Speech-to-text → the player is an embodied character. NPCs judge you using their memories and values and choose whether to follow you.
- Orchestrating many AI characters.
