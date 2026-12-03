# Decisions

Newest last. Add new decisions with the date and a one-line reason.

| # | Date | Decision | Why |
|---|---|---|---|
| 1 | 2026-11-30 | **PixiJS v8** for rendering | Fast WebGL 2D, sprite batching and tilemaps, handles pixel art well. **Three.js** is 3D (overkill unless we go 2.5D). **p5.js** is Canvas2D-based, slow with thousands of sprites, and fights TypeScript and Workers; it's fine for throwaway worldgen sketches only. |
| 2 | 2026-11-30 | Simulation in a **Web Worker**, pure TS | Keeps the UI smooth. The same code runs headless in tests. |
| 3 | 2026-11-30 | **Deterministic** fixed tick + seeded RNG | Debuggable, replayable, testable; seeds can be shared via `?seed=`. |
| 4 | 2026-11-30 | **Priority-flood** drainage for rivers | Guarantees every river reaches the sea. Plain steepest-descent gets stuck in pits. Depressions become lakes for free. |
| 5 | 2026-11-30 | **Rank-based height redistribution** (`h = rank²`) | Raw noise gave about 30% mountain and snow. Ranking gives predictable biome proportions without changing drainage. |
| 6 | 2026-11-30 | **Procedural art in code** (string grids for small sprites, painter + materials for buildings) | Consistent style, free variations, no asset pipeline yet. Real Aseprite art can replace it later without touching the sim. |
| 7 | 2026-11-30 | **16 px tiles, 320² map** (was 8 px, 256²) | At 8 px, people (15 px) were twice a tile's height and trees looked tiny; the map felt small next to the sprites. |
| 8 | 2026-11-30 | **Construction stages generated** from the finished building drawing | Every new building gets 4 stages without drawing them by hand. |
| 9 | 2026-11-30 | **Build the world and ecology (Phase 2) before human AI** | The environment is the substrate humans act on. The animal state machine is a prototype for the human one. |
| 10 | 2026-11-30 | **Human AI = state machine + LLM for state changes** (planned) | Per-tick LLM calls are too slow and expensive; LLM only at decision points, for important characters, batched. |
| 11 | 2026-11-30 | No React yet | The HUD is tiny. Add React + Zustand (UI state only) when panels grow (inspector, graphs). |
| 12 | 2026-12-01 | **Removed the HUD** | It looked bad. Only Space (play/pause) and the camera remain; the seed comes from `?seed=`. UI comes back piece by piece, each piece designed on purpose. |
| 13 | 2026-12-01 | **640² map, feature sizes in tiles** | 320² felt small and samey: the old generator scaled every feature to the map, so a bigger map was just a higher-res copy. Now more land means more ranges, valleys and biome patches. |
| 14 | 2026-12-01 | **Rain from a prevailing wind; moisture = rain percentile** | Orographic rain gives real geography (wet windward slopes, rain shadows). Raw rain spans orders of magnitude, so biomes use its percentile (+ per-seed aridity) to spread across the Whittaker bands. |
| 15 | 2026-12-01 | **Terrain LOD: overview texture + in-view detail chunks** | Full detail for 400 chunks would be ~400 MB of GPU memory. A 4 px/tile overview covers zoomed-out views; detail paints only in view, max 64 chunks. |
| 16 | 2026-12-01 | **Demos hidden by default (`?humans=1` shows them)** | Phase 2 is nature only. |
| 17 | 2026-12-01 | **Plants are fields updated once per day; the renderer repaints only chunks that look different** | Cheap (0.35 ms/tick) and deterministic. Visual change is slow (daily), so per-chunk signatures avoid repainting the whole view every day. |
| 18 | 2026-12-01 | **Growth needs t ≳ 0.25 (season-adjusted)** | With a lower threshold temperate tiles kept growing all winter; now mid-latitudes go dormant and brown, the tropics stay evergreen. |
| 19 | 2026-12-01 | **Animal physiology at 0.35× nominal rates** | A day is 12 sim-seconds, an animal walks ~10–15 tiles a day. At nominal rates hunters starved before they could cover enough ground to find prey. |
| 20 | 2026-12-01 | **Intake ∝ mass^0.75; grazing walks** | Big grazers strip grass fast; they graze while ambling to the best neighbouring tile instead of walking off to a new spot each time. |
| 21 | 2026-12-01 | **Carcasses + scavenging** | A kill used to top the hunter up and vanish; real kills feed a pack for days. Also feeds foxes, bears, boar (roadmap's carrion). |
| 22 | 2026-12-01 | **Seasonal migrants for near-extinct species** | Thinly spread predators die out by chance even when balanced; 4 migrants arrive when a species is down to < 3. A stabiliser, not a fix for bad balance — `npm run ecosim` shows the real dynamics. |
| 23 | 2026-12-01 | **Each island gets its own cast** | Habitat decides eligibility, a seeded draw picks the cast, hunters only with prey. Islands differ (tropical: tapir, jaguar, crocodile; cold: reindeer, lynx, snow leopard). |
| 24 | 2026-12-01 | **Domestication planned on top of the wild animal sim** (Phase 3–4) | Tame animals keep their species behaviour and graze the real fields; domestication is a knowledge chain (taming → penning → husbandry) with an inherited tameness trait, not a separate livestock system. |
| 25 | 2026-12-01 | **Settlements start in the stone age (Band, era 0) and are emergent** (plan) | People start with nothing, fire included; buildings are generated from parts by function × local materials × climate × culture, and placed by people's needs, not a build menu. See `docs/SETTLEMENTS.md`. |
| 26 | 2026-12-01 | **One founding group; no outside cultures** (plan) | Diversity comes from inside: factions, leaders, conflict and fission into new settlements, whose traditions then drift apart. Roads and trade between settlements arrive later, and only when relations and surpluses make them worth it. |
| 27 | 2026-12-01 | **Defences only when a settlement feels threatened** (plan) | Walls, forts and fortresses come from a fading threat memory (predators, nature, hostile factions), weighed by leaders against cost; they decay in peace. Not a stage every town reaches. |
| 28 | 2026-12-01 | **Religion emerges from the island** (plan) | Beliefs are generated from the land, the animals and remembered events, spread like knowledge, and organise with society (animism → shamans → seasonal religion → priesthoods). They change behaviour (taboos, rites, feasts) and politics. |
| 29 | 2026-12-01 | **Foragers work close to camp; the band moves often** | With 12-second days a person walks ~12 tiles a day: gathering within ~7 tiles and moving camp as the surroundings are worked out is what kept bands alive (and is what real foraging bands do). |
| 30 | 2026-12-01 | **Reset module-level sim state on creation** | Season/world refs leaked between runs and broke determinism in tests. |
| 31 | 2026-12-01 | **Speed label, top-right, no background** | The first piece of UI back: just the speed, red while paused; click / `.` / `,`. |
| 32 | 2026-12-03 | **Benchmark before raising the cap; band rosters, not whole-island scans** | `npm run bench` (docs/SCALE.md stage 0). At 1,500 people in 23 villages the day tick took 415 ms, almost all in loops over everyone run once per band or per person (cross-band kin counted bands² × people²). Cached per-band rosters and one-pass counts, with the same history: day tick 25 ms, 3.3 ms/tick, ~30x MAX. 400: 1.7 ms/tick (was 2.4). 5,000: 10.6 ms/tick, ~9x: needs stage B. |
| 33 | 2026-12-03 | **Dense opinions kept up to 1,500** (SCALE.md stage A changed) | The plan made opinions sparse at stage A, but at 1,500 the N×N table is 9 MB and the time budget holds without it. Sparse ties move to stage B, where 5,000² would be 100 MB, so the semantics change (strangers forgotten) lands with the parity harness that checks it. |
