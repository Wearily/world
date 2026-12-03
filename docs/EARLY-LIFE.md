# Early life: families, bands and the people — design

Status: design (2026-12-02). Replaces the thin "band of 14" model. Builds on `SETTLEMENTS.md` (eras, milestones) and keeps its rule: **one founding people**; every later difference (bands, rivalries, customs) grows inside it.

The aim is to be accurate to how people actually lived, period by period, then turn that into simple rules the sim can run. Where the evidence is thin or debated, that's said, and the sim keeps it as a tendency, not a law.

## 1. What life was like, by period

### Lower and Middle Palaeolithic (before ~50,000 years ago): the start of the game

- **Group size:** small bands of ~10–30, mostly a few related families. Population density was tiny: neighbouring bands might be days apart.
- **Economy:** gathering (plants, nuts, roots, honey, shellfish), scavenging and hunting; ambush and close-range spears, not bows. Hunting big game was a group effort; small game and plants were most of the daily food in most climates.
- **Fire:** used and carried long before anyone could reliably *make* it. Losing it mattered.
- **Tools:** hand axes and flakes, wooden spears, digging sticks. Change was slow: the same toolkit could last for thousands of generations.
- **Social life:** strongly egalitarian. No chiefs; the experienced and persuasive have influence that lasts only as long as people listen. Food from big kills is shared across the band ("demand sharing": you can't refuse someone who asks). Meat sharing builds standing; stinginess earns mockery.
- **Care:** the old, injured and disabled were looked after (healed fractures, toothless elders who survived for years).
- **Violence:** low but not zero. Quarrels were usually settled by **leaving**: a family moves to another band or camps apart. Fights happen; organised raids are rare (not enough people or stored wealth worth taking).
- **Symbolic life:** burials (sometimes), ochre, a few ornaments late in the period.

### Upper Palaeolithic (~50,000–12,000)

- **Fission–fusion:** families spread out in small groups most of the year and gather in larger camps (50–150) for a few weeks when food allows (a salmon run, reindeer migration, nut season). That gathering is where marriages are arranged, goods traded, stories and skills passed on, and disputes heard.
- **The people:** a few hundred to a few thousand people who share a dialect, marry each other and know each other's relatives. This is the "tribe" of anthropology; not a political unit, but a marriage and identity network.
- **Identity markers:** beads, ochre, styles of tools and clothes that differ from region to region. People know who is "us".
- **Tools:** blades, bone needles (tailored clothing, essential in cold climates), spear throwers, nets; bows late.
- **Exchange:** shells and good stone travel hundreds of kilometres by gift-giving from band to band.

### Mesolithic and the first settled foragers (~12,000–8,000 in the Near East and Europe)

- **Settling down where food is rich and dependable:** coasts, estuaries, lakes, salmon rivers, nut groves. Base camps used for months, then year-round. Storage pits, smoking and drying racks, fish weirs, canoes, pit houses.
- **Inequality starts:** stored food and good spots are worth defending. Some families have more; burials start to differ.
- **Conflict rises:** the first clear evidence of group violence (massacre sites, embedded arrowheads) comes from settled or territorial foragers. Territory now matters.

### Neolithic (farming, from ~10,000 in the Near East)

- Farming and herding (see the domestication plan in `ROADMAP.md`). Households own fields and herds; inheritance matters; villages of 100–1000.
- **Lineages and clans** become the backbone: who your ancestors are decides land rights.
- Feuds and raids between villages are common; palisades appear.
- Ritual life gets organised: shrines, communal monuments, feasts that build prestige.

### Chalcolithic and Bronze Age

- Chiefdoms, then early states: hereditary leaders, specialists, long-distance trade in metals, warfare, walls, writing in some places. This is eras 3–4 in `SETTLEMENTS.md`.

## 2. The social model the sim will use

```
person ─▶ family (a hearth: a couple, their children, maybe a grandparent or a widowed sibling)
       ─▶ band (2–6 families who camp, move and share food together; 10–40 people)
       ─▶ the people (every band descended from the founders; marriage and identity network)
```

- **Family** is the basic unit. It has its own hearth and shelter within the camp, eats together, and its children are raised by it. Families form when a couple pairs up and leaves their parents' hearth; they end when the couple dies and the children join other families.
- **Band** is a set of families who travel together. Membership is **flexible**: families join and leave. A band has no fixed leader; decisions (move camp, hunt together) are a council of adults weighted by experience and respect.
- **The people** starts as one band. Bands form by **fission**: when a band grows past what the land and its relationships can carry (about 30–40), a cluster of related families leaves to camp elsewhere.
- **Kinship is tracked:** mother, father, partner, siblings, children. Everything social uses it: who you share with first, who you follow when a band splits, who you can't marry (no siblings or parents; first cousins depend on tradition).
- **Residence after marriage** is a tradition setting that varies between peoples and drifts: the new couple joins the man's family's band, the woman's, or either. It decides how families and knowledge move between bands.

## 3. Relationships and interactions

Every adult has an **opinion** of everyone they know (−1..1) and **memory** of what happened between them. Opinions start from kinship (kin like kin) and change through interactions. Each interaction has several possible **outcomes**, picked from both sides' state, so the same situation plays out differently.

| Interaction | When | Possible outcomes |
|---|---|---|
| **Sharing food** | Someone has a surplus (a kill, a full basket) | Shared widely (standing up, everyone fed) · shared with kin only (kin like it, others note it) · hoarded (mockery, opinion falls, may be "demanded" anyway) |
| **Demand sharing** | Someone hungry asks someone with food | Given · given grudgingly (small opinion drop) · refused (big drop, quarrel risk) |
| **Joint hunt** | Big game seen, several hunters free | Success: meat shared, the hunters' standing up · failure: someone blamed or not · injury: carried home, cared for |
| **Teaching** | At the fire, or a child watching an adult work | Skill passed · not passed (the child wasn't interested, or the teacher was impatient) |
| **Play and copying** | Children near adults working | Children pick up the first steps of skills; children's friendships become adult alliances |
| **Courtship** | Unpaired adults of age, not close kin | Pair forms · rejected (small drop) · rivalry when two court the same person (quarrel risk) |
| **Care** | Someone sick, injured, old, or a new mother | Fed and nursed by kin (survives more often, bond up) · neglected if relations are bad |
| **Mourning** | A death | Grief (less work for days); a burial if the tradition has one; the dead person's knowledge is gone unless taught |
| **Adoption** | A child orphaned | Taken in by kin (usual) · by a friendly family · left to the band as a whole |
| **Quarrel** | Low opinion plus a trigger (food refused, rival suitor, blame for a failed hunt, insult) | Talked out at the fire (an elder or a respected person helps) · avoidance (they camp apart) · a fight (injury, rarely death) · one family leaves the band |
| **Visit** | A family or a few people go to another band | News, gifts, a marriage arranged, knowledge spreads; or they're coldly received if the bands are on bad terms |
| **Gathering** | Bands meet at a rich place in the good season | Many marriages, exchange of goods and skills, quarrels settled, feasts; also where rivalries become public |
| **Theft** | Hungry person, poorly guarded store (mostly later, with storage) | Unnoticed · caught (shame, quarrel, maybe exile) |
| **Feud** | A killing, or an unsettled serious quarrel between families | Compensation (gifts) · revenge (a cycle) · the families split into different bands |
| **Raid** | Later eras: bands or villages with stored food or territory, and bad relations | Stores taken · people hurt · a band driven off · alliances formed in response |

**Standing (respect)** grows from being generous, a good hunter or gatherer, a good teacher, a peacemaker, and from age. It's what gives a person's words weight at the council. There is no chief in the early eras; standing that becomes inherited is what turns into chiefs later (Neolithic onward).

## 4. Tribalism: how "us" and "them" grow inside one people

- Each band has an **affinity** toward every other band: how much they feel like "us". It starts high (they were one band), and changes with:
  - **kin ties:** shared relatives raise it; marriages between bands keep it up
  - **contact:** visits and gatherings raise it; years apart lower it
  - **difference:** traditions and knowledge drift apart in separated bands (different shelters, tools, customs); the more different, the lower
  - **events:** help in a famine, gifts and shared hunts raise it; quarrels between members, theft, a killing lower it a lot
  - **competition:** two bands using the same land in a hard season lowers it
- Affinity decides what happens when bands meet: intermarry and share, keep politely apart, or quarrel.
- **Markers:** as traditions drift, bands look different (hide colours, ochre, ornaments, shelter style), so the player can *see* the groups diverge.
- **What the sim does with it now** (`bandDynamics`, `defections` in people.ts):
  - **Territory:** hostile bands (affinity < −0.15) camped within ~24 tiles don't share ground for long. The weaker one (able adults, more with bows and dogs, ×1.3 at a built home), or the later comer when evenly matched, gives way and moves off, away from the rival. A band at its pit houses stands its ground unless badly outmatched.
  - **Clashes:** deeply hostile neighbours (< −0.35) sometimes fight over hunting ground. Someone is wounded, now and then killed ("wounds from a fight"). The wounded man's people remember who did it, and the grudge deepens.
  - **Help:** a band with plenty carries food to a friendly band (> 0.2, within ~55 tiles) that is going hungry. This builds trust, more in winter.
  - **Fusion:** two small bands on warm terms (> 0.45) camped close can become one band (the one with a home, or the bigger one, takes the other in).
  - **Defection:** an outcast (most of the band thinks badly of them) leaves for a band where they have kin or friends. Young children go with their mother, and a partner who still cares goes too, else the couple parts. A family in a starving band goes to kin in a band that is eating well.
  - Marriage across bands needs affinity ≥ 0.25 and binds the bands closer. Affinity fades by itself as shared kin die, so rivalries emerge between bands that split generations ago.
- **Early eras:** rivalry mostly means avoidance and fewer marriages. **Later eras** (settled, with stores and territory): it can become feuds and raids (`SETTLEMENTS.md` §7, defences).

## 5. Daily and seasonal rhythm

- **Time budget:** ethnographic foragers spend roughly 4–7 hours a day getting food and a few more on tools and chores; a lot of time is social. The sim keeps this: the evening fire is long, and days with a full store are spent making things and visiting.
- **Division of labour** is a *tendency* from the band's tradition and from body and circumstance (pregnancy, nursing infants, strength), not a hard rule: in most forager groups men did more big-game hunting and women more gathering, and both did plenty of the other. Children forage with adults from young ages; elders teach, mind children and make tools.
- **Seasonal round:** the band follows food through the year: e.g. spring at the river for fish, summer on the grassland for game and seeds, autumn in the nut woods (and the big gathering), winter in a sheltered valley or cave. Each band learns *its* round from what worked; the memory of good places is knowledge that can be lost.

## 6. Variation: why two islands (and two bands) play differently

- **Land:** coast and rivers make fishers who can settle early; open grassland makes hunters who move a lot; forest makes nut and root gatherers; cold makes clothing and shelter the key discoveries.
- **The founding tradition** is rolled per seed: residence rule, sharing norms (generous or kin-first), how they deal with quarrels (talk or leave), burial, style. It drifts per band.
- **Events:** a famine, a great hunt, a death of the only person who knew something, a feud: history makes bands diverge.

## 7. How this maps onto the build order

1. **Visible work** (step 1): every task shows a pose or prop and leaves something on the ground; carried loads show. Families get their own hearth and shelter cluster in camp, so the camp layout shows the family structure.
2. **Processing chains** (step 2): butchering, roasting, drying, caches, hide scraping, poles vs firewood, bone tools.
3. **How a band works** (step 3): hunting parties, gathering groups with children, elders teaching; kinship, opinions, standing; the interaction table above (sharing, demand sharing, care, mourning, courtship, quarrel outcomes).
4. **Seasonal round** (step 4): known places, returning to them.
5. **Bands and the people** (step 5): fission, visits, gatherings, affinity, markers; residence rules move families between bands.
6. **Variation** (step 6): founding tradition per seed, materials by region.
7. **Settling down** (step 7, Mesolithic): bow (needs spear and snares), dogs (wolves round a camp with a midden), grinding stones (seed meal in grassland), pit houses (needs digging stick, hide tents and caches; learned over a long winter stay). A band that knows pit houses makes its autumn camp a base, digs pit houses there, stays all winter and comes back each year (the houses stand while they are away and slump if left long). Pottery (river clay at a base) and tending wild plants follow at the base; a tended base with pots holds the band longer, and some stop moving. Each step needs the earlier ones, so it takes years and differs by island. Then sowing seed: at a base lived in (with tending and pots), the band clears a plot per three adults in spring (a build job), the crop grows with the soil water through the summer and is brought into the store at the end of summer; sown fields hold the band at its base the year round. Next: herding (the domestication plan), hamlets, more houses. Prerequisites use what the band knows between them. Note: knowledge is a 32-bit mask per person and 31 bits are used; widen it (two words) before adding the next era.

Raids, feuds with killing and inherited status wait for the settled eras; the early game keeps violence rare, as the evidence suggests.

### 8. The hamlet era (built)

- **Houses:** at a base lived in for a full year, with fields and pottery, someone works out wattle-and-daub. Families rebuild their pit houses as roundhouses one at a time (5 wood, a long build). Houses protect best (0.9), stand when the band is away, and make a home very hard to leave.
- **Granary:** after a big harvest at a home with houses: a raised store, which halves spoilage.
- **Herds:** at a settled home with fields, hunters who kill a goat, boar, reindeer or bison sometimes bring home its young. The first time, that is the discovery of herding, and after it they collect a few more until the herd can breed (one kind of beast per home). The herd, once a day:
  - it eats the real grass and shrub within ~10 tiles (overgrazing is possible);
  - it breeds in spring if well fed and dies off if starved;
  - in autumn it is culled down to about two head per adult (meat and hides);
  - it is eaten into in hunger;
  - wolves and big cats take beasts (×0.35 with dogs, ×0.4 with a pen);
  - once milking is learned (pottery and four or more head) it gives milk every day.
  - The herd moves with the band, and a splitting band takes about a third.
- **Growth:** at a farming home children are weaned at 2.2 years (1.8 with houses or a herd) instead of 3, so births come closer together. Hamlets grow and split (see §10, fission); the daughter band knows everything its parents knew and soon founds its own base, fields and houses.
- **Era label:** 0 Band, 1 Camp (a base it returns to), 2 Hamlet (houses or a pen at home), shown in the Bands modal.
- **Upkeep:** hides rot (~1%/day) and, once clothing is sewn, get used up (~0.01 per person per day), so they no longer pile up. Where the wild food round a long-lived home is stripped (forage < 0.5), a band clears up to 10 plots (one per two adults) instead of 6.
- **Stock raids:** hostile bands (affinity < −0.25) within 45 tiles of a herd raid it about once a month. Dogs (×0.6) and a finished palisade (×0.25) make raiders fail more often. A successful raid drives off 1–3 head: the raiders keep them if they herd the same kind at a base, otherwise they eat them. Raids cost affinity (−0.12, or −0.05 for a failed one) and sometimes come to blows.
- **Palisade:** a hamlet with houses that was raided in the last two years, or that lost 4 beasts to predators, may learn to build one: a ring of stakes round the houses and pen with one gate (12 wood, a long build). It cuts predator raids by ×0.3, makes the band 1.5× stronger, and a band with a palisade won't give way to a hostile neighbour.
- **Standing stones:** a hamlet with houses and ≥5 graves within 14 tiles may learn to raise a stone over the ancestors (1/150 a day), then raises it at the burial ground. It eases grief and stays on the map for good (old graves and middens fade, stones don't). A summer gathering called near a stone (within 40 tiles) meets there: bands are keener to come (+0.15), and the feast adds a little more affinity (+0.06) and rites at the stone.

### 9. Known land, scouts and long treks (built)

How far people really moved: foragers shift camp often but short (a day's walk, 8–32 tiles here) inside a home range they know closely; the wider country they know from long hunts, visits and talk. Long moves into new country are rare and come from pressure, and people don't walk blind: a few go and look first. Farmers almost never move a whole village; they spread by daughter hamlets founded on free land a few days off (the "wave of advance", ~1 km a year in Neolithic Europe).

- **Known land:** each band keeps a mental map in 16-tile cells (0 unknown, 1 heard of, 2 seen, 3 walked). Cells are marked wherever members walk (and the cells round them as seen). The council only camps on seen ground. Visits and gatherings pass on what other bands have seen (as "heard of"); a daughter band inherits its parents' map, and fused bands pool theirs. The Bands modal shows the share of the island each band knows.
- **Pressure** (`stress`, remembered over about a season): hunger (stores per head, energy), a stripped range (forage at camp < 0.4), and hostile bands within 40 tiles.
- **Scouts:** in spring and summer, at most once a year, two young men go 50–95 tiles out toward unknown or heard-of land, away from enemies (likely under pressure: stress > 0.3, or 0.6 for farmers; otherwise rarely, from curiosity). They sleep out, drink where they can, live off the land, note the best camp ground they see and turn back after about a week. They can die out there. They come back with word of good country or not.
- **Treks:** the council leaves the country only toward land the scouts reported (good for 1.5 years), in spring or early summer, when it is clearly better than anything local (more so the lower the pressure) and the band is under some pressure; a farming hamlet only at stress ≥ 0.7. With newborns or the sick they wait unless it is bad. The trek walks in file by day and sleeps on the trail at night, foraging along the way; it can take a week.
- **Daughter bands** settle only on land the parent knows, clear of other bands' ground.
- **What happens in practice:** on the six test seeds over 40 years, scouts go out a few times, but no band treks: bands stay small and well fed, so there's no pressure. That's the realistic outcome on a rich island with ~20 people. Treks will show up with hostility, famine or crowding.

### 10. Leaders, factions and growth (built)

- **Leaders:** every five days each band settles on who it listens to: the adult (22+) with the most respect, years and trust (respect + age up to 45 + how well the others think of them; very old or ill people less). On a death, the band turns to the next. A rival who clearly has more say can take that place.
- **Temper:** a trait (−1 peaceable … 1 fierce, partly inherited). In a leader it shapes the band's dealings: fierce → more clashes, more stock raids, slower to give way; peaceable → more ready to move off, relations between two peaceable-led bands warm, crowding sours them less; a generous leader sends food to a hungry neighbour sooner.
- **Factions:** in a band past 18, a respected rival (at least ¾ of the leader's say) who dislikes the leader can split it early (5% a day once it's like that): each family goes with whoever its adults think better of. The two bands part on cool terms (affinity 0.1, not 0.7).
- **Fission (no fixed size):** bands part when living together stops working (Dunbar's scalar stress; Johnson 1982). Each era has a size it holds together easily (Band 22, Camp 28, Hamlet 42, Village 65, Chiefdom 100; +15% with a well-respected leader, +10% for a band that talks quarrels out). Every few days the chance of a split is ∝ x², where x = size/comfort − 0.75 + 0.5·hunger + 0.8·discord (discord: how badly the unhappiest family thinks of the rest); ×1.2 in spring and summer, ×0.7 in autumn, ×0.15 in winter. So one band parts at 24 and the next holds on to 35; a quarrelsome or hungry band goes sooner. Below 16 people, or under 0.7× comfort, they don't split (except by faction). Who goes: the most discontented family, then the families that feel closest to those going, until 30–50% (at most 60%); the ones who stay must still number 8. The chronicle says why (too many, the land can't feed them, or families who can no longer share a fire).
- **Visits can go wrong:** a visitor may come to blows with a host (1.2% of visits, 5% on bad terms, more with a fierce temper): someone is hurt, now and then nearly killed; grudge +0.2. Bands camped within 40 tiles that are both under strain (hunger) slowly sour on each other.
- **Growth:** illness death rates are eased for play (infants 0.12/yr, children 0.025, adults 0.006, crowding penalty from 40). Bands grow ~2–3% a year when fed: 14 → ~100–120 in 80 years, in 4–7 bands. That is far faster than real foragers (near zero over the long run), so the island fills within a playable time and bands start to compete.

### 11. Goods and exchange (built)

- Each camp holds goods: **flint** (from mountains, cliffs, badlands within 8 tiles), **shells** (beach, reef, mangrove, shallows within 5), **ochre** (red earth: badlands, desert, cliffs; once ochre is known). Bands start with a little flint.
- Adults gather what the land offers each day; flint is used up by work (≈0.01/adult/day), shells and ochre slowly lost. Caps: 30/30/15.
- Without flint, hunts succeed less often (×0.85). Lowland bands far from stone feel this.
- Friendly bands (affinity > 0.1, within 60 tiles) exchange: the one with a surplus gives to the one without. Gatherings run several rounds of exchange. Goods travel with moves, splits (35%) and merges.
- Shown in the Bands modal and `bandsim` status (`f/s/o`). Worn on the body: adults of a band with shells to spare (≥3) wear shell necklaces (about two in three), with ochre (≥2) red paint under the eyes.

### 12. Feuds, raids, captives and peace (built)

Most killing between forager bands was revenge; with stored food and herds, raiding for plunder grew, and farmers took captives who were worked hard but usually became members within a few years (Keeley, *War Before Civilization*; Neolithic massacre sites like Talheim). The model:

- **Grudges** (`Band.grudge[other]`): a member killed ≈ +1, a captive taken +1, a raid +0.4–0.6, a stolen herd +0.4, a wound in a clash +0.25. They fade by half in about 12 years; gatherings cool them (×0.7).
- **Revenge raid:** a band owing a death (grudge ≥ 0.9), within 80 tiles, no raid in 2 years, sends a war party of 2–6 of its men (up to half) — chance per day ≈ 0.8% × grudge × leader temper × odds. They walk there (seen on the map, `Task.Raid`), sleep rough, strike at first light. Success ∝ party / (defenders × 0.55; a palisade, bows, a built home count). Success: 1–2 defenders struck down (may die: a new blood debt), 25–50% of stores, 30% of goods, some beasts; the raiders' own grudge is mostly paid. Failure: driven off, often a raider wounded.
- **Plunder raid:** a hungry (stress > 0.3) settled band against a hostile settled neighbour with full stores or a herd, ≈ 0.4%/day × temper.
- **Captives:** 40% of successful raids by settled bands (8% by foragers; less on revenge raids) carry off one woman under 30 or child 6–12 (never a nursing mother). Captives have low standing and may escape home (adults, ~0.6%/day if home is within 90 tiles); children belong after 2 years, adults after 5 or once partnered there. Formal slavery belongs to later eras (chiefdoms, towns) and is not modelled yet.
- **Peace:** a band pair with a grudge may settle (≈ 0.6%/day, more with peaceable leaders): the side that owes more pays a blood price (shells, ochre, flint or food), sends captives home; grudges drop sharply, relations reset to neutral.
- Shown: chronicle events, the Bands modal (feuds, captives, war party out), the person card (captive of …).

### 13. The village era and chiefdoms (built)

Era 3 (Village, later Neolithic → Copper Age) and era 4 (Chiefdom), at a year-round home with houses (`villageEra`):

| Discovery | Learned when | Effect |
|---|---|---|
| Kilns | potters, ≥2 houses, 2 years at home | a kiln; food spoils ×0.8 |
| Longhouses | ≥4 houses, ≥24 people | big families' houses rebuilt as long halls (warmest roof) |
| The ard | cattle (bison) in the pen, ≥3 fields | harvest ×1.4, up to 4 more fields |
| Spinning and weaving | a herd or fields, ≥2 houses | +0.15 warmth for everyone |
| Wells | ≥3 houses, water ≥2 tiles off | a well; people drink there; a dry home with a well need not move |
| Copper working | kilns, hill stone near | a copper workshop; building ×1.4 faster; fighters ×1.15 |
| Shrines | ≥28 people, a standing stone near | a shrine; grief eases faster |
| Chiefs | ≥40 people, a longhouse or shrine, a leader with standing > 0.6 | the band becomes a chiefdom |

A chiefdom: the chief's eldest grown child (or sibling) succeeds; no one else takes the lead; fighters ×1.2; once a year after harvest, smaller bands within 60 tiles bring tribute (friends willingly, ≥12% food and 15% goods; the weak and hostile out of fear, which they resent); adult captives stay thralls (freed only by a partner here, escape or a blood price).

### 14. Outbreaks and healing herbs (built)

Besides the everyday illness per person, a sickness (a fever, a coughing sickness, a flux…) can run through a whole band for 15–40 days. It mostly kills the young and the old (extra death rate per year: children 0.12, adults 0.06, elders 0.2, × severity 0.6–1.6): a typical outbreak kills ~5% of a band. Chance per day ∝ (size/40)², ×1.5 with a herd (diseases from beasts), ×0.6 without houses: a village of 40 sees one about every 10 years, a band of 15 hardly ever. It spreads to the host or visitor's band on a visit (30%) and through a gathering (40% per band). Survivors are safe for 6–10 years. **Healing herbs** (found by a band that tends wild plants, mostly while nursing the sick) cut illness deaths ×0.85, ×0.7 in an outbreak. Shown in the Bands modal ("Sick with …") and the chronicle.

Also: a year-round home whose water dries up (water > 5 tiles off, no well) now moves rather than starve in place.

## Sources this leans on (for whoever extends it)

General ethnography and archaeology of foragers: Kelly, *The Lifeways of Hunter-Gatherers* (band size, mobility, sharing, time budgets); Lee and DeVore, *Man the Hunter*; Boehm, *Hierarchy in the Forest* (egalitarianism and its enforcement); Hill and Hurtado et al. (band composition, co-residence of non-kin); Dunbar (group-size layers); Keeley, *War Before Civilization*, and the Nataruk and Jebel Sahaba sites (early group violence); Hayden (feasting and the rise of inequality).
