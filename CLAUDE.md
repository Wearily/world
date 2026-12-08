# Island Sim — CLAUDE.md

Web-based 2D pixel-art island civilization sim. Random island → biomes, weather, plants, animals, food chain → humans with jobs, factions, leaders, knowledge, and a growing town. Long-term: LLM-driven characters you can talk to by mic.

Owner: Adrian. Solo project, built with Claude Code.

## Current phase

**Phase 2 (world & ecology) is largely done; Phase 3 has started with the stone-age band** (`docs/SETTLEMENTS.md`, milestone 1): one founding band of ~14 people, no structures but hearth/windbreak/beds and shelters (bough lean-tos from the start; hide tents once discovered, from hides brought home by hunters; tents are rolled up and carried on moves), fire carried as embers (fire-making not yet known), gathering, hunting, fishing, scavenging, camp moves. Since then (docs/EARLY-LIFE.md steps 1–5): families with their own shelters, meat processing (roasting, drying racks), hunting parties, opinions/standing/sharing/quarrels, illness and nursing (population stays small), seasonal round, planned camp moves walked in a file, bands that split under pressure (size against what their era holds together, hunger, family discord, season), not at a fixed size, visits, knowledge passed between bands, rival ground, marriage across bands, band headband colours, summer gatherings that happen only when a band has plenty and neighbours are willing (they can be skipped in lean years or break up over grudges), small bands (<6) merging into a neighbour, and between bands: a weaker band gives way to a hostile neighbour and moves off (hostile hunters can clash, wounding or killing), friends carry food to a band going hungry, two small friendly bands camped close can fuse, outcasts and starving families defect to bands where they have kin or friends, graves and middens left where people lived, trails and paths worn by feet (desire lines, a little faster to walk). The settling-down era (docs/EARLY-LIFE.md step 7) opens over the years: bow, dogs (seen at heel), grinding stones, pit houses at a winter base camp the band returns to, pottery, tending wild plants; a tended base can become a year-round home, then sowing seed: small fields sown in spring, harvested into the store at summer's end. The hamlet era (era 2) follows at a year-round home with fields: wattle-and-daub roundhouses replace pit houses, a raised granary halves spoilage, hunters bring home orphaned young (goat, boar, reindeer, bison) and a penned herd grazes the real grass, breeds in spring, is culled in autumn, gives milk once milking is learned, and is raided by wolves and big cats (less with dogs and a pen); farming homes wean earlier, so they grow, split, and daughter bands found hamlets of their own. Hostile neighbours steal from herds; a raided hamlet rings itself with a palisade; a hamlet with generations buried nearby raises a standing stone, and summer gatherings meet there. Hides rot and get used up; hamlets clear more fields as the wild food round them runs out. Each band knows only part of the land (a mental map passed on at visits and gatherings) and camps only on ground it knows; under pressure (hunger, stripped range, enemies) it sends scouts into far country and may trek for days to the land they found (docs/EARLY-LIFE.md §9). Each band listens to a leader (most respected adult; people have a temper trait): fierce leaders clash, raid and stand their ground, peaceable ones give way and make friends, generous ones send food sooner; a respected rival on bad terms with the leader can split the band early, families following whom they trust. Camps hold goods (flint, shells, ochre) gathered from nearby stone, shores and red earth; flint wears down with use (hunting is worse without it), and friendly bands exchange goods, a trader walking a pack over (§11). How two bands feel settles toward causes (close kin alive in both, pressure on shared land, hunger beside plenty, the leaders' tempers, a league), with feasts, visits, gifts, quarrels and raids moving it on top (goodwill has diminishing returns), so daughter bands drift from kin to neighbours to rivals over generations. Bands hold grudges (killings, raids, captives): revenge raids by war parties, plunder raids by hungry hamlets, captives taken (mostly by farmers) who escape or become members, and feuds ended by a blood price (§12). Friendly settled bands with a common enemy swear **alliances** (sealed by a marriage of the leading families); kings, horse lords and the chiefs of towns send **armies** (with levies from vassals and allies who share the grudge) that besiege walled towns (store against supplies), make the beaten **vassals** paying tribute each harvest, and vassals rebel when the overlord weakens (PROGRESSION §7 track 4). Fields are **held by households** (`hold` on a field, uids): inheritance is shared among the children or goes to the eldest son (`Band.inherit`, drifting with land per household), people have an **estate** (`Society.estate`: high born, priest, craftsman, farmer, landless, unfree), landless younger sons take up crafts, march first, leave to clear land of their own or rise (put down, heard or walking out), and a chief's death contested by a rival splits the band in a civil war (PROGRESSION §7 track 3). Bands keep a **faith** (`Society.faiths`, `Band.faith`; PROGRESSION §7 track 6): spirits of what their land presses on them, raised at a standing stone or shrine (a revered grazer is not hunted), or a prophet's revealed faith born in plague, famine or conquest (purity, sharing, deliverance), carried by missionaries and traders; heresies split temple towns, the reformation founds reformed faiths; a shared faith binds bands, rival ones divide them, deliverance makes holy war. Settled homes make **wares** (salt, metal, pots, cloth) where they have the means; salt and metal matter (store, arms), and traders carry whatever is scarcest at the other end, wearing routes. Towns take a **shape** (§7 track 2): quarters (kilns downwind, market where paths meet, temple on the old shrine, castle on high ground), walls that are rebuilt wider when houses spill out, and houses rebuilt in stone or brick, two storeys in cities (`townForm`). The village era (era 3) and chiefdoms (era 4) follow (§13): kilns, longhouses, the ox ard, weaving, wells, copper, shrines; a big village can become a chiefdom (hereditary chief, tribute from small neighbours, captives kept as thralls). Outbreaks (a fever, a flux…) run through crowded villages and spread by visits and gatherings; healing herbs ease them. Illness is eased for play: bands grow ~3–4%/yr early on (births ~4 years apart), so the land fills over generations (cap 1,500 people; `docs/SCALE.md` stage A). People at home in bands of 40+ are stepped every 5 ticks with time scaled to match (`stepSpan`, `per()`, `homeDay`; stage B first cut, `tests/scale.test.ts` checks parity); the renderer glides sprites over the gap. The Bands modal shows each band's era (Band … Chiefdom, Town, City, Borough, Capital), herd, feuds and captives. Knowledge is two 32-bit masks: `knows` (KNOWLEDGE, 31 used) and `knows2` (KNOWLEDGE2, the hamlet era on); `ALL_KNOWLEDGE` indexes both, and generic code uses `hasK`/`giveK`/`firstGap`. Bands have a **culture** (`src/sim/culture.ts`): ways (sea, herd, field, hunt, war, trade, craft, faith) that drift toward what members actually do, an identity from them ("fisher folk", "herders and farmers"), and a house form (plan × wall × roof: daub, timber, dry stone, reed, mud brick, turf) and layout (ring, row along water, family yards, scattered farmsteads) chosen from the land round their first houses; ways bias discoveries and behaviour (raids, trading). Dugout canoes let fishers paddle out. **Happiness** (`mood` per person, `moodFactors` in people.ts) drifts toward what life gives them: food, water, warmth, health, grief, a partner, children, friends against quarrels, respect, captivity, shelter, the band's hunger, raids, sickness, crowding, and joys (pairing, a child, a feast, a full harvest, coming home free). The miserable quarrel and defect more and conceive less; unhappy bands split sooner and blame their leader (card and Bands modal show mood and why). Settled villages of 30+ with food to spare keep **specialists** (`craft`: smith, potter, priest, trader), fed from the store and sent back to the fields in lean years. A base camp comes from pit houses in a winter camp, or (warm lands) from a rich place a band keeps returning to. The ground holds materials (`src/sim/materials.ts`: copper, rare tin, iron, coal on some islands, clay, salt), and later discoveries are rules with causes (`src/sim/tech.ts`: bronze or arsenical copper, wheel, riding, sail, salt, cheese, ale, tallies → writing, temple, market, stone walls, irrigation, terraces, streets) stored in a third knowledge store (`TECH`, `Society.kx`, 4 words per person); a band with a temple, market or wall and bronze or writing is a Town (era 5); towns can become kingdoms, temple states or market leagues, and carts turn busy paths into roads. Era 6 (iron, alphabet, law, coinage, mills, harbours, aqueducts, schools) makes a City; empires, republics and horse lords. Era 7 (heavy plough, rotation, windmill, castle, monastery, guild, compass, printing; plague in big cities) makes a Borough; feudal lordships and crowns. Era 8 (gunpowder, ocean ships, banking, science, standing armies, manufactories, enclosure) makes a Capital; absolute monarchy; printing in a temple or monastery town can split it over faith (reformation). Copper comes from the ore map (near home, within a walk, or traded from friends); a home with another herd can keep a yoke of oxen (a bison calf raised, or traded), and horses pull once ridden. Towns draw in the small friendly hamlets round them (a king's town takes weak ones): how they reach the sizes cities need on a full island. Schools and monasteries keep scholars (a fifth specialist: faster invention, records kept read). History pace is a setting (`Society.pace`: Quick / Compressed (default) / Slow / Historical; `?pace=0..3`, `bandsim --pace=x`): it scales invention chances only. **`docs/PROGRESSION.md` is the plan for everything after this (§7: the content tracks and their order): read it before adding eras or discoveries. `docs/SCALE.md` is the plan for the cap.** Read `docs/SETTLEMENTS.md` and `docs/ROADMAP.md` before starting.

## Commands

```bash
npm install
npm run dev            # http://localhost:5173  (?seed=anything, ?sprites, ?buildings, ?houses, ?animals)
npm test               # Vitest: worldgen invariants (must stay green)
npm run build          # tsc --noEmit + vite build (must stay clean)
npm run shot -- "/?seed=adrian" shots/map.png [--key Space] [--full]   # headless screenshot
npm run worldmap -- adrian shots/world.png   # worldgen → PNG + biome shares, no browser (for tuning)
npm run ecosim -- adrian 3 640 --no-migrants  # headless nature run: plants + populations, births/deaths/hunts
npm run bandsim -- adrian 4                   # headless band run: chronicle + status each half-season
npm run bench -- adrian 400 1500            # cost per system at seeded populations (settled villages), day-tick spike, memory, end-state fingerprint
npm run server                               # the global island (docs/GLOBAL.md): ws://localhost:8787; browse /global/
npm run resume -- adrian 60 15              # save after 60 years, resume in a fresh process, must match exactly
```
`npm run shot` needs a running dev/preview server. Run `npx playwright install chromium` once, or set `CHROME_PATH`.
**Verify visual changes with a screenshot before calling them done.**

## Stack

Vite + TypeScript (strict) + PixiJS v8 + simplex-noise + Vitest + Playwright (screenshots only).
No React yet. UI is DOM built from the pixel kit (`src/ui/parts.ts`, `icons.ts`; mock-up page `?ui`): top-left icon menu opens modals (K Knowledge: the viewed band's discoveries as icons, hover for what and when; C Chronicle; B Bands; O Settings; Esc closes). The browser-tab icon is a 32×32 pixel map of the island, redrawn every 20 s. On screen also: one bare label top-right (Day N • speed, 1x–128x then MAX, which runs as fast as the machine allows and shows the speed reached, e.g. "MAX (85x)"; shows the speed actually reached in brackets when the machine can't keep up; click cycles, `.` faster, `,` slower, Shift+`.` MAX, Shift+`,` 1x; red while paused). Click a person to open their card (needs, family, knowledge, diary; follow with the eye button; click empty ground to close). Keys: Space = play/pause, - and = zoom out/in (held; wheel zoom is smooth and eased, about the cursor), P = pan to the nearest person (again: the next one out), N = day/night shading on/off (visual only), H = bubbles over heads on/off, T = territory on/off (each band's claimed land, a wash and border in its colour), R = trade routes on/off (beads between camps that traded lately), F = faith map (the territory overlay in the colour of each band's faith, borders where faiths meet), V = cycle debug heatmaps (grass … berries, floodplain, flood, silt) (a small label shows only while one is on). People show bubbles over their heads (heart, anger, talking, tear, meat, grey cloud, empty bowl = hungry, red cross = hurt or ill, spark = discovery, bundle = new baby). Each band wears its own colour (a headband). The game opens at dawn (`START_TICK`) with the band walking in to its first camp carrying embers; the worker is held at speed 0 until the first view is painted. URL: `?seed=`, `?day=N` fast-forwards the sim N days (e.g. 25 = autumn), `?humans=1` shows the old demos. Rebuild UI deliberately, one piece at a time. When UI grows, add React + Zustand for UI state only (Adrian's usual stack is Vite/React/TS/Tailwind/Zustand/Supabase). Hosting: GitHub Pages on a custom domain, https://world.akayvan.com/, built and deployed by `.github/workflows/pages.yml` on push to `main` (Vite `base` is `/`; two pages: `/` and `/global/`). The global island's server runs on Railway from the same `main` (`Dockerfile`, `railway.json`).

## Architecture rules (do not break)

0. **The global island must keep running** (docs/GLOBAL.md). It is a save from an older build every time `main` deploys. New saved fields get defaults in code or a migration (`SAVE_VERSION`, `engine.ts`) and a new fixture; state outside the save is rebuilt in `Engine.load`; `tests/save.test.ts` must stay green. New content shows up on /global/ by itself (same renderer, same engine).

1. **The sim never imports Pixi or the DOM.** `src/sim/**` is pure TS and runs in a Web Worker and in tests.
2. **The worker owns the state.** The main thread renders snapshots. All messages go through `src/sim/protocol.ts`.
3. **Determinism.** The same seed + the same inputs give the same history. All randomness comes from `src/sim/rng.ts` (`mulberry32`, `hash2`). Never use `Math.random()` or wall-clock time in the sim.
4. **Fixed tick.** 10 ticks/s × speed (0/1/2/4/8). Systems run in a fixed order inside `step()` in `sim.worker.ts`.
5. **Invariant tests for every system:** determinism, no NaN, conserved quantities, bounded values. Long headless runs belong in Vitest.
6. **Data-oriented state.** Per-tile fields are typed arrays indexed `y * width + x`. Entities (animals) go in struct-of-arrays, not class-per-entity, once counts get large.
7. **Art is code.** Sprites are drawn procedurally (`src/render/sprites/*`). No image assets yet. Follow `docs/ART-GUIDE.md`.
8. **`tribeDemo.ts` and `settlementDemo.ts` are throwaway** main-thread demos. Don't build on them. Real people and buildings will come from the sim.

## Key numbers

- **Tiles:** 16 px each. The map is 640×640 tiles (10240 px), ~40% land. Feature sizes in worldgen are in tiles, so a bigger map means more ranges and biome patches, not a blown-up island.
- **Terrain LOD:** an overview texture (4 px/tile) for the whole map, plus 32×32-tile detail chunks painted only in view at zoom ≥ 0.5 (max 64 kept).
- **Sprites:** a person is 10×15 px, about one tile tall. Buildings are footprint × 16 px wide and footprint × 16 px + `rise` tall, drawn in a 3/4 top-down view.
- **Elevation:** sea level is 0.4. Land height is rank-redistributed (`h = rank^2.4`), so most land is lowland and the peaks are rare.
- **Biomes:** 27 (`biomes.ts`). Ids 0–15 are the originals; never renumber.

## Map of the code

- `src/sim/`
  - `worldgen.ts`: the world pipeline: shape → elevation → drainage → wind rain → rivers and lakes → moisture/temperature → biomes
  - `biomes.ts`, `clock.ts`, `rng.ts`
  - `climate.ts`: weather grid (cloud/rain fronts drifting with the wind, wet/dry anomaly)
  - `ecology.ts`: per-tile soil water, snow, grass/shrub/trees, berries, vigor; one rolling pass per day; runoff routed down the rivers (`routeRivers`): river levels rise with rain and snowmelt, flood the floodplain (worldgen `floodplain`) past a threshold, drain in the dry season and leave fertile silt
  - `species.ts`: 23 animal species (pure data: habitat, diet, prey, size, speeds, breeding, lifespan…)
  - `fauna.ts`: animals as struct-of-arrays agents: cast per island, state machine, spatial hash, carcasses, migrants
  - `knowledge.ts`: discoveries (bit masks per person; taught, lost on death)
  - `culture.ts`: a band's ways, identity, house form and layout (pure)
  - `materials.ts`: what the ground holds (ore bit mask per tile); `tech.ts`: era 5+ discoveries as rules (cause → rate, chronicle text)
  - `people.ts`: the band: needs, tasks, camps, council moves, logs (`npm run bandsim`)
  - `roles.ts`, `buildingTypes.ts`: catalogs (pure data; eras 0 Band … 4 Town)
  - `engine.ts`: the host-free sim (step, snapshots, save/load) that `sim.worker.ts` and `server/` drive; `save.ts`: the save codec; `sim.worker.ts`, `protocol.ts`
- `server/`: the global island (Railway): `index.ts` (loop, sockets, /health, /world), `store.ts` (saves, backups). `src/global.ts`: the /global/ page's socket
- `src/render/`
  - `terrain.ts`: overview + detail chunks (shores, rivers, ground textures, plants); `terrainArt.ts`: plant sprites and per-biome decoration
  - `atmosphere.ts`: cloud shadows/tops, rain/snow particles, day/night tint
  - `heatmap.ts`: debug heatmaps of ecology fields (V key)
  - `animals.ts`: animal sprites on the map, interpolated between snapshots; `sprites/animals.ts`: procedural animal art (body plans); `animalSheet.ts` (`?animals`)
  - `people.ts`, `camp.ts`: the band and its camps (hearth, fire, smoke, windbreaks, beds, old camps); `sprites/houses.ts`: houses from parts (plan × wall × roof); `far.ts`: below zoom 0.5, settlements as simple blocks and people as band-coloured dots
  - `camera.ts`
  - `constants.ts`: `TILE`, `CHUNK`
  - `sprites/`: `pixelArt` (text-grid sprites), `painter` (shapes and materials), `tribesman`, `buildings`
  - `spriteSheet.ts` (`?sprites`), `buildingSheet.ts` (`?buildings`): debug pages
- `src/ui/`: `parts.ts` (pixel wood/parchment/ink 9-slice frames, buttons, bars, Pixelify Sans), `icons.ts` (12×12 procedural icons, one per discovery), `hud.ts` (menu + modals, fed by the worker's `detail` message ~1/s), `kit.ts` (`?ui` design page); `src/render/favicon.ts` (tab icon)
- `tests/`: `worldgen`, `ecology`, `fauna`, `people`, `village` (raids, treks), `scale` (coarse home steps vs every tick), `save` (exact resume, old saves load), `icons` (every discovery has its own icon), `camera`

## Docs

- `docs/VISION.md`: the full game idea, including the AI characters, the mic, and the knowledge system
- `docs/ARCHITECTURE.md`: how the pieces fit, data flow, worldgen details
- `docs/ROADMAP.md`: phases, and the detailed Phase 2 design (ecology)
- `docs/SETTLEMENTS.md`: plan for settlements, building, town life and the stone-age start (Phase 3+)
- `docs/GLOBAL.md`: the global island: server, saves, keeping it in step with the game, Railway setup
- `docs/SCALE.md`: plan for raising the population cap (benchmark → member lists and sparse opinions → home-day people → cohorts)
- `docs/EARLY-LIFE.md`: how people actually lived by period, and the family → band → people model, interactions and outcomes, tribalism, and the build order for the early game
- `docs/ART-GUIDE.md`: pixel-art conventions, how to add sprites, buildings and roles
- `docs/DECISIONS.md`: decisions made so far, and why
- `docs/notes/`: Adrian's original idea sticky notes. `docs/screenshots/`: the current look.

## How Adrian likes to work

- **Blunt, honest feedback.** Push back with reasons. If he corrects you, defend with clear reasoning or admit the mistake.
- **Concise.** Short answers, bullets over prose, no padding or recaps.
- **Rough first, polish later.** Iterative, one focus area at a time.
- **Ask before big or irreversible changes.** When he says "don't do anything yet", only discuss.
- **Engine modules:** framework-agnostic TypeScript.

## Known issues

- No pathfinding: people and animals steer in straight lines; people only pick reachable spots, animals give up when boxed in.
- Food chain without migrants (`ecosim -- <seed> 6 640 --no-migrants`): every predator and big grazer holds on warm42/b/a over 6 years; on pixel (tiny savanna) lions die out and bison slowly decline. Seasonal migrants are the safety net. Animals have no pathfinding, so routes to water through cliffs can trap them (hunters therefore don't set off early for far water).
- Headless runs (Node) and the browser (Chrome) give different histories for the same seed after a while: same world, but V8 builds can round Math functions differently in the last bit, and the sim is chaotic. Each is deterministic on its own; use headless runs for statistics, not to predict a browser run.
- The band survives 3 years on all ~10 seeds tried (`bandsim -- <seed> 3 --why` shows where adults' time and food go). A day is 24 s at 1x (240 ticks; it was 120): per-tick yields and chances in people.ts scale by 1/DAY_SCALE so a day yields the same, but people have twice the daylight to walk and work. Walking is still the main cost: camps sit within 4 tiles of water, forage within ~6.
- Painting a detail chunk takes ~50 ms on the main thread (a small hitch while zooming in). Move chunk painting to a worker (OffscreenCanvas) if it bothers.
- Worldgen at 640² takes ~1.3 s in the worker; the overview paints in ~1 s.
