# Raising the population cap

Plan, 2026-12-03. Extends the LOD sketch in PROGRESSION.md §5. Stage 0 is built (`npm run bench`); stage A is done (cap 1,500); stage B has a first cut (coarse steps for people at home in big bands; ~22x at 5,000, cap still 1,500).

## Why

- `MAX_PEOPLE` was 400 (people.ts) until stage A. Islands reach it around year 100 (warm42 at Quick pace), and from then on births are refused and illness does the rest: about 75% of deaths in the 150-year runs.
- At 400 the island holds ~15 bands of 10–70 people. The later eras need one place to be big: city 60, borough 80, capital 100, army 100. Real towns of those ages held thousands.
- Towns drawing in hamlets (synoecism) helps, but it only moves people around inside the 400.
- **Goal:** the land and the food decide how many people an island holds, not a constant.

## Targets

| Stage | Cap | What makes it affordable |
|---|---|---|
| 0 | 400 | a benchmark and a parity harness: nothing changes yet |
| A | 1,500 | structural fixes: member lists, a spatial grid, sparse opinions |
| B | 5,000 | home-day people: settled villagers' days resolved once, not per tick |
| C | 20,000+ | cohorts: ordinary townspeople as counts; notable people stay individuals |

**Budgets for every stage, at its cap:**
- **Speed:** MAX speed ≥ 30x on an ordinary laptop. That leaves about 3 ms of sim per tick for everything (people, animals, ecology).
- **Smoothness:** 1x never stutters, and no daily spike over 50 ms.
- **Memory:** worker under 300 MB.

## What costs what today

| Item | At 400 | Scales as | At 1,500 | At 5,000 |
|---|---|---|---|---|
| Sim per tick (all systems, ~15 bands) | 2.2 ms | — | — | — |
| People per tick (measured at 4 bands) | ~1.1 ms | partly n² | ~10 ms+ | far too slow |
| Animals per tick | ~1.8 ms | animals, not people | same | same |
| `opinion` (dense N×N Float32) | 0.6 MB | n² | 9 MB | 100 MB |
| Loops over all people in people.ts | 110 | many run once per person, so n² | | |
| People snapshot per update (~20 B per person) | 8 KB | n | 30 KB | 100 KB, fine |
| Sprites | one per person in view | n in view | | dots needed below city zoom |

**The real wall is the n² loops, not memory.** "Who is near me", "who in my band", "find a partner" and "count kin" all scan every person on the island, and they run from inside per-person code.

## Stage 0: measure first (built)

**Measured 2026-12-03** (`npm run bench -- adrian 400 1500 5000`, settled villages with houses, one core):

| People | Bands | ms/tick (people + animals + land) | Day tick | MAX | Memory (arrays) |
|---|---|---|---|---|---|
| 400 | 7 | 1.7 (0.7 + 0.9 + 0.2) | 8–22 ms | ~55x | 49 MB |
| 1,500 | 23 | 3.3 (2.2 + 0.9 + 0.2) | 25 ms (was 415) | ~30x | 61 MB |
| 5,000 | 27 | 10.6 (9.2 + 1.2 + 0.2) | 73 ms | ~9x | 186 MB |

The day tick at 1,500 was 415 ms before band rosters (DECISIONS #32). What is left at 5,000 is per-person, per-tick work: stage B.

- **`npm run bench`:**
  - fixed seeds, with populations seeded to 400, 1,500 and 5,000 (families placed into bands at real camps, settled, with houses);
  - reports ms per tick per system, daily-tick spikes and worker memory;
  - the numbers go in DECISIONS.md each time a stage lands.
- **Exact parity (built):** the bench prints a fingerprint of the end state; a refactor that should not change history must print the same one as the old code (`state …`).
- **Parity harness (statistical; not built yet, needed for stages B and C):**
  - runs the same seeds in two configurations;
  - compares per-year food in, births, deaths by cause, discoveries, splits and raids;
  - passes when they agree within about 15%;
  - runs in Vitest on a short horizon and in `bandsim --compare` on a long one.

## Stage A: structural (cap 1,500)

1. **Member lists (done).** `members(s, b)`: each band's living members in index order, cached and rebuilt after a birth, death or move between bands. Band loops, band sizes, strength, kin counts and mood use them.
2. **A spatial grid for people** (not needed at 1,500): "who is within 3 tiles" scans go through the band's member list, which is already small. Revisit in stage B.
3. **Sparse opinions** (moved to stage B, DECISIONS #33: dense is 9 MB at 1,500 and the time budget holds).
   - Each person keeps up to 32 ties `(id, value)`: kin always, then the strongest by |value|. The weakest is dropped when a new tie forms.
   - Someone with no tie gets a default: 0.1 in one's own band, and the bands' affinity for others.
   - Memory at 1,500 is ~400 KB.
   - Semantics change slightly: a stranger met once and never again is forgotten. That is realistic, but the parity check must confirm quarrels, splits and marriages stay in range.
4. **Daily all-by-all searches go through the lists and ties:** marriage within the band and across bands, defection to kin or friends, kin counts for band relations. Kin counts are computed once a day from mother links, O(n).
5. **Raise the cap to 1,500 (done, 2026-12-03).** The 150-year batch on four seeds peaked at 384–685 people, so the land, not the cap, now sets the size; the bench holds ~30x MAX at 1,500.

## Stage B: home-day people (cap 5,000)

**First cut built (2026-12-07).** Not the plan below it: same code, coarser steps.

- **Who:** members of a band of 40+ sitting in camp (not on a move) whose task is a home task: idle, sleep, eat, drink, gather, wood, return, socialize, knap, play. Not leaders, visitors or stalkers.
  - Hunters, fishers, traders, scouts, war parties, treks and small bands are stepped every tick as before.
  - Chosen from sim state only (band size, task), never from the camera.
- **How:** a home-day person is stepped only on their decide tick (every 5th), with the time units scaled to 5 ticks (`stepSpan`: DT, DAY, YIELD; per-tick chances go through `per()`). `s.homeDay[i]` marks them.
- **Why not "resolve the day at dawn":** that needs a second copy of every yield, need and illness rule, and a parity harness to keep the two in step. Coarse steps run the same code, so parity holds by construction; what drifts is only the step size. `tests/scale.test.ts` runs a 56-family village both ways and checks needs, food eaten, deaths and the share of time asleep and gathering.
- **Renderer:** no puppets. Each sprite glides over the gap since its last move (up to 0.7 s), so a walker stepped every 5 ticks moves as smoothly as one stepped every tick.
- **Also in this cut:** per-tick camp index (shelters, beds, houses, hearth, rack), per-band task counts, socialize and danger checks over the band roster, an O(1) move-order index, defections and mood drift sampled in bands over 60, and an O(F²) family pass in splits.

**Measured** (`npm run bench -- adrian 1500 5000`, one core):

| People | Society ms/tick | All systems | Day tick | MAX | At home | Arrays |
|---|---|---|---|---|---|---|
| 1,500 | 2.2 → 1.5 | 2.5 ms | 25 → 47 ms | ~40x | 65% | 61 MB |
| 5,000 | 9.2 → 3.4 | 4.6 ms | 73 → 44 ms | ~9x → ~22x | 89% | 237 MB |

The 1,500 day tick rose with the finer territory pass (6 ms of it). 150-year runs on four seeds (adrian, moor2, warm42, zz1) end at 390–1,040 people, growing ~2–2.5%/yr late on, as before; illness is still ~70% of deaths. Seeds diverge from the last batch before year 30, while bands are still under 40, so the spread is chaos, not stage B.

**Not yet:** the 30x budget at 5,000. What is left: bands on the move (Travel), bands under 40, animals (~1 ms), daily defections and mood in very big bands. The default cap stays 1,500 until it holds; islands peak at 600–800 anyway. Sparse opinions are still not needed (dense at 5,000 is 100 MB; arrays 237 MB, under 300 but close).

**The original plan,** kept for stage C: the day resolves once at dawn with the same yield functions, and the client animates puppets walking out and back. Worth it only if coarse steps stop being enough.

## Stage C: cohorts (cap 20,000+)

Only once eras 8–9 content needs it.

- **Cohorts.** A settlement's ordinary people become counts in age band × sex × trade. Births, deaths, illness, food and learning run per cohort, at the rates the individual model gives.
  - Knowledge in a cohort is a share: "40% of the smiths know iron".
- **Notables stay individuals:**
  - rulers and their families, band and town leaders, founders, prophets, inventors, captains;
  - anyone named in the chronicle in the last 10 years;
  - anyone the player follows or talks to.
- **Promotion.** When the story needs someone (a soldier for a war party, a migrant, a heir), a person is drawn from the cohort with a plausible family and history. They are demoted back after 10 quiet years.
- **This is where the LLM characters attach.** Notables carry memories; cohorts never speak.

## What changes when the cap goes up (balance)

- **Food must hold the line, not the constant.**
  - Carrying capacity per acre of field and pasture, fallow and soil exhaustion (PROGRESSION.md §7, track 1).
  - Famine years, and crowding disease by density (exists).
- **Settlement sizes:**
  - `COMFORT` per era (towns hold 150+) and split thresholds get checked against real growth.
  - The era size gates (60 / 80 / 100) may need to scale with the island's population.
- **Invention gets faster** because more people roll the dice. The pace multipliers get re-tuned after stage A.
- **The chronicle grows:** the per-band chronicle and importance filtering (done) carry most of it, and the history view (PROGRESSION.md §7, track 8) carries the rest.

## Order and size

| Step | Sessions | Unblocks |
|---|---|---|
| Stage 0 benchmark and parity | 1 | everything below |
| Stage A | 2–3 | cities and armies of a meaningful size |
| Stage B | 3–4 | era 9 (industrial towns) |
| Stage C | big | eras 10+, thousands per city, LLM notables |

## Decisions for Adrian

1. **How far for now:** stop at A (1,500) and spend the next stretch on content, or go straight on to B?
2. **Opinions:** sparse per person, with a band-level default for strangers (recommended)? Or band-level only past a size?
3. **Puppets in B:** settled villagers walk scripted routes on screen, not steered tick by tick. Acceptable?
4. **Hardware target** for the 30x MAX budget: which machine counts as "ordinary"?
