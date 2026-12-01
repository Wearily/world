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

## Phase 3: humans, rule-based ⬅ STARTED (the stone-age band: `SETTLEMENTS.md` milestone 1 is in the game)
- People become sim entities: needs (hunger, thirst, rest, safety, social, status), the same state-machine framework as animals, utility scores to pick actions, a job board (RimWorld-style).
- Gathering, hunting (hooks into the animal sim), farming (farm plots plus the season system), building (construction stages already drawn), roads that emerge from foot traffic.
- A visible **intent and memory log** per person ("Hungry → berries at (40,12) → saw wolf → fled").
- Settlements, building and town life: see **`docs/SETTLEMENTS.md`** (stone-age start with eras 0–4, parts-based buildings, regional and cultural variation, emergent layouts, daily life and work chains, milestones).

### Humans and animals (starts in Phase 3, domestication matures in Phase 4)

Animals already have fear, herds, hunger and breeding (`fauna.ts`), so people plug into the same model rather than a separate "livestock" system.

**Wild interactions (Phase 3)**
- **Humans in the food web:** humans are a predator in each species' `predatorMask`. Prey flee people; bears, wolves, big cats and crocodiles may attack people (fear vs hunger vs group size). Hunting uses the same stalk/attack/carcass code, so hunters bring back meat and hides.
- **Pests and raiders:** foxes take food from drying racks, boar root up farm plots, deer browse crops, and wolves go for livestock once there is any.
- **Habituation (per animal):** a `wariness` value (0..1) drops with repeated non-hostile contact near people (food left out, no hunting) and jumps when hunted. Low wariness shrinks flight distance. Camp followers emerge: wolves scavenging middens, goats and boar near fields.

**Domestication (Phase 4, a knowledge chain)**
- **Who can be domesticated:** new species fields `tameability` (0..1), `domesticForm` and `products` (meat, milk, hide, wool, labour, guarding, riding). Candidates on today's list:

| Wild | Domestic form | What it gives |
|---|---|---|
| Wolf | Dog | guarding, hunting help, herding help |
| Boar | Pig | meat; eats scraps |
| Mountain goat | Goat | milk, meat, hide |
| Bison | Cattle | meat, milk, hide, ploughing |
| Wild horse | Horse | riding, hauling, faster travel and messages |
| Reindeer | Herded reindeer | milk, meat, hides, sledges (stays semi-wild) |
| Rabbit, capybara | Hutch animals | meat |

  Big cats, bears, crocodiles, lynx and foxes stay wild (`tameability` ≈ 0) and raid herds instead.
- **Steps**, each a discovery earned by doing (knowledge system), and lost if every holder dies untaught:
  1. *Taming:* raise orphaned young after a hunt, or feed a habituated animal. A tamed animal follows its owner and keeps the species' behaviour.
  2. *Penning:* a **pen / corral** building holds animals. Keepers bring fodder or lead them out to graze, where they eat the real grass fields (overgrazing is possible).
  3. *Husbandry:* controlled breeding in pens. Each generation's offspring drift toward tameness (an inherited `tameness` trait), and a lineage becomes the domestic form after enough generations (new sprite variant).
  4. *Uses:* milking, shearing, ploughing (farm plots yield more), riding and pack animals (travel speed, trade range), guard dogs (wolf attacks fail more often).
- **New buildings:** pen/corral (Village), stable, kennel, byre (Town); later a herder's hut. **New role:** herder.
- **Protecting the herds** (ties into the predator sim and `SETTLEMENTS.md` §7 Defences): once people own animals, predators become a real threat to their wealth, so they invest in protection, in proportion to their losses:
  - *Infrastructure:* thorn and brush corrals at night, then wattle fences, stone-walled folds, byres and stables; pens placed inside or beside the settlement; herders' huts and night watch fires at the pasture.
  - *Weaponry and tools:* spears, slings, bows, later metal blades; pit traps and snares around folds; guard dogs (bred from wolves) that raise the alarm and fight.
  - *Behaviour:* a herder stays with the flock by day, animals are brought in at dusk, the settlement mounts a hunt against a wolf pack or bear that keeps taking stock (culling, visible in the predator numbers).
  - Each is a discovery or a building with a cost; losses fade from memory, so protection lapses in quiet years and wolves return.
- **Living with it:** escaped or abandoned animals go feral and rejoin the wild sim; wild predators hunt livestock, which pressures people to cull wolves (a visible ecological effect); herds need water and pasture, which shapes where villages grow; animals feature in people's memories and values (a herder grieves a lost dog, a hunter gains status from a bear).
- **Tests:** livestock counts and fodder conserved, tameness bounded, no domestic animal on unwalkable ground, determinism with herds.

## Phase 4: society
- Relationship graph (opinion values) and a values vector per person → factions (clustering) → leaders (an influence score). One founding group only: factions, conflict, cooperation, leadership and political systems grow inside it; splits found new settlements (`SETTLEMENTS.md` §5–6).
- Knowledge system: discoveries earned by doing things; knowledge held by individuals, taught, lost on death, documented (oral → symbols → writing).
- Domestication: taming → penning → husbandry → domestic breeds (see "Humans and animals" under Phase 3).
- Belief and religion: animism → shamans and ancestors → seasonal/fertility religion → organized religion, born from each island's places, animals and events (`SETTLEMENTS.md` §8).
- Era progression Band → Camp → Hamlet → Village → Town as knowledge accumulates (`SETTLEMENTS.md`); can regress when knowledge is lost.

## Phase 5: LLM decisions
- State machine for routine behavior, LLM for **state changes at decision points** for important characters, batched and asynchronous, never per tick. Each character's context = memories, knowledge, relationships, current situation.
- LLM-written chronicles and leader speeches.
- Cost controls: decision budget per in-game day, caching, cheap models for minor characters.

## Phase 6: you as a character (mic)
- Speech-to-text → the player is an embodied character. NPCs judge you using their memories and values and choose whether to follow you.
- Orchestrating many AI characters.
