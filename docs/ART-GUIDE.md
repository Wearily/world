# Art guide

All art is drawn in code. There are no image files. That keeps the style consistent and makes variations (skin, hair, roles, materials, stages, seasons) free.

## Look
- **View:** 3/4 top-down. You see roofs from above and front walls facing you, like Stardew Valley or RimWorld.
- **Light comes from the top-left.** Left edges are lighter and right edges darker; the hillshade uses the same direction.
- **Outline:** a 1 px dark brown outline (`#2b1d16`) around people and buildings. Terrain has no outline.
- **Colour:** each colour has three tones (dark / base / light). Textures come from seeded `hash2` dithering, never `Math.random()`.
- **Pixels stay crisp:** nearest-neighbour textures (`tex.source.scaleMode = 'nearest'`), whole-pixel positions, fixed zoom steps.

## Scale
| Thing | Size |
|---|---|
| Tile | 16×16 px |
| Person | 10×15 px canvas (body about 8×12), about one tile tall |
| Tree | 9–12 px wide, 8–12 px tall, fits inside one tile |
| Building | footprint × 16 px wide, footprint × 16 px + `rise` tall |
| Animals (Phase 2) | rabbit ~7×6, deer ~12×11, wolf ~11×8, bear ~14×11 |

## Characters (`sprites/tribesman.ts`)
- **Canvas rows:** 0–1 headgear · 2–6 head · 7 chin · 8–11 body · 12–13 legs · 14 shadow. Columns 0 and 9 are for held props.
- **Palette letters:**
  - Body: `O` outline · `E` eyes · `S/s` skin · `H/h` hair · `C/c` tunic · `B` belt · `F` feet · `x` shadow
  - Props: `T/t` stone · `W/w` wood · `G/g` basket · `R` `Y` feathers · `K` bone · `Z/z` straw · `A` leather
- **Walk cycle:** frames `[stand, stepA, stand, stepB]`. Left-facing frames are mirrored copies of right-facing ones.
- **To add a role:**
  1. Add it to `ROLES` in `sim/roles.ts`.
  2. Add a tunic colour in `TUNIC`.
  3. Add a `case` in `prop()` (an overlay per direction).
  4. Check it on `?sprites`.

## Buildings (`sprites/buildings.ts`)
- **Materials** (`painter.ts` `MAT`): hide, logs, planks, daub, plaster, stone, thatch, shingle, clayTile, slate, dirt, soil.
- **Shape helpers:**
  - `gable(p, g, { wall, roof, wallH, hip?, door?, windows?, storeys?, upperWall?, frame?, chimney?, stilts?, openFront? })`
  - `roundHut(p, g, { wall?, roof, wallH, tent? })`
- **`draw()` must return `wallTop`,** the y where the roof ends. Construction stages use it to split walls from roof.
- **To add a building:**
  1. Add a catalog entry in `sim/buildingTypes.ts`.
  2. Add `ART[id] = { rise, draw }`.
  3. Check it on `?buildings`. The grid there shows the footprint.
- **Era palette:**
  - Camp: hide, wood, bone, feathers.
  - Village: thatch, logs, mud plaster.
  - Town: plaster with timber frame, stone, clay tile, slate.

## Terrain (`terrain.ts`, `terrainArt.ts`)
- **Biome palettes** are in `sim/biomes.ts` (`BIOMES[b].palette`).
- **Plant and rock sprites** are text grids in `terrainArt.ts` (`SPRITES`): `+` highlight, `#` mid, `o` shadow, `t/T` trunk, `x` accent (flowers, berries).
- **Per-biome decoration** is the `DECOR` table: weighted plant list, `density` × `spots` candidates per tile, `clumping` (groves vs even spread), tufts, flowers.
- **To add a biome look:** palette in `biomes.ts`, a `DECOR` entry, and optionally a ground texture case in `groundColor()`.
- **Plan for seasons (Phase 2):** swap palettes per season and repaint chunks progressively (`invalidate`).
