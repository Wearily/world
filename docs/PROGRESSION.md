# Progression: from the first band to whatever comes after us

Status: vision and plan (2026-12-03). §1–3 are the rules every new feature follows. §4 is the era map. §5 is the build order.

## 0. Why this exists

By year 120 every settlement looked the same: thatched cones in a ring, the same plots, the same racks. Three things caused it:

- **One line of discoveries.** Every band climbed the same ladder.
- **One form per building.**
- **One layout.**

Nothing in a band's land or history could make it live, build or think differently. This doc fixes the frame so new content adds *divergence*, not just more rungs.

## 1. The three rules

1. **Everything has a cause you can point at.** A discovery, a custom or a house form comes from something on the map or in the chronicle:
   - **Environment:** stone, clay, ore, timber, reeds, sea, river, climate, the animals present.
   - **Need or pressure:** hunger, cold, crowding, enemies, disease, a dry well.
   - **Practice:** what the band spends its days doing. Fishers find boats; herders find milking.
   - **Contact:** learned from neighbours, traders, captives, gatherings.
   - **Events:** a flood, a plague, a raid, a great leader, a famine.

   The chronicle says why ("…because the hill stone near X runs green"). The Knowledge modal says how it was found.
2. **Nothing is guaranteed and nothing is universal.**
   - Bands on the same island diverge, because their land, practice and history differ. Two islands diverge more.
   - Some branches exclude or crowd out others. A band of seafaring traders may never plough; a herding people may never build a town.
   - Knowledge can be **lost** (its holders die untaught, a city falls), and a people can **slide back**.
3. **Eras are labels, not gates.** An era names what a people knows and has built. Neighbours can be eras apart. A town can sit next to foragers who trade with it, raid it, or are absorbed by it.

## 2. What makes a people different (the divergence engine)

Each band, later each settlement or polity, carries a **culture**: a few slow-moving quantities with a cause behind each one.

| Part | What it is | Where it comes from |
|---|---|---|
| **Ways** (practice) | sea, herd, field, hunt, war, trade, craft, faith: how much of their life goes into each (0..1, slow) | the hours members spend on each task, herds kept, raids made, goods exchanged, shrines and rites; decays if dropped |
| **Land** | what is in reach: timber, stone, clay, reeds, ore, sea, river, climate | worldgen + ecology, around their home |
| **Tradition** | customs that drift: burial, cousin marriage, talking quarrels out, layout preference, house plan, decoration | founding band, forks on every split, drifts with leaders and events |
| **Polity** | who decides: council of elders, big man, chief, priest, king, assembly | size, wealth gap, war, faith, history (a famine leader, a conquest) |
| **Memory** | grudges, alliances, sacred places, old homes, what the ancestors did | the chronicle |

These four inputs feed everything else:

- **Discoveries** get a rate bias. A band whose life is half fishing finds sails ten times sooner than an inland herding band, which may never find them at all.
- **House form** (§3) and **layout** come from land, climate and tradition, so the same house knowledge looks different on a stony coast, in a forest, on a marsh and in dry country.
- **An identity** shows in the Bands modal: *fisher folk, herders, farmers, hunters, raiders, traders, temple people, smiths*. A band can carry two. It shifts when practice shifts.
- **Behaviour:** war ways raise raid chances, trade ways raise trader trips, faith ways build shrines sooner, herd ways move with the grass.

## 3. Settlements change shape with time and people

| Stage | Layout | Cause |
|---|---|---|
| Band camp | shelters round the hearth, leeward | fire, wind |
| Hamlet | **ring** (open plaza), **row** (along a shore or river bank), **cluster** (family compounds), **scatter** (farmsteads among fields) | tradition × terrain: a shore or bank pulls houses into a row; flat open farmland scatters them; a feud-ridden or herding people builds compounds |
| Village | ring or row, now with a **lane** through it, a shared yard, granary, well, shrine | size; a well or shrine becomes the centre |
| Town (Bronze) | **streets**: houses in blocks along two crossing lanes, a market space, a wall with gates | planning knowledge + a ruler or council that can lay it out; a palisade becomes a wall |
| City (Iron, Classical) | grid or organic (by tradition); quarters by trade; temple district; harbour | law, surveying, crowding, trade |
| Later | suburbs, rail lines, then roads for vehicles, then towers | the technology of moving people |

**House form = plan × wall × roof**, picked from what is to hand when a people first builds, then inherited and drifting:

| Land | Typical form |
|---|---|
| Forest | timber, rectangular, steep gable roof of thatch or shingle |
| Open grassland, river plain | wattle and daub, round, conical thatch (the current house) |
| Stony or cold | dry stone, round or oval, turf or thatch roof |
| Marsh, shore with reeds | reed, beehive or barrel-vaulted, on raised floors near water |
| Dry country | mud brick, square, flat roof |
| Cold and treeless | turf over a timber or bone frame, half sunk |

The long form (longhouse or hall) follows the same materials. A timber hall in a forest is not a daubed hall on the plain.

## 4. The era map

Each era lists its **branches**: alternative ways of life, not all taken. Each discovery lists its **cause**. Bold means a mechanic that changes play, not just a number.

### Built so far (0–4)

- **0 Band:** fire, spears, lean-tos, gathering, hunting, fishing, embers.
- **1 Camp:** tents, drying, bow, dogs, pit houses, pottery, tending, sowing, canoes (fishers on a lake or the sea), healing herbs. A camp becomes a base in one of two ways: a winter camp with pit houses (cold country), or a rich place the band keeps returning to (warm country, fish and nuts that never fail).
- **2 Hamlet:** houses, herds, granary, milking, palisade, standing stones, fields.
- **3 Village:** kiln, longhouse, ard, weaving, well, copper, shrine.
- **4 Chiefdom:** hereditary chief, tribute, thralls.

Also built:
- Trade, feuds, raids, captives, peace and blood prices.
- Outbreaks.
- Fission under pressure (crowding, hunger, discord, season).

### 5 Bronze Age: towns, rulers, metal

- **Bronze:** copper plus tin. **Tin is rare by design.** Most islands have none or a single source, so bronze means *trade routes to whoever holds the tin*, or doing without it:
  - arsenical copper: worse, and it sickens the smiths;
  - staying with stone and copper.
- **The wheel and the cart:** needs oxen (bison or aurochs in the herd), flat land and timber. Carts make roads matter: worn paths become roads.
- **Riding:** only if horses live on the island. Gives raiding reach, a herding range and messengers. Horse peoples are a branch of their own.
- **Sail:** comes from canoes plus weaving (sailcloth), on the sea. Gives coastal trade and fishing far out. Seafaring peoples are a branch.
- **Tallies → marks → proto-writing:** needs stores to count (a granary) and a chief or temple to count for. From here, **knowledge stops dying with people**: it lives in the records of the settlement.
- **Temples and priests:** faith ways at a shrine with a big village. A **theocracy** branch.
- **Walls and hillforts:** war ways plus hills or stone.
- **Markets:** trade ways plus a crossroads of paths.
- **Specialists:** smiths, potters, traders and priests who don't forage or farm, fed from the store. Social rank begins: a **wealth gap**.
- **Irrigation:** a dry climate plus a river plus fields. **Terraces:** hills plus fields plus crowding.
- **Polities:** chiefdom → petty kingdom (a war leader who keeps the war band), temple state (priests hold the stores), merchant league (trade ways, many small towns), or still a confederacy of villages.

### 6 Iron Age and the classical world

- **Iron:** bog iron (marsh) or hill ore, plus a hot enough furnace from the kiln and smithing line. It is common, so weapons and ploughs reach everyone. This undoes the bronze elites, a historical levelling.
- **Writing:** the alphabet (a trading people's simplification), or remaining ideographic. **Law codes.**
- **Coinage:** trade ways plus metal plus a ruler to stamp it.
- **Roads, bridges, harbours, aqueducts, mills.**
- **Philosophy and schools:** literacy plus surplus plus peace.
- **Branches:** kingdom → empire (conquest), republic (assembly of landholders), city-states, and nomad confederacies against settled states.

### 7 Medieval

- Heavy plough and three-field rotation, horse collars, windmills and watermills.
- Castles and manors (the land held by fighters), monasteries and scholars, guilds and towns with charters.
- The compass, the printing press (late in the era).
- **Branches:** feudal (land for service), centralised (a crown and its officials), theocratic, merchant republics.
- **Plague** returns at city scale.

### 8 Early modern

- Gunpowder, which ends the castle.
- Printing, which makes knowledge spread fast.
- Ocean ships, banking, science, a calendar and clock.
- States with standing armies.
- On a single island: the coast towns versus the interior, enclosure, the first manufactories.

### 9 Industrial

- **Coal**, if the island has it; otherwise charcoal (forests vanish), water power and late peat.
- Steam, then railways, factories and mass towns.
- **Pollution, deforestation and diseases of crowding feed back into the ecology sim.**
- Branches: free-market or state-led; labour unrest; reform or revolution.

### 10 Modern

- Electricity, engines, cars and roads, flight, radio, mass medicine (antibiotics: outbreaks lose their sting), mass politics, world wars in miniature (island wars).
- **Branches:** democracy, one-party state, monarchy kept.

### 11 Information

- Computers, networks, global trade.
- **The environment bill comes due:** climate, fisheries collapse, extinctions, all from the sims already running.

### 12 After us (speculative, many branches)

- Clean power or collapse.
- Automation and AI (fits the LLM characters), arcologies, rewilding.
- Space launch from the island.
- A dark age (collapse → back to villages, with ruins of the old world).

None of these is required. A seed may end in a collapse that returns the island to farming villages among ruins. That is a valid, interesting history.

## 5. Pacing and simulation scale

**The problem:**
- A year is 40 days and about 16 minutes at 1x.
- The Neolithic to now is about 10,000 years.
- Tracking every person every tick doesn't scale to towns of thousands.

**Decided (Adrian, 2026-12-03):**
- **Compressed history is the default, but not extremely compressed.** There is also a slower option, and one at close to real pace.
- **People at scale are simulated efficiently** by grouping or simplifying them, without losing the logic.

**Pace (built):** `Society.pace` multiplies invention chances from the settling-down era on: pit houses, dogs, pottery, sowing, houses, the village-era discoveries and every `TECH_RULES` rule. Everyday life (food, births, illness, walking) runs the same at every pace, so only the march of eras changes. It is set under Settings → Pace of history (saved in the browser, or `?pace=0..3`) and in `bandsim --pace=x`:

| Option | Multiplier | Feel |
|---|---|---|
| Quick | 2 | eras in decades (testing, impatient play) |
| **Compressed** (default) | 1 | eras in a few generations |
| Slow | 0.35 | an era takes centuries |
| Historical | 0.03 | foragers for thousands of years |

Innovation also rises on its own with population, contact and records, because more people roll the dice and writing keeps what they find. The default will be tuned from long runs, aiming at bronze around game year 250–400 on a tin island rather than 150.

**Simulation LOD (design, next):**
1. **Cheap wins first.** Measured 2026-12-03, at 400 people in 4 bands:
   - People cost ~1.1 ms/tick (~3 µs per person per tick); animals ~1.8 ms; ecology ~0.25 ms.
   - **At the current cap (400) people are not the bottleneck; animals are.**
   - The daily tick spiked (~80 ms) because the split check built a family-opinion table on every call. It is now weighed only every third day, over member lists: about 30–50 ms worst.
   - What breaks past 400 people:
     - `opinion` is a dense N×N matrix (5,000 people = 100 MB): it must become sparse (each person's ~30 strongest ties).
     - `stepBand` loops over everyone once per band (O(people × bands)): use per-band member lists.
     - `bandRelations` counts kin across bands in O(people²).
2. **Home-day people.** In a settled band past about 40 people, members whose day is spent at home are not steered tick by tick. That covers fields, gathering near home, crafts, building, childcare and the old. Instead their day resolves once, from the same ecology fields and the same per-day yields as the full model: the food they bring in, wood, water, wear on the home paths, fatigue and needs. They stay individuals, with age, family, health, knowledge, opinions and diary; only their footsteps are skipped. The renderer animates them as puppets walking between home and their work spot, so a village still looks alive.
3. **Always full:** leaders, chiefs, hunters and hunting parties (they meet real animals), fishers out, traders, visitors, scouts, war parties, people on a trek, and anyone fleeing or fighting.
4. **Deterministic.** Which people are simplified depends only on the sim state (band size, era, task), never on the camera, so the same seed still gives the same history.
5. **Checked by a test:** the same seeds run all-full and with LOD must give food, births, deaths and discoveries per year within about 15%.
6. **Later, cohorts:** for cities (eras 7+), an ordinary townsperson becomes a count in an age × sex × trade cohort. Notable people stay individuals, and people are drawn from the cohort when the story needs them.

## 6. Build order

1. **Culture engine** (ways, identity, house form, layout). ✓ `culture.ts`
2. **A materials layer in worldgen:** ✓ `materials.ts`, `WorldData.ore` bits: copper (hills), tin (0–2 lodes per island, none on about a third), iron (red hills, bog iron), coal (half the islands), clay (river and lake banks), salt (dry warm shores, salt marsh). Building stone, timber and reeds come from `landAround` (culture.ts).
3. **The tech engine:** ✓ `tech.ts`: each discovery is a rule turning a `TechCtx` (land, ore near home and near friends, ways, size, herd, chief, store, raids) into a daily rate plus the chronicle's "why". Knowledge storage is `Society.kx` (4 words per person: knows, knows2, TECH…); `T[key]` indexes `ALL_KNOWLEDGE`. Older discoveries still live in people.ts and migrate gradually.
4. **Era 5 content:** first pass ✓: bronze (own tin or a friend's), arsenical copper (no tin in reach), wheel (oxen, flat land, timber), riding (wild horses), sail (canoe + cloth, sea folk), salt, cheese, ale, tallies → writing (records keep what the dead knew), temple, market, stone walls, irrigation (dry + river), terraces (hills), streets. Effects: raid strength, spoilage, crops, build time, trade reach. A band with a temple, market or wall plus bronze, arsenical copper or writing is a **Town** (era 5). Also built: **polities** (a warlike chiefdom with metal → kingdom: stronger raids, tribute from further off; a temple people → temple keepers hold the store: less spoilage, fewer splits, slower revenge; market towns with friendly market neighbours → a **league**: no raids among members, more trade). **Roads:** with the wheel, the busiest paths within 30 tiles of home become gravel roads (25% faster to walk, slow to fade). **Specialists** (smith, potter, priest, trader) in settled villages of 30+ with a smithy, kiln, temple/shrine or market and food to spare: fed from the store, they work at their building all day. Smiths give better blades and tools (raid strength, crops), potters less spoilage, priests the rites (mood, faith), traders more trade trips. They gain standing (the first gap between those who work the land and those who don't), and a lean year sends them back to the fields.
5. **The simulation LOD** (§5): cheap wins, then home-day people, then cohorts.
6. **Era 6, iron and the classical world:** first pass ✓ (tech.ts): iron (iron ore near or a friend's + the kiln line + metalworking: the best blades and ploughshares), the alphabet (writing + traders or sea folk: more readers of the records), written law (quarrels to judges, feuds end sooner, bands hold together), coinage (market + metal + a ruler: more trade), the water mill (wheel + grinding + river), harbours (sail + coast + a town: trade reach), aqueducts (streets + stone + a big town: half the outbreaks, less crowding death), schools (alphabet + food + ten years of peace: faster invention). **City** (era 6): a town with iron and letters, law or money, 60+ people. Polities: **empire** (a king with 2+ tributaries and iron or horses: tribute from further and bigger neighbours), **republic** (a lawful town with a peaceable leader: an assembly, no tribute, fewer raids, happier), **horse lords** (riding herders: raid from far off). Gates count years by √pace. Not yet: bridges, the buildings drawn on the map (mill, harbour, aqueduct are effects only).
7. **Era 7, medieval:** first pass ✓: heavy plough, crop rotation, windmill, castles (hold home ground), monasteries (nurse outbreaks, keep writings), guilds (more smiths count), the compass, printing; **plague** in cities of 100+; **Borough** (era 7); **feudal** lordship (a king with a castle and vassals, before money: vassals pay without grudge) and **crown** (law + money + writing: officials). Not yet: manors as structures, charters, scholars as a craft.
8. **Era 8, early modern:** first pass ✓: gunpowder (castles stop counting for much once anyone has it), ocean ships and the compass (trade reaches far), banking (more trade, specialists kept on less surplus), science (faster invention, less illness), standing armies, manufactories (more smiths), enclosure (better crops, the commons hedged: unhappy field hands); **Capital** (era 8); **absolute** monarchy (a crown or empire with an army: no say, a little unhappy). The **reformation** (printing in a temple or monastery town: the readers split off, coldly) and **scholars** (a specialist kept by schools and monasteries). Not yet: colonies over the sea (needs boats in the movement code), newspapers.
   Growth past the 400 cap's share: towns draw in the small hamlets round them (synoecism), friends willingly, a king's weak neighbours by force; without it no band on a full island reached the 60–100 people cities need.
9. Later eras, each with its branches written down here first. Before going much further: the LOD (step 5) so the cap of 400 people can rise; later eras need more than a few hundred people to mean anything.
