# Island Sim — CLAUDE.md

Web-based 2D pixel-art island civilization sim. Random island → biomes, weather, plants, animals, food chain → humans with jobs, factions, leaders, knowledge, and a growing town. Long-term: LLM-driven characters you can talk to by mic.

Owner: Adrian. Solo project, built with Claude Code.

## Current phase

**Phase 2: world & ecology, no humans yet.** Plants, weather and seasons, animals, food chain, and a map update to show them. Human AI comes later.
Read `docs/ROADMAP.md` → "Phase 2" before starting. It has the design and the task order.

## Commands

```bash
npm install
npm run dev            # http://localhost:5173  (?seed=anything, ?sprites, ?buildings)
npm test               # Vitest: worldgen invariants (must stay green)
npm run build          # tsc --noEmit + vite build (must stay clean)
npm run shot -- "/?seed=adrian" shots/map.png [--key Space] [--full]   # headless screenshot
```
`npm run shot` needs a running dev/preview server. Run `npx playwright install chromium` once, or set `CHROME_PATH`.
**Verify visual changes with a screenshot before calling them done.**

## Stack

Vite + TypeScript (strict) + PixiJS v8 + simplex-noise + Vitest + Playwright (screenshots only).
No React yet, and no HUD: it was removed (2026-12-01) because it looked bad. The only control besides the camera is Space = play/pause; the seed comes from `?seed=`. Rebuild UI deliberately, one piece at a time. When UI grows, add React + Zustand for UI state only (Adrian's usual stack is Vite/React/TS/Tailwind/Zustand/Supabase). Hosting: GitHub Pages at https://wearily.github.io/world/, built and deployed by `.github/workflows/pages.yml` on push to `main` (Vite `base` is `/world/` for build and preview).

## Architecture rules (do not break)

1. **The sim never imports Pixi or the DOM.** `src/sim/**` is pure TS and runs in a Web Worker and in tests.
2. **The worker owns the state.** The main thread renders snapshots. All messages go through `src/sim/protocol.ts`.
3. **Determinism.** The same seed + the same inputs give the same history. All randomness comes from `src/sim/rng.ts` (`mulberry32`, `hash2`). Never use `Math.random()` or wall-clock time in the sim.
4. **Fixed tick.** 10 ticks/s × speed (0/1/2/4/8). Systems run in a fixed order inside `step()` in `sim.worker.ts`.
5. **Invariant tests for every system:** determinism, no NaN, conserved quantities, bounded values. Long headless runs belong in Vitest.
6. **Data-oriented state.** Per-tile fields are typed arrays indexed `y * width + x`. Entities (animals) go in struct-of-arrays, not class-per-entity, once counts get large.
7. **Art is code.** Sprites are drawn procedurally (`src/render/sprites/*`). No image assets yet. Follow `docs/ART-GUIDE.md`.
8. **`tribeDemo.ts` and `settlementDemo.ts` are throwaway** main-thread demos. Don't build on them. Real people and buildings will come from the sim.

## Key numbers

- **Tiles:** 16 px each. The map is 320×320 tiles (5120 px). Terrain chunks are 32×32 tiles and paint progressively, nearest the centre first.
- **Sprites:** a person is 10×15 px, about one tile tall. Buildings are footprint × 16 px wide and footprint × 16 px + `rise` tall, drawn in a 3/4 top-down view.
- **Elevation:** sea level is 0.4. Land height is rank-redistributed (`h = rank²`), so most land is lowland and the peaks are rare.

## Map of the code

- `src/sim/`
  - `worldgen.ts`: the world pipeline: elevation → drainage → rivers and lakes → moisture → biomes
  - `biomes.ts`, `clock.ts`, `rng.ts`
  - `roles.ts`, `buildingTypes.ts`: catalogs (pure data)
  - `sim.worker.ts`, `protocol.ts`
- `src/render/`
  - `terrain.ts`: paints the terrain pixel-art chunks
  - `camera.ts`
  - `constants.ts`: `TILE`, `CHUNK`
  - `sprites/`: `pixelArt` (text-grid sprites), `painter` (shapes and materials), `tribesman`, `buildings`
  - `spriteSheet.ts` (`?sprites`), `buildingSheet.ts` (`?buildings`): debug pages
- `tests/worldgen.test.ts`

## Docs

- `docs/VISION.md`: the full game idea, including the AI characters, the mic, and the knowledge system
- `docs/ARCHITECTURE.md`: how the pieces fit, data flow, worldgen details
- `docs/ROADMAP.md`: phases, and the detailed Phase 2 design (ecology)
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

- Rivers sometimes run in straight lines across flat ground. Fix: add tiny seeded jitter to elevation before the drainage pass.
- Low ground next to inland lakes gets classified as beach.
- Demo walkers can walk through buildings and across rivers (no pathfinding yet).
- Terrain textures use about 100 MB of GPU memory at 320². If needed, only paint the chunks near the camera.
