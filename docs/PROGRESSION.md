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
9. **Next: the cap raise** (`docs/SCALE.md`, stages 0 and A), then the content tracks in §7, in the order given there.

## 7. What comes next: content as the world grows

The eras are the spine; what makes later history worth watching is the world changing under it. Each track below follows the same three rules (§1): a cause you can point at, nothing guaranteed, and eras as labels. Tracks run alongside the eras rather than after them. **Cap** says which stage of `docs/SCALE.md` a track needs.

### Track 1: The land remembers (humans change their environment). Cap: none

- **Wood runs out where people are many** (built: timber per building, firewood and charcoal per home, felled nearest first; gatherers walk further).
  - Houses, firewood, kilns, smelting (charcoal), ships and castles all draw on the woods round home, which ecology already grows.
  - Woods retreat from towns, and wood is fetched from further off (walking is the cost the sim already counts).
  - Wood scarcity pushes peat, then coal where the island has it (era 9).
- **Cleared slopes erode** (built, first pass: the rain washes the soil off hillside fields, so they tire nearly twice as fast unless the band has terraces). *Tried and dropped:* extra runoff from cleared slopes barely moved flood peaks, which come on days the ground is soaked anyway. *Later:* silt from eroded hills feeding the floodplain.
- **Fields tire** (built: fertility per field, fallow staggered, dung and rotation slow it, silt renews; irrigation salts dry fields).
  - Fertility per field falls under the same crop year after year.
  - Fallow, manure from the herd and rotation restore it.
  - Irrigation in dry country salts the soil over centuries; abandoned salty fields stay bare.
- **Game is hunted out** (built: no migrants for a species people hunted to its last; the chronicle records the last one). Big game thins round towns (the fauna counts are real), hunters range further, and the chronicle records the last aurochs or bison of the island.
- **Late:** marshes drained for fields; hedged fields (enclosure, built) visible as hedgerows.
- **What you see:** the forest edge pulling back on the map, brown fallow, abandoned fields, hedges, scrub where a town fell.

### Track 2: Settlements grow a shape (city building). Cap: A

- **Rings round a town** by distance and work (von Thünen): gardens, fields, pasture, the woodlot. They emerge from where people choose to work, not from painting.
- **Quarters** (built: kilns and forges downwind, the market where the worn paths meet, the temple on the old shrine, the castle on the highest ground near, the monastery away from the market, the shrine by the ancestors' stone):
  - smiths and potters at the downwind or water edge;
  - the market at the road junction;
  - the temple precinct at the old shrine;
  - the ruler's hall or castle on the high ground.
- **Walls:** the wall rings the core. Houses spill outside the gates (suburbs), and a later, larger wall takes them in (built: once a third of the households live outside, a wider wall goes up).
- **Roads:**
  - roads between friendly towns become a network;
  - bridges become structures (sim side: a big river is crossable there without swimming), as do fords;
  - harbours with ships at the quay.
- **Houses climb with wealth and era:** daub → timber frame → stone or brick, two storeys in cities, still in the band's own form (§3) (built: `townForm`; towns rebuild daub, reed and turf in stone, brick or timber by their land, cities add an upper storey to long-sided houses, boroughs square round ones; one house at a time; `?houses` shows them).
- **Ruins** (built, first pass): a home left empty loses its roofs within a few years; daub, timber, reed and turf are gone soon after, but stone walls stand roofless for centuries and mud brick for a lifetime or two (`durable`), and a town's temple, market and wall leave broken colonnades and a gapped ring. A band that dies out leaves its home as it stands (before, a dead village stayed "lived in" forever). Ruins remember whose they were and what they show (`Camp.ruin`: walls, streets, temple, terraces, irrigation, writing, aqueduct, from what that people knew when they left). A later band settles in them like any empty home (the walls are the hard part; they roof them again, in the old stone) and, living there, relearns what the ruins show over a decade or so (`oldLore`): the chronicle says whose ruins and how long they stood empty. *Later:* ruins named on the map.

### Track 3: Who has what (life inside a settlement). Cap: A

**Built (first pass):** fields held by households (co-heirs share one), inheritance shared or to the eldest son (chiefs and kings turn to the eldest when there is less than a field per household; plenty turns it back), a married child given a field by parents with plenty, common land allotted to households with none, estates (high born, priest, craftsman, farmer, landless, unfree) with mood, landless younger sons taking up crafts and the cloister, marching first, and leaving to clear land of their own; risings (landless share × hunger) put down by a fierce ruler, heard where there is law or a mild one, or walking out; a chief's death contested by a rival as respected as the heir splits the band in a civil war. Not yet: food by holding (the store is still shared), wealth beyond land, assemblies born of risings.


- **Property:** fields, herds and houses belong to families (houses already carry an `owner`).
- **Inheritance** is a tradition that drifts: all children share, or the eldest takes all.
  - Shared land splinters.
  - Eldest-takes-all leaves landless younger sons, who become soldiers, monks, migrants and colonists.
- **Wealth gaps become estates:**
  - who they are: nobles, priests, craftsmen, farmers, the unfree;
  - mood factors by estate;
  - unrest when the gap and hunger are both high;
  - revolts, and reforms (law, an assembly) that end them.
- **Succession:** dynasties (chief lines exist). A disputed death becomes a civil war, which is a split of the faction kind with armies.

### Track 4: Between peoples. Cap: A

- **Territory** drawn as a claimed area (from `range`), with borders (built: T). Rich spots (a tin lode, salt pans, a ford) become war aims.
- **Diplomacy:**
  - treaties, alliances, and marriages between ruling families (built: alliances against a common enemy, sealed by a marriage of the leading families; allies don't raid each other, share a wrong, and a raider counts allies camped nearby; an alliance ends when trust fails);
  - hostages, and vassals (tribute exists).
- **War with armies** (built: a king or horse lords send half their men with three weeks' food; an open village fights at once, a walled one is besieged until it starves, is stormed, or outlasts the army; the beaten become vassals paying tribute every harvest, tiny ones are taken in; vassals rebel when the overlord weakens, its army is away, or a new ruler has just taken the throne):
  - campaigns that march;
  - sieges where walls and castles buy time against a besieger's supplies;
  - conquest (annexation, built for small neighbours), and rebellions of the conquered fed by grudges;
  - **razing** (built): a conqueror with blood to avenge or a holy war, the more so under a hard ruler, may burn the beaten town instead of taking tribute: the store and goods carried off, young women and children taken captive, the survivors fled to the friendliest people in reach, who take up the grudge (and may find a prophet in it). The town is left a ruin; whoever later settles in it is told whose it was and who burned it;
  - empires that break apart when the centre weakens or the heir is a child (*child heirs built:* a ruling house whose chief dies with no grown heir keeps the seat for the eldest child; the mother, or the most respected adult, rules as regent until the child is 18; vassals rebel as if the ruler were new for the whole regency; a hard regent with no love for the child may set them aside and found a house of their own; `Band.regency`).
- **Trade goods and routes** (built: wares made where the means are, salt from a salt lick once salt is known, metal from smiths near ore, pots from a kiln, cloth from the loom; salt keeps the store and metal arms the fighters only while there is some; traders carry what is scarcest at the other end; routes worn by trade shown on the map (R) and fading unused; busy trade makes a market likelier):
  - goods: ingots, salt, cloth, pots, grain;
  - routes worn by traders and carts, and ships between harbours;
  - prices from scarcity;
  - towns that grow where routes cross.
- **Outlaws** (built, first pass): when a rising of the landless is put down, or in a hungry year in a village with landless men, young unmarried landless men take to the woods as an outlaw band (`Band.outlaw`). Everyone is against them; they pillage stores and herds at worse odds than a hungry village would risk, waylay traders on the paths near their camp (the pack taken, sometimes the trader killed), and take in outcasts no other band will have. Grudges bring the usual revenge raids. Half a generation on, an outlaw band with women among them settles down as a people like any other.

### Track 5: Knowledge as a living thing. Cap: none

- **Archives:** records per settlement (built) can burn when a town is sacked, giving a dark age where knowledge is lost and must be found again.
- **A knowledge map:** where each discovery is known. Ideas travel along trade routes with a delay.
- **People behind ideas:** named inventors and scholars. Books become trade goods (with printing).
- **Literacy:** the share of a band who can read, raised by schools and printing. It feeds invention, law and religion spreading.

### Track 6: Faith and ideas. Cap: A

**Built (first pass):** faiths are objects (`Society.faiths`, `Band.faith`). A hamlet with a standing stone or a shrine reveres what its land presses on it (the lake, the sea, the mountain, the river that floods, a feared killer, a big grazer it then never hunts, or its dead); newcomers to the stone take it up, daughters keep it. Plague, famine or conquest in a village can raise a prophet (purity, sharing, deliverance); missionaries and traders carry revealed faiths, most easily to bands with none or in trouble, and vassals take up their masters' gods. A prophet in a temple town is a heretic and leaves with followers; the reformation gives its readers a reformed faith. Effects: a shared faith warms relations, rival revealed faiths cool them; purity keeps out some contagion; sharing sends food sooner; deliverance wages holy war and rebels against masters of another faith; a holy site at home brings the temple sooner. The faith map (F) colours each band's land by its faith. Not yet: per-person belief, festivals, pilgrimage.


- **Religions as things in the world:**
  - founded by a prophet (a notable person, in a crisis: plague, conquest, famine);
  - spread by missionaries and traders;
  - holy sites that grow (standing stone → temple → cathedral) and festivals.
- **Splits:** heresies, schisms (the reformation, built), and wars of religion.

### Track 7: Hazards and turning points. Cap: none

- **Climate** *(built, first pass):* the cold of the age (`climateCold` in climate.ts, from the seed and the day): a cold spell of a few decades every century or two (longer snow, shorter summers, harsher winters for people and animals) and, about one year in a hundred, a year without a summer behind a far volcano's haze. Crops lose a share to drought (the slow wet/dry anomaly; irrigation saves most of it) and to cold through the summer, and some years to a late frost (much likelier in a cold age), blight (likelier in a wet year) or rain at the harvest. A home that brings in under about half a crop has a lean year: the chronicle says why, people eat the seed grain when the store runs out (half the fields lie unsown next spring), a mild overlord lets the tribute go and a hard one takes it anyway (a grudge), and small neighbours bring no gifts. Starving families with no kin to go to give themselves to a chief's household or a town as bondsmen (unfree, working for their bread), and a market town with grain to spare sells it to a hungry neighbour for goods. Cold years and failed harvests are marked on the History strip. *Later:* famine foods, prices.
- **Fire** in dense thatched towns, leading to stone-building rules. *Built (first pass):* a hearth spark catches a roof in a settled home of 6+ houses (thatch and reed most, shingles less, turf and flat clay hardly; stone and brick walls stop it inside; a well helps); a great fire (≥ 30% of homes) has the town rebuilt in what does not burn (`townFire`). Raiders who win set fire to the beaten home (`sack`) and burn written records.
- **Wildfire** *(built, first pass):* lightning in the dry season (more in a drought) and camp fires that get away in dry wind start fires that run downwind through dry grass, scrub and woods (`src/sim/wildfire.ts`, `eco.fire`/`eco.char`); rain puts them out; burnt ground is black and greens again over a year or so. Animals flee it; it burns what catches in a camp it reaches, and the crops in the fields; people caught in it are burned.
- **Beasts** *(built, first pass):* a hungry big hunter may stalk someone alone away from camp (more at night, children more), springs, and mauls; an adult with a spear fights back and sometimes kills it; company and a lit fire drive it off. A beast that kills twice is a man-eater: the band's spear-holders hunt it. Cornered predators maul hunters, big game gores them.
- **Plague waves** *(built, second pass):* sicknesses are named and remembered by the island (`s.ills`): the everyday fevers and fluxes, the childhood rashes and coughs (deadly to children), a pox from each kind of penned beast, the marsh fever that rises in summer round warm marshes, and a city's plague. Whoever lives through one is safe from it for life (`s.had`, a bit per sickness), so an outbreak that comes back finds only those born since: childhood sicknesses return a generation apart, and a band where nearly everyone has had it shrugs it off. They spread by visits, gatherings and traders as before, and come home with war parties from a sick enemy. The person card lists what someone has lived through. *Later:* quarantine and shut gates (era 7+), sicknesses carried over the sea.
- **Strangers from over the sea** (eras 6–8): ships arrive from off the map to trade or raid, and bring something unknown. This is the island's only outside contact; optional, off by default.

### Track 8: Legibility (the thinking is visible). Cap: none

- **History view** (built: people by year with an era strip, and years of war, plague and famine marked along the top, in the Chronicle; each band's last rulers in the Bands view):
  - per band and for the island: eras, rulers, wars, discoveries and plagues on a timeline;
  - population over the centuries as a graph.
- **Family trees and dynasties** on the person card. *Dynasties built (first pass):* a chiefdom's seat belongs to a ruling house named for its founder (`Band.house`); heirs carry it on, anyone else (a rival, a usurper, a line that died out) ends it, and if the seat is still handed down founds their own. Fallen houses are kept (`s.houses`) and the Bands view shows the house and the one before it. *Later:* family trees on the person card.
- **Map overlays:** territory (T, built), faith (F, built), trade routes (R, built), the knowledge map, wealth.
- **"What next" for a band** (built, in the Bands view): to become a city: iron ✓, law ✗, 60 people (now 48). Every era and polity check shows its parts.

### Track 9: Eras 9–12. Cap: B, then C

- **Era 9:** as in §4. Coal or charcoal (track 1 feeds it), steam pumps, rail as the next road, factories, mass towns, pollution into the ecology. Branches: free market or state-led; reform or revolution.
- **Eras 10–12** after stage C.

### Track 10: The characters (toward the LLM and the mic). Cap: C helps

- **Notables carry a memory digest:** rulers, founders, prophets, inventors and captains. It is built from their diary, their ties and the chronicle, and is what an LLM conversation will run on. *First pass built:* everyone's diary keeps the milestones of their life (pairing, children born and lost, parents' deaths, offices taken, discoveries, wounds, captivity, wars, far journeys: `MILESTONE` in people.ts, 24 kept) while everyday lines scroll away (14); the person card lists them by year under **Life**. Still to come: the ties and the chronicle folded in, and a digest written from it.
- **Cohorts** (SCALE.md stage C) keep notables individual by design.
- **Later, a "talk" button** on a notable's card. Their answers draw only on what they know (their knowledge bits, their diary, what reached their band).

### Order (recommended)

1. **SCALE.md stage 0 and stage A.** This unblocks cities, armies and estates.
2. **Alongside, needing no cap:**
   - track 1 (the land): the most visible, and straight from the vision;
   - track 8's "what next" panel and history view: cheap, and makes everything else readable.
3. **Track 4** (territory, diplomacy, war, trade routes) and **track 2** (town shape).
4. **Track 3** (property, estates, succession), then **track 6** (faith).
5. **SCALE.md stage B**, then **era 9** (track 9) with **track 7**'s hazards.
6. **Track 5** throughout, as each system lands.
7. **Stage C**, eras 10+, and **track 10**.

