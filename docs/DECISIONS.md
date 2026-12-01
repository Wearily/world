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
