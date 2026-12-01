# Settlements, building and town life — plan

Status: plan (2026-12-01). Nothing here is built yet. It replaces the "building catalog becomes real" line in Phase 3/4 of `ROADMAP.md`.

## Goals

1. **Start at the real beginning.** The first humans own nothing but what they carry: no tents, maybe not even fire.
2. **Towns grow; nobody places them.** People put things where their needs, the land and their culture say. The player (later an embodied character) influences, but doesn't drag-and-drop.
3. **Lots of variation.** Two settlements of the same age look and work differently because of terrain, materials, climate, culture and history.
4. **A town is busy.** Visible daily life: work chains, social rituals, repairs, events. Every person's reasons can be inspected (VISION: legibility).

## 1. Eras, starting much earlier

The current `Era` (1 Camp, 2 Village, 3 Town) becomes 0–4. Eras are **labels for what a group knows and has built**, not a tech-tree gate. A group can sit between eras, mix them (a town with nomadic herders nearby) or slide back when knowledge dies with its holders.

| Era | Name | Way of life | Shelter and structures |
|---|---|---|---|
| 0 | **Band** (Palaeolithic) | 10–25 people, fully mobile, follow game and ripe plants by season | None built at first. They sleep in the open around a fire, under trees, in **rock shelters and caves**. Then: windbreaks of branches, grass beds, a stone-ringed hearth, a brush lean-to |
| 1 | **Camp** (late Palaeolithic / Mesolithic) | Seasonal base camps they return to; a summer fishing camp, a winter shelter | Hide tents, pit houses (dug in, turf/branch roof), drying racks, pit caches, a knapping floor, fish weirs, a midden, burials, cave paintings |
| 2 | **Hamlet** (early Neolithic) | First year-round homes where food allows: rich coast, river, a first garden plot, a tamed herd | Wattle-and-daub or log houses, raised stores, pens, small fields, a shrine or standing stones |
| 3 | **Village** (Neolithic / Chalcolithic) | Farming and herding, crafts, inherited houses | Longhouses or roundhouses, granary, kiln, well, palisade, field systems, a cemetery |
| 4 | **Town** (Bronze / Iron) | Specialists, markets, rulers, walls | The current Town catalog (timber houses, hall, smithy, temple, market, stone walls), extended |

**Fire is knowledge, not a given.** A Band may start without making fire. They carry embers from a wildfire or lightning strike and can lose them. "Fire-making" is an early discovery that changes everything: cooking (more food from the same meat and roots), warmth (winter survival), protection (predators keep away), light (evening social time, so more knowledge transfer).

**Stone-age toolkit as discoveries:** throwing stones, digging stick, sharpened stick → wooden spear → knapped hand axe → hafted spear → bow, net, fish hook, needle (sewn clothing → cold biomes), baskets, cordage, then pottery and grinding stones. Each tool unlocks or improves actions, so "progress" is visible in what people *do*, not in a menu.

## 2. Where variation comes from

**a. Land and materials.** Worldgen gains a **materials layer**: per-tile deposits of flint/chert, obsidian (if volcanic), clay (riverbanks and lake beds), ochre, reeds, driftwood, shells, and later copper and tin outcrops. Wood comes from the real `trees` field, split into hardwood and softwood by biome. People build with what is near, so:

| Region | Typical building |
|---|---|
| Forest | Logs, bark, branch frames |
| Steppe and grassland | Hide and felt tents, sod houses |
| Tundra | Turf, bone frames, hides, snow shelters in winter |
| Desert and badlands | Mud brick, stone, shade awnings |
| Marsh and mangrove | Reed huts, houses on stilts, boardwalks |
| Coast | Driftwood, shell middens, boat sheds |
| Mountains | Caves, dry stone, terraces |

**b. Climate**, from data we already simulate:
- Snow load → steep roofs.
- Cold → thick walls, dug-in floors, small doors.
- Heat → open walls, shade.
- Wet ground or floods (from river and soil water data) → raised floors, stilts, building off the floodplain.
- Doors face away from the prevailing wind (`windAngle`).

**c. Culture.** Each group carries a culture vector, inherited and slowly drifting, mixing on contact. Two groups in the same forest still differ. It covers:
- house shape (round or rectangular)
- family or communal housing (longhouse)
- layout preference (ring, rows, scattered, compound)
- palette and motifs (painted daub, carved posts, ochre)
- burial customs
- what they decorate
- how they treat animals

**d. Skill and history.** Builders' skill sets the size, neatness and decoration of what they build. Old houses get patched and extended, burned ones are rebuilt differently, and abandoned ones decay into ruins and mounds that later groups find.

**e. Buildings are generated from parts, not picked from 22 fixed types.** A building type defines its **function** (sleep 6, store food, shelter animals, craft stone). Its **form** is assembled from parts:

> plan (round, oval, rectangle, apsidal) × size × floor (ground, pit, raised, stilts) × walls (none, branches, hide, logs, wattle and daub, turf, mud brick, stone) × roof (cone, ridge, hip, flat, turf) × roof material × openings × decoration

`roundHut()` and `gable()` in `sprites/buildings.ts` already go halfway, and become the drawing backend for this grammar. The appearance seed is stored on the building, so it looks the same on every repaint.

## 3. How settlements form and grow

**Settlement types** (one culture can have several, with people moving between them):
- band camp
- seasonal camp (fishing, berry, hunting)
- base camp
- hamlet, village, town
- herding camp (moves with the herd)
- quarry or flint camp
- sacred site (no homes, visited at festivals)
- trading spot
- fort

**Choosing a site** is utility-scored and every factor is visible on hover:
- water distance (the existing flow field)
- food richness within a day's walk (the ecology fields, animal density)
- shelter (caves, wind, high ground)
- flood risk (river class, low elevation)
- materials nearby
- danger (predators, rivals)
- what the culture wants
- memory ("we wintered here before")

**Placing things inside a settlement:**
- The hearth comes first, then sleeping places around it, then work spots (knapping floor downwind, butchery away from sleeping, drying racks in sun and wind), then storage near homes. Middens and latrines go downhill and downwind, graves at the edge.
- Families cluster. Newcomers fill gaps, or start a new cluster if crowded.
- The culture's layout preference bends all of this: ring around a plaza, rows along a river or shore, terraces on slopes, a compound with a wall.

**The land changes as people use it** (a per-tile ground overlay, generalising `setCleared`):
- **Paths from foot traffic:** a wear field per tile turns grass into a trail, then a path, then a road. Paths plus the materials layer let roads, bridges and fords emerge later.
- Fields go on fertile, flat ground near water; fallow fields regrow through the ecology sim.
- Clearings appear where wood is cut, so forests visibly retreat around old settlements.
- Middens and burnt patches persist after a camp is abandoned. Later groups and archaeology-like discoveries can find them.

**Growing, splitting, dying:**
- Crowding, feuds or a failing food supply cause a group to split (factions, Phase 4). The splinter founds a new site nearby: daughter villages.
- Settlements are abandoned after disaster, famine or a better spot. Seasonal camps empty and refill each year.

## 4. Actions inside a settlement

People keep the animals' state machine and utility scores, plus a **job board** fed by the settlement's needs.

**Work, by era:**
- **Band:** gather plants, roots and shellfish; hunt (as individuals or a drive with the group); scavenge carcasses (the existing carcass system); carry water and firewood; tend and carry fire; knap stone; scrape hides; make cordage; build a windbreak or bed; look after children.
- **Camp:** fish (weirs, nets, hooks); smoke and dry meat; dig and fill caches; sew clothing; build tents and pit houses; prepare ochre; make art.
- **Hamlet/Village:** clear, till, sow, weed, guard and harvest fields; thresh and grind; make pottery (dig clay, shape, fire in a kiln); weave; herd and pen animals (domestication plan); build and repair; carry water from the well.
- **Town:** specialist trades and supply chains (ore → smelt → smith → tools), trading trips between settlements, guards, building projects that take seasons.

**Social life:**
- Storytelling at the evening fire, where knowledge passes on (more with fire and light).
- Teaching apprentices; children playing and copying adults, which is how skills start.
- Shared meals, and feasts after a big hunt or harvest.
- Burials and ancestor rites.
- Seasonal festivals at sacred sites, where bands meet, swap partners and ideas, and trade.
- Courtship and pair bonds; gift exchange.
- Disputes, fights, exile; councils.

**Buildings are not just decoration:**
- They have slots (sleeping spots, work spots, storage piles) and inventories you can see: wood stacks, hides on frames, pots, drying fish.
- They wear out: rain, snow load and storms damage roofs, rot sets in, and owners repair.
- Fire can spread between thatched roofs. Floods follow the river data, and wildfire comes out of dry summers.
- Animals raid stores, and rival groups raid.

**Making it visible:** smoke from hearths, figures at work spots holding the right tool, worn paths, middens growing, graves accumulating. Each person's intent and memory log explains what they are doing and why.

## 5. Data model (sim side, pure TS)

- `Settlement`: id, type, culture id, member list, building list, stockpiles by resource, zones (plaza, fields, midden, graves, pens), claimed tiles, local memory (good spots, dangers), knowledge it holds.
- `Building` instance: function type, part recipe and appearance seed, tile footprint, construction stage (0–3, already drawn) and condition, slots, inventory, owner/family, built-on day.
- Per-tile layers (typed arrays): `occupant` (building id), `wear` (foot traffic), `ground` overlay (path, field, midden, burnt, clearing), `materials` (deposits).
- `Culture`: a vector of preferences plus palette and motif seeds; inherited, drifting, mixing.
- Catalogs stay pure data: functions, parts, materials, tools, recipes (inputs → outputs, tools needed, time, skill).
- The renderer reads building instances and ground layers from snapshots and draws them from parts, with procedural art as today.

**Tests:**
- Conserved stockpiles (nothing from nothing).
- Buildings only on valid tiles, no overlaps.
- Determinism.
- Paths form where people walk.
- A camp abandoned for N years decays.
- A settlement on a floodplain floods.

## 6. Milestones (each playable and screenshot-able)

1. **Band:** about 15 people with needs; gathering, scavenging and hunting in the existing animal sim; sleep at a fire or in a rock shelter (worldgen adds caves and overhangs). Seasonal moves; camps leave traces. Fire as a carried ember.
2. **Materials and the building grammar:** a materials layer, the parts-based building generator, windbreaks, lean-tos and tents in 3–4 regional styles, with a debug page like `?buildings`.
3. **Camp life:** caches, drying, knapping and hide chains, fishing, paths from wear, middens, burials, storytelling and knowledge transfer.
4. **Settling down:** pit houses, then houses; fields and pens (domestication plan); site selection and layouts; culture vectors and their visible differences.
5. **Villages to towns:** specialist chains, repairs and decay, fire and flood events, multiple settlements, trade, splitting into daughter villages.
6. **Many cultures:** migration, contact, mixing, conflict, ruins of earlier peoples.

## Questions for Adrian

- **Who builds?** Recommendation: fully emergent (people decide). The player, as a character later, can persuade or lead, but there is no build menu. That fits VISION's "you try to lead, they decide whether to follow".
- **Era renumbering:** making Camp era 1 → 0..4 changes `roles.ts`, `buildingTypes.ts` and the demo. Fine to change?
- **Scale:** one band at the start, or several bands on the island from day one (which gives contact and mixing earlier)?
