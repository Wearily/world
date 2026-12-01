# Settlements, building and town life — plan

Status: plan (2026-12-01). Nothing here is built yet. It replaces the "building catalog becomes real" line in Phase 3/4 of `ROADMAP.md`.

## Goals

1. **Start at the real beginning.** The first humans own nothing but what they carry: no tents, maybe not even fire.
2. **Towns grow; nobody places them.** People put things where their needs, the land and their culture say. The player (later an embodied character) influences, but doesn't drag-and-drop.
3. **Lots of variation.** Two settlements of the same age look and work differently because of terrain, materials, climate, culture and history.
4. **A town is busy.** Visible daily life: work chains, social rituals, repairs, events. Every person's reasons can be inspected (VISION: legibility).
5. **One people.** The game starts with a single founding group. There are no other cultures to meet. All later diversity — factions, leaders, rival settlements, different customs — grows *inside* that group and its descendants.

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

**c. Tradition.** The founding group has one shared tradition (a vector of preferences). It drifts slowly. When a faction splits off and founds its own settlement, the tradition forks: the two drift apart under different land, leaders and experiences, so daughter settlements become recognisably different over generations. Nothing comes from outside. It covers:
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

**Settlement types** (all founded by the one people and its offshoots, with people moving between them):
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
- what the tradition prefers, and what the leader wants
- memory ("we wintered here before")

**Placing things inside a settlement:**
- The hearth comes first, then sleeping places around it, then work spots (knapping floor downwind, butchery away from sleeping, drying racks in sun and wind), then storage near homes. Middens and latrines go downhill and downwind, graves at the edge.
- Families cluster. Newcomers fill gaps, or start a new cluster if crowded.
- The tradition's layout preference (and later the leader's or a faction's) bends all of this: ring around a plaza, rows along a river or shore, terraces on slopes, a compound with a wall.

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
- Seasonal gatherings at a sacred site where the group's families — later its separate settlements — come together: feasts, pairings, gift exchange, settling disputes, choosing leaders.
- Courtship and pair bonds; gift exchange.
- Disputes, fights, exile; councils.

**Buildings are not just decoration:**
- They have slots (sleeping spots, work spots, storage piles) and inventories you can see: wood stacks, hides on frames, pots, drying fish.
- They wear out: rain, snow load and storms damage roofs, rot sets in, and owners repair.
- Fire can spread between thatched roofs. Floods follow the river data, and wildfire comes out of dry summers.
- Animals raid stores; later a hostile faction or a split-off settlement may steal or raid.

**Making it visible:** smoke from hearths, figures at work spots holding the right tool, worn paths, middens growing, graves accumulating. Each person's intent and memory log explains what they are doing and why.

## 5. Politics: one group, many interests

Politics emerges from people, not from a menu. Everyone has relationships (opinion of each other person), a values vector, kin, and interests that follow from their work and status.

**Cooperation.** The default at the start: a band survives by sharing food, hunting together, keeping the fire, defending each other. Shared projects (a drive hunt, a pit house, a palisade, a field) need people to agree and show up; whether they do depends on relationships and on who asks.

**Factions.** Groups of people with aligned values and interests, found by clustering relationships and values (Phase 4 plan). They form around:
- kin (families and lineages)
- work and interests (hunters vs farmers, herders vs field-owners, crafters)
- values (tradition vs change, sharing vs ownership, war vs peace)
- age and status (elders vs the young)
- a person (followers of a charismatic hunter, the leader's favourites)

**Leadership.** Who leads, how they got there, and whether others accept it (legitimacy):
- no formal leader: decisions by talk around the fire; respected elders and skilled hunters carry weight
- a "big man": status from generosity and success; lasts while the feasts and hunts go well
- a chief: inherited or chosen, controls stores and land, settles disputes
- later: a council of family heads, a priesthood with its own claim, a king with guards
Leaders set priorities (where to camp, what to build, whether to fight), and people decide whether to follow. Succession on death or failure: a vote at a gathering, inheritance, or a fight.

**Political systems drift** with population, surplus and events — e.g. band consensus → big man → chiefdom → council or kingship or theocracy — and can fall back after a famine, a defeat or a leader's death. No fixed path.

**Conflict**, escalating:
- disagreements, gossip, refusing to work with someone
- disputes over food, mates, land, insults; settled by elders, a leader, a fight, compensation
- feuds between families; theft
- exile of troublemakers
- **fission:** a faction leaves and founds its own settlement (this is how the second settlement appears)
- coups, and later raids or wars between settlements founded by the same people

**Norms and law.** Taboos and customs at first (what you don't eat, how you share a kill), then explicit rules a leader or council sets, enforced or not. Breaking them affects reputation and relationships.

Everything is logged per person: who they support, why, what they resent.

## 6. Between settlements: roads and trade (later, and only sometimes)

Once the people have split into several settlements:
- **Relations** between them are political: allied, kin-friendly, tributary, wary, hostile. They come from the factions that founded them, their leaders, and history.
- **Trade** happens when it pays and relations allow: settlements on different land have different surpluses (flint, salt, fish, grain, hides, metal). Traders carry goods along routes; exchange starts as gift-giving at gatherings and becomes regular exchange, later markets.
- **Roads** are not built by decree: repeated trips wear trails (the `wear` field), and busy trails become paths, then, with the knowledge and a leader to organise it, built roads, fords and bridges.
- **Sometimes nothing:** isolated, self-sufficient or hostile settlements stay unconnected. Roads fall back into grass when trade stops.

## 7. Defences: walls, forts and fortresses (only when a settlement feels threatened)

Defences are not a stage every settlement reaches. A settlement builds them when it **feels threatened**, in proportion to the threat, and lets them decay when the threat goes away.

**Threat memory.** Each settlement keeps a memory of harm and danger, fading with time. Leaders and factions weigh it against cost and labour: a cautious leader builds early, a bold one late; a poor settlement may not manage it at all.
- **Predators:** people mauled, livestock taken, stores raided (wolves, bears, big cats, crocodiles at the waterside).
- **Nature:** floods (river data), storms, wildfire, deep winters.
- **People:** raids, theft and killings by a hostile faction or a split-off settlement of the same people (§5–6). This is the main driver of real fortification.

**What gets built, by era and threat:**

| Threat | Band / Camp | Hamlet / Village | Town |
|---|---|---|---|
| Predators | Fire kept all night, thorn-brush ring around the camp, sleeping in caves or up high | Thorn corrals, wattle fences and stone folds for livestock, guard dogs, spears and slings, traps, herders with the flock, culling hunts against a pack that keeps taking stock | Byres and stables inside the walls, organised hunts |
| Nature | Camp on high ground, out of the floodplain | Raised floors and stilts, flood banks, firebreaks | Dykes, drained land, stone buildings |
| People | Lookouts, hiding stores, moving away | Ditch and bank, palisade, watchtower, a gate | Stone walls, towers, gatehouses, a citadel or hillfort; later a fortress |

**Siting.** A threatened people choose (or move to) defensible ground: hilltops, spurs, river bends, peninsulas, islands in lakes, cliff edges. This uses the terrain and elevation (passability, cliffs). A fortress might stand apart from the town it protects, or a whole village might move uphill into a hillfort.

**What defences do in the sim:**
- Walls and fences block animals and raiders except at gates; gates close at night or when raiders are seen.
- Watchtowers extend how far threats are seen (earlier warning, people flee inside).
- Ditches and banks slow attackers; garrisons fight from walls; a fort holds the stores in a siege.
- They cost wood, earth and stone and many work-days, and need upkeep: a palisade rots without repairs.

**Variation:** materials decide the look (thorn, wattle, timber, earth, dry stone, mortared stone); tradition and leaders decide the shape (ring, rectangle, following the contour, multiple rings). Old forts become ruins after peace, and later generations reuse them.

## 8. Belief and religion

Belief is how people explain the world they live in, and it grows out of the same things as everything else: their surroundings, what happens to them, what they know, and their politics. Each island's people end up with their own faith because their land and history differ.

**Where beliefs come from (generated from experience, not picked from a list):**
- **The land:** the striking features they live with become spirits or sacred places: the great lake, a lone peak, the cave they wintered in, a hot spring, a reef, an old grove, the river that floods.
- **Animals:** the animals that matter to them become totems and guardians: the deer that feeds them, the bear that kills them, the wolves they compete with, the salmon run. Which animals depends on the island's cast (`fauna.ts`).
- **Events:** a flood, drought, plague, eclipse-like event, a terrible winter or a great hunt is remembered and explained ("the river spirit was angry"), which creates rites to appease or thank it.
- **Death:** ancestors and the dead; burial customs; graves and cairns become sacred.

**Stages, aligned with knowledge and society (not fixed; a people can mix or regress):**
1. **Animism (Band):** spirits in places, animals, weather, fire. No specialists; anyone may hold a belief. Practices: offerings, respect rituals after a kill, taboos, cave paintings, burial with goods.
2. **Shamanism and ancestor cults (Camp / Hamlet):** a shaman or elder mediates with spirits; healing, trance, divination; seasonal rites; sacred sites (painted caves, springs, groves).
3. **Fertility and seasonal religion (Village):** with farming and herding: earth and sky, rain, harvest, the calendar (built on observing the sun and stars, which is a knowledge chain); standing stones, shrines, feasts.
4. **Organized religion (Town):** priesthood, temples, a pantheon or one high god, written myths (with writing), law and morality tied to religion, pilgrimage, tithes.

**What belief does in the sim:**
- **Behaviour:** taboos (never hunt the bear, never fish the sacred lake) protect species and places, a visible effect on the ecology. Rites and feasts take time and food. Holy days are rest days. Burials take effort and create sites.
- **Response to disaster:** in a drought, people make offerings, move to a holy place, blame someone, or turn to a new belief or leader.
- **Knowledge:** beliefs spread like knowledge (taught at the fire, by shamans and priests) and can be lost; myths carry real knowledge (where the floods come, which plants heal).
- **Politics:** shamans and priests are a source of power beside chiefs: alliances, rivalries ("a rival power to the hall"), legitimacy for rulers. Factions can split over belief (schisms, heresies, reform movements); a daughter settlement's tradition and faith drift apart.
- **Building:** sacred sites, burial mounds, standing stones, shrines, temples, made from local materials like everything else.

**Data model:** `Belief` {subject (place / species / phenomenon / ancestor / deity), attitude (revere, fear, appease, thank), origin event, practices (offering, rite, taboo, festival), strength}, held per person with a share per settlement; `SacredSite` {tile, subject, built structures}; a settlement's `Faith` is the cluster of its people's beliefs, with roles (shaman, priest) and institutions as it organises.

## 9. Data model (sim side, pure TS)

- `Settlement`: id, type, tradition, threat memory, defences, founding faction, leader/polity, relations to other settlements, member list, building list, stockpiles by resource, zones (plaza, fields, midden, graves, pens), claimed tiles, local memory (good spots, dangers), knowledge it holds.
- `Building` instance: function type, part recipe and appearance seed, tile footprint, construction stage (0–3, already drawn) and condition, slots, inventory, owner/family, built-on day.
- Per-tile layers (typed arrays): `occupant` (building id), `wear` (foot traffic), `ground` overlay (path, field, midden, burnt, clearing), `materials` (deposits).
- `Tradition`: a vector of preferences plus palette and motif seeds; drifts, forks when a settlement splits off.
- `Faction`: members, shared values, grievances, leader; recomputed periodically from relationships.
- `Polity`: leadership form, current leader(s), legitimacy, norms/laws, succession rule.
- Per person: relationships (opinion per known person), values, kin, status, allegiance.
- Catalogs stay pure data: functions, parts, materials, tools, recipes (inputs → outputs, tools needed, time, skill).
- The renderer reads building instances and ground layers from snapshots and draws them from parts, with procedural art as today.

**Tests (also):** relationships and legitimacy bounded; a split moves people and stock without loss; trade conserves goods.

**Tests:**
- Conserved stockpiles (nothing from nothing).
- Buildings only on valid tiles, no overlaps.
- Determinism.
- Paths form where people walk.
- A camp abandoned for N years decays.
- A settlement on a floodplain floods.

## 10. Milestones (each playable and screenshot-able)

1. **Band:** about 15 people with needs; gathering, scavenging and hunting in the existing animal sim; sleep at a fire or in a rock shelter (worldgen adds caves and overhangs). Seasonal moves; camps leave traces. Fire as a carried ember.
2. **Materials and the building grammar:** a materials layer, the parts-based building generator, windbreaks, lean-tos and tents in 3–4 regional styles, with a debug page like `?buildings`.
3. **Camp life:** caches, drying, knapping and hide chains, fishing, paths from wear, middens, burials, storytelling and knowledge transfer.
4. **Settling down:** pit houses, then houses; fields and pens (domestication plan); site selection and layouts; the tradition and how it shows.
5. **Politics:** relationships, factions, leaders and legitimacy, disputes and norms, fission into a second settlement with a forked tradition.
6. **Villages to towns:** specialist chains, repairs and decay, fire and flood events.
7. **Between settlements (sometimes):** relations, raids or alliances, trade routes, roads worn in by traffic.
8. **Defences:** threat memory, thorn rings to palisades to stone walls and forts, defensible siting, gates and garrisons.
9. **Belief:** beliefs born from places, animals and events; taboos and rites; shamans; sacred sites; later priesthoods, temples and schisms.

## Questions for Adrian

- **Who builds?** Recommendation: fully emergent (people decide). The player, as a character later, can persuade or lead, but there is no build menu. That fits VISION's "you try to lead, they decide whether to follow".
- **Era renumbering:** making Camp era 1 → 0..4 changes `roles.ts`, `buildingTypes.ts` and the demo. Fine to change?
