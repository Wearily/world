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
