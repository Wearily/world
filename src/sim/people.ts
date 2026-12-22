// People: the founding band (Settlements milestone 1 — docs/SETTLEMENTS.md). Pure TS, deterministic.
//
// One band of ~14 people with nothing but what they carry: stone tools and, if they keep
// it alive, fire carried as embers. Nobody can make fire yet; it can be discovered.
//
// Each tick, every person:
//   physiology  energy burns (more in the cold), thirst and tiredness rise, the cold hurts
//               unless they're by the fire, in a cave or behind a windbreak; pregnancy
//   death       starvation, thirst, cold, old age, predators
//   decide      every few ticks: flee danger > sleep at night > drink > eat from the camp
//               store > the band's needs (fire, firewood, building, food: scavenge, hunt,
//               gather) weighed by personal preference > evening at the fire (stories,
//               teaching, pairing) > knapping / rest; children play and help near camp
//   act         walk, gather the ecology fields, hunt and butcher the real animals, carry
//               food and wood home, tend fire, build hearths, beds and windbreaks
//
// The band decides together, once a day, whether to move camp (food running out, the
// season turning, a cave for winter); old camps leave ash and refuse behind.
// Every person keeps a short log of what they did and why, for the inspector.

import { Biome, isWater } from './biomes';
import { type Culture, type Land, Layout, Wall, PLAN_NAMES, ROOF_NAMES, STOREY, WALL_NAMES, townForm, chooseHouse, chooseLayout, driftWays, encodeForm, forkCulture, landAround, markWay, newCulture, wayBias, W as WAY } from './culture';
import { DAYS_PER_SEASON, DAYS_PER_YEAR, DAY_SCALE, TICKS_PER_DAY, TICKS_PER_SECOND, seasonTemp } from './clock';
import { climateCold, coldSpell, dimYear } from './climate';
import { graze as grazeEco, isFrozen, type Ecology } from './ecology';
import { Cause, kill, near, nearestCarcass, scare, setHumans, stalkPerson, State as AnimalState, type Fauna } from './fauna';
import { ALL_KNOWLEDGE, K, K2, KNOWLEDGE, KNOWLEDGE2, KX, START_KNOWLEDGE, T, kBit, kWord, knows , KI } from './knowledge';
import { ORE, oreNear } from './materials';
import { TECH_RULES, type TechCtx } from './tech';
import { hash2, hashSeed, mulberry32 } from './rng';
import { SPECIES } from './species';
import { SEA_LEVEL, type WorldData } from './worldgen';
import { dryness, ignite } from './wildfire';

/** the population cap (people slots); a setting read when a society is created (`setPeopleCap`, before `createSociety`) */
export const DEFAULT_CAP = 1500;
export let MAX_PEOPLE = DEFAULT_CAP;
export function setPeopleCap(n: number) { MAX_PEOPLE = n; }
const DT0 = 1 / TICKS_PER_SECOND;
// A longer day gives people more daylight to walk and work in, but what a day yields and how
// often things happen per day should not change: per-tick takes and chances scale by 1/DAY_SCALE.
const YIELD0 = 1 / DAY_SCALE;
const DAY0 = 1 / TICKS_PER_DAY;
/**
 * The time one step of a person covers, in ticks: 1, or DECIDE_EVERY for people at home in a big
 * band (docs/SCALE.md stage B), who are stepped every DECIDE_EVERY ticks for that much time.
 * DT, YIELD, DL and DAY are per-step amounts, scaled with it while such a person is stepped.
 */
let TK = 1;
let DT = DT0, YIELD = YIELD0;
/** per-tick chance unit for things that happen "per so much time spent doing it" */
let DL = DT0 / DAY_SCALE;
let DAY = DAY0;
/** a person's step covers `k` ticks (1 = back to normal) */
function stepSpan(k: number) { TK = k; DT = DT0 * k; YIELD = YIELD0 * k; DL = (DT0 / DAY_SCALE) * k; DAY = DAY0 * k; }
/** a chance per tick, for a step of TK ticks */
const per = (p: number) => (TK === 1 ? p : 1 - (1 - p) ** TK);
const graze = (e: Ecology, i: number, kind: 'grass' | 'shrub' | 'berries' | 'fish', amount: number) => grazeEco(e, i, kind, amount * YIELD) ;
const YEAR = DAYS_PER_YEAR;
const ADULT = 15 * YEAR;
const ELDER = 45 * YEAR;
const DECIDE_EVERY = 5;
const WALK = 1.4, CARRY_WALK = 1.15, RUN = 4.2;
/** energy value (person-days of food ≈ 0.3) of 1 kg of meat */
const MEAT = 0.06;

export const Task = {
  Idle: 0, Sleep: 1, Eat: 2, Drink: 3, Gather: 4, Hunt: 5, Scavenge: 6, Wood: 7, Tend: 8, Build: 9,
  MakeFire: 10, Socialize: 11, Travel: 12, Flee: 13, Knap: 14, Play: 15, Return: 16, Fish: 17, Cook: 18, Dry: 19, Visit: 20, Scout: 21, Raid: 22,
} as const;
export const TASK_NAMES = ['resting', 'sleeping', 'eating', 'drinking', 'gathering', 'hunting', 'scavenging', 'fetching firewood',
  'tending the fire', 'building', 'trying to make fire', 'by the fire', 'travelling', 'fleeing', 'knapping stone', 'playing', 'heading back to camp', 'fishing', 'roasting meat', 'drying meat', 'visiting another band', 'scouting far country', 'on a raid'];
/** Emotes shown over people's heads: 1 love, 2 anger, 3 talking, 4 grief, 5 sharing, 6 hurt feelings */
export const EMOTE = { Love: 1, Anger: 2, Talk: 3, Grief: 4, Share: 5, Hurt: 6, Hungry: 7, Sick: 8, Idea: 9, Baby: 10 } as const;
export const DeathCause = { Starved: 0, Thirst: 1, Cold: 2, Age: 3, Predator: 4, Illness: 5, Violence: 6, Fire: 7 } as const;
export const DEATH_NAMES = ['starvation', 'thirst', 'the cold', 'old age', 'wounds from a beast', 'illness', 'wounds from a fight', 'burns'];
/** `woundedBy` for someone hurt by fire, not by a band */
const BURNT = -2;

export type StructureKind = 'hearth' | 'windbreak' | 'bed' | 'leanto' | 'tent' | 'knap' | 'rack' | 'pithouse' | 'field' | 'house' | 'granary' | 'pen' | 'palisade' | 'longhouse' | 'kiln' | 'well' | 'shrine' | 'smithy' | 'temple' | 'market' | 'wall' | 'mill' | 'windmill' | 'castle' | 'monastery' | 'harbour';
/** a family's roof: bough or grass hut, hide tent, or (at a base camp) a pit house */
export const isShelter = (k: StructureKind) => k === 'leanto' || k === 'tent' || k === 'pithouse' || k === 'house' || k === 'longhouse';
/** what stays standing at a home when the band is away (and is taken up again when it returns) */
const lasting = (k: StructureKind) => k === 'pithouse' || k === 'house' || k === 'rack' || k === 'field' || k === 'granary' || k === 'pen' || k === 'palisade' || k === 'longhouse' || k === 'kiln' || k === 'well' || k === 'shrine' || k === 'smithy' || k === 'temple' || k === 'market' || k === 'wall' || k === 'mill' || k === 'windmill' || k === 'castle' || k === 'monastery' || k === 'harbour';
export interface Structure {
  kind: StructureKind; x: number; y: number; progress: number; angle: number;
  /** the family a shelter belongs to (its root person), -1 = shared */
  owner?: number;
  /** how a shelter is built, from what grows round the camp: 0 bough lean-to, 1 bark dome (forest), 2 reed hut (marsh, shore), 3 grass dome (open country) */
  style?: number;
  /** a field: how far the crop has grown (0 bare … 1 ripe); its progress is the sowing */
  grow?: number;
  /** a field: how much the soil still gives (1 fresh … 0 worn out; undefined = 1); each crop takes some, rest and dung give it back */
  fert?: number;
  /** a field left to rest under weeds this year (not sown) */
  fallow?: boolean;
  /** a field: share of this year's crop lost to the weather so far (drought, a cold age) */
  lost?: number;
  /** a field: salt left by irrigation water in dry country (0 … 1); past ~0.6 the field is given up */
  salt?: number;
  /** a palisade: the radius of its ring round the camp centre (tiles) */
  radius?: number;
  /** a field: who holds it (person uids; co-heirs share it), undefined = the band's common land */
  hold?: number[];
}
export interface Camp {
  id: number;
  /** this year's harvest: what came in, what a good year would have given, and what spoiled it (`cropWhy`) */
  crop?: { y: number; got: number; full: number; why: string; told?: boolean };
  /** trade goods the band carries (flint, shells, ochre) and the sources in reach of this camp (bits) */
  goods?: Goods; src?: number;
  /** the land round it (what houses are built of), worked out when first needed */
  land?: Land;
  /** what the ground holds within 10 tiles (materials.ts ORE bits) */
  ore?: number;
  /** what the ground holds within a few days' walk (30 tiles) */
  oreFar?: number;
  /** the band whose camp it is */
  band: number;
  x: number; y: number;
  /** 0 open ground, 1 rock overhang, 2 cave */
  shelter: number;
  founded: number; // day
  /** the band's food-in total when the camp was made (how well a place fed them = memory) */
  foodIn0: number;
  left: number; // day the band left, -1 while in use
  /** fire fuel 0..1; 0 = out */
  fire: number;
  food: number; // ready-to-eat food (plants, fish, roasted meat), energy units
  /** raw meat (spoils within days unless roasted or dried) and dried meat (keeps for months) */
  meat: number; dried: number;
  wood: number; // armfuls
  /** scraped hides kept at camp (from kills): tents, later clothing */
  hides: number;
  structures: Structure[];
  /** a base camp: pit houses were dug here, and the band comes back to them each winter */
  base?: boolean;
  /** tame beasts kept at this home (one kind), and how well fed they have been lately (0..1) */
  herd?: { species: number; n: number; fed?: number };
  /** a yoke of oxen kept to pull the ard and the cart beside a herd of another kind (raised from a calf or traded) */
  oxen?: boolean;
  /** a home left standing in stone or brick (set once it has stood empty a year): whose it was, a town or a village, and what its ruins still show (RUIN_LORE keys) */
  ruin?: { of: string; town: boolean; lore: string[] };
  /** a home made in another people's ruins: whose they were, and what can still be learned from them */
  oldLore?: { of: string; keys: string[] };
  /** burned to the ground by a conqueror (their name): its people fled */
  razed?: string;
}

/** A diary line; m = 1 marks a milestone of a life (kept, not scrolled away: `MILESTONE`) */
export interface LogEntry { day: number; text: string; m?: 1 }

/** A sickness the island has known: where it first broke out, how hard it is, whom it kills. */
export interface Ill {
  name: string;
  /** common: fevers, coughs, fluxes; child: the rashes and coughs of childhood (adults mostly had them);
   *  pox: from the penned beasts; plague: a city's; marsh: the summer fever of warm marshes */
  kind: 'common' | 'child' | 'pox' | 'plague' | 'marsh';
  severity: number;
  /** deaths per year per unit of severity: infants (< 5), children (< 15), adults, the old (50+) */
  ages: [number, number, number, number];
  /** the day and band it first broke out in */
  first: number; origin: string;
  outbreaks: number; dead: number;
}

export interface Society {
  n: number;
  alive: Uint8Array; uid: Uint32Array; name: string[];
  sex: Uint8Array; age: Float32Array; lifespan: Float32Array;
  x: Float32Array; y: Float32Array; tx: Float32Array; ty: Float32Array;
  energy: Float32Array; thirst: Float32Array; fatigue: Float32Array; health: Float32Array; cold: Float32Array;
  task: Uint8Array; taskT: Float32Array; target: Int32Array; why: string[];
  carryFood: Float32Array; carryWood: Float32Array; carryMeat: Float32Array;
  dir: Uint8Array; // 0 down, 1 up, 2 right, 3 left
  moving: Uint8Array; // 0 still, 1 walk, 2 run
  knows: Uint32Array;
  /** the second knowledge mask (KNOWLEDGE2: the hamlet era on) */
  knows2: Uint32Array;
  /** further knowledge words (TECH on), KX per person */
  kx: Uint32Array;
  /** are there wild horses on the island (to be tamed for riding)? */
  horsesWild?: boolean;
  /** how fast history moves: a multiplier on invention chances from the settling-down era on (1 = compressed history, the default; ~0.03 = historical pace). Everyday life is not affected. */
  pace: number;
  look: Uint8Array; // skin (2 bits) | hair (3 bits) << 2 | long hair << 5
  hunterPref: Float32Array;
  partner: Int32Array; pregnant: Float32Array; mother: Int32Array;
  /** the mother's partner at the birth (-1 unknown) */
  father: Int32Array;
  /** where a person stands in a settled band (EST; refreshed each year by landYearly): noble, priest, craftsman, farmer, landless, unfree */
  estate: Uint8Array;
  stalking: Uint8Array;
  stuck: Uint16Array;
  logs: LogEntry[][];
  free: number[]; nextUid: number; rng: () => number;
  camps: Camp[]; camp: number;
  /** while the band is on the move: where to */
  move: Move | null;
  events: LogEntry[];
  /** each band's own chronicle (latest 40 per band, by band id), so a band's history is not drowned by a busy island */
  bandEvents: LogEntry[][];
  /** living members of each band, in index order: a cache rebuilt each tick and whenever someone is born, dies or changes band (`members`) */
  roster?: number[][];
  rosterDirty?: boolean;
  /** every event ever logged (the list above keeps only the latest 60) */
  eventsTotal: number;
  /** the island year by year (taken at each new year): people alive, living bands, the highest era */
  annals: { year: number; people: number; bands: number; era: number; /** deaths that year: hunger and thirst, illness, violence */ starved?: number; ill?: number; killed?: number; /** the year's climate: 1 a cold spell, 2 a year without a summer */ cold?: number; /** homes whose harvest failed */ lean?: number }[];
  /** s.deaths when the last year was written into the annals */
  annalDeaths?: number[];
  /** ruling houses that have fallen: whose band, when, how many rulers, how it ended (the last 40) */
  houses?: { name: string; band: number; from: number; to: number; rulers: number; end: string }[];
  /** the sicknesses the island has known (an outbreak's `ill` indexes it; at most 32) */
  ills: Ill[];
  /** per person: bit k set = lived through sickness k (immune to it for life) */
  had: Uint32Array;
  /** trade between pairs of bands (key 'lo-hi' by band id): goods carried, fading each year; for the map */
  routes: Map<string, { a: number; b: number; n: number }>;
  /** the faiths of the island (docs/PROGRESSION.md §7, track 6), by id; bands hold one (Band.faith) */
  faiths: Faith[];
  /** foot wear per tile (tiles walked through it, fading as the grass grows back) and the tiles
   *  that have any; `path` is 0 none, 1 faint track, 2 trail, 3 path; `pathVersion` bumps when a level changes */
  wear: Float32Array; worn: Set<number>; path: Uint8Array; pathVersion: number;
  /** who claims the land: one band id per TERR×TERR-tile cell (-1 none), recomputed every few days; `territoryVersion` bumps on change */
  territory: Int16Array; territoryVersion: number;
  /** once-only milestones already told in the chronicle (the first tent, the first pit house…) */
  firsts: Set<string>;
  /** bands that have lost a camp to a flood: they keep off the flood plain from then on */
  floodWary: Set<number>;
  births: number; deaths: number[]; discoveries: number;
  /** food brought into the store / eaten from it / eaten straight while foraging (running totals) */
  foodIn: number; foodEaten: number; foodField: number;
  /** people's positions for the animals (fauna.setHumans) */
  presence: { n: number; x: Float32Array; y: Float32Array; stalking: Uint8Array };
  /** 1 = stepped coarsely this tick, at home in a big village (docs/SCALE.md stage B); the renderer eases them along */
  homeDay: Uint8Array;
  /** steps-to-camp over a window around the camp (BFS round rivers and cliffs; -1 = can't) */
  home: { field: Int16Array; x0: number; y0: number };
  /** what the land round camp yields to gatherers right now (siteFood, refreshed daily) */
  forage: number;
  /** the opening: embers still carried in a horn, kindled when the band reaches its camp */
  embers: number;
  /** family (household) of each person: the root person's index; recomputed daily (computeFamilies) */
  family: Int32Array;
  /** what i thinks of j (−1..1) at [i * MAX_PEOPLE + j]; standing (respect) per person; generosity (a trait) */
  opinion: Float32Array; standing: Float32Array; generosity: Float32Array;
  /** temper (a trait): −1 peaceable … 1 fierce; it matters most in the one a band listens to */
  temper: Float32Array;
  /** days of grief left after losing someone close */
  grief: Float32Array;
  /** happiness (0..1), drifting each day toward what their life gives them (moodFactors); days of gladness left after something good, and what (GLAD) */
  mood: Float32Array; cheer: Float32Array; cheerWhy: Uint8Array;
  /** a specialist's craft (CRAFT: 0 none, smith, potter, priest, trader): fed from the store, they work at it all day */
  craft: Uint8Array;
  /** a feeling shown over the head for a moment (EMOTE), and how much longer (days) */
  emote: Uint8Array; emoteT: Float32Array;
  /** the band's customs (rolled per seed, will drift per band): see docs/EARLY-LIFE.md §6 */
  tradition: { burial: 0 | 1 | 2; kinFirst: boolean; talkItOut: boolean; /** after marriage between bands: 0 wife moves, 1 husband moves, 2 either */ residence: 0 | 1 | 2 };
  /** remembered camp sites: where, which season (0 spring … 3 winter), how well it fed them per day */
  places: Place[];
  /**
   * Bands (docs/EARLY-LIFE.md §2): each person belongs to one (band[i]). The fields above —
   * camp, move, home, forage, embers, tradition, places — are the *current* band's, swapped in
   * by useBand() while that band is stepped, so person-level code reads them unchanged.
   */
  bands: Band[]; band: Int32Array; cur: number;
  /** the summer gathering of the bands, while it lasts: where, until when, who came */
  gathering: { x: number; y: number; host: number; until: number; bands: number[]; year: number; feasted: boolean; stone?: boolean } | null;
  /** the year of the last gathering (one a summer) */
  lastGathering: number;
  /** marks left on the land: graves (style = burial custom) and middens of old camps */
  marks: { kind: 'grave' | 'midden' | 'stone'; x: number; y: number; day: number; style: number; name: string }[];
  /** a visitor's host band (-1 = not visiting) and how long they have stayed (days) */
  visiting: Int32Array; visitT: Float32Array; visitDay: Int32Array;
  /** a trader's pack: which good (index into GOOD_KEYS, -1 none) and how much, carried to a host band or home */
  pack: Int8Array; packAmt: Float32Array;
  /** the day a person was last wounded in a fight between bands (-1 never) */
  wounded: Int32Array;
  /** the band whose people dealt that wound (-1 none): a death from it is a debt of blood */
  woundedBy: Int32Array;
  /** a captive: the band they were taken from (-1 free), and when */
  captive: Int32Array; captiveDay: Int32Array;
  /** the day a person last changed band of their own accord (defection), -1 never */
  defected: Int32Array;
}

/**
 * A camp move. Decided at the council, then the band breaks camp at first light the next day
 * (`depart`, a tick) and walks in a file behind its most respected member (`order`).
 */
export interface Move { x: number; y: number; shelter: number; ember: boolean; since: number; depart: number; started: boolean; order: number[];
  /** a routine move (the seasonal round, better ground): the chronicle tells it on arrival only, with this ('their autumn camp') */
  routine?: string; /** the camp they set out from, and whether they have turned back to it (a way they could not find) */ from?: { x: number; y: number }; back?: boolean; /** a trek into far country (days, nights on the trail) */ long?: boolean; dist?: number; /** where each walker is in `order` (built when first needed) */ at?: Map<number, number> }

export interface Place { x: number; y: number; season: number; yield: number; shelter: number; visits: number }
export interface Band {
  id: number; name: string; parent: number; founded: number;
  /** how much this band feels the other bands are "us" (−1..1), by band id (docs/EARLY-LIFE.md §4) */
  affinity: number[];
  /** the band's marker colour (ochre headband or necklace), an index into the renderer's palette */
  color: number;
  /** the day the band first had each piece of knowledge (by KNOWLEDGE index), -1 = not (yet) known; for the UI */
  known: number[];
  camp: number; move: Society['move']; home: Society['home']; forage: number; embers: number;
  tradition: Society['tradition']; places: Place[];
  /** the one it listens to (person index, −1 none) and their name (for the chronicle) */
  leader?: number; leaderName?: string;
  /** where to go back to when a gathering ends (its home camp, if it had one) */
  returnTo?: { x: number; y: number } | null;
  /** the land it knows (cells of RC tiles: 0 unknown, 1 heard of, 2 seen, 3 walked) */
  range: Uint8Array;
  /** pressure to leave (0..1, remembered over a season), scouts out, their last word, when last sent */
  stress?: number;
  /** the day a beast last killed one of them (the children are kept close for a few years after) */
  beastDay?: number;
  /** the last year its harvest failed (less than about half a crop), and the last lean year it ate its seed grain */
  lean?: number; seedEaten?: number;
  party?: { members: number[]; tx: number; ty: number; start: number; bx: number; by: number; best: number; back: boolean; dir: string } | null;
  report?: { x: number; y: number; score: number; day: number } | null;
  scouted?: number;
  /** the day the band's herd was last raided (stock theft), and beasts lost to predators since */
  raided?: number; losses?: number;
  /** a man-eater preying on the band (the animal's uid): hunters go after it */
  maneater?: number;
  /** the day of its last great fire */
  fire?: number;
  /** the day a wildfire last reached the camp */
  wildfire?: number;
  /** wrongs it holds against other bands, by band id (a killing ≈ 1); fades over a generation */
  grudge?: number[];
  /** a war party out: who, against whom, why, and what it is bringing back */
  war?: War | null;
  /** the day of its last raid (war parties are not sent every season) */
  lastRaid?: number;
  /** a chiefdom: the leader's line holds the leadership, neighbours bring tribute, captives stay thralls */
  chief?: boolean;
  /** the highest era it has reached (for the chronicle) */
  eraSeen?: number;
  /** a sickness running through the band (an outbreak), and the day it is safe from another */
  sick?: { name: string; start: number; until: number; dead: number; severity: number; /** which of s.ills (old saves: none) */ ill?: number } | null;
  /** its ways, house form and layout (docs/PROGRESSION.md §2) */
  culture?: Culture;
  immune?: number;
  /** what its adults were seen doing today (feeds the ways) */
  tally?: number[];
  /** the TECH words its members know between them (refreshed daily) */
  tech?: Uint32Array;
  /** discoveries kept in its records (once it writes), by ALL_KNOWLEDGE index: not lost when the knower dies */
  records?: number[];
  /** who rules past the chiefdom (docs/PROGRESSION.md §4, era 5): a war king, the temple keepers, or a league of market towns */
  polity?: Polity;
  /** the band whose market league this band belongs to (its founder's id) */
  league?: number;
  /** how many neighbours brought tribute at the last harvest */
  tributaries?: number;
  /** day of a split over faith (the reformation): once per band */
  schism?: number;
  /** mean happiness of its adults (refreshed daily) */
  mood?: number;
  /** how many of its people work at each craft (by CRAFT index; refreshed daily) */
  crafts?: number[];
  /** bands sworn to stand together (docs/PROGRESSION.md §7, track 4): no raids between them, a wrong to one is a wrong to both */
  allies?: number[];
  /** the band it was conquered by and now pays tribute to (a vassal), and since when */
  overlord?: number; vassalSince?: number;
  /** the day its present ruler took over (a new ruler is when vassals rebel) */
  reignFrom?: number;
  /** a child heir on the seat: the ward (slot and uid, to know them again) while `leader` is the regent who rules for them */
  regency?: { ward: number; uid: number; name: string; from: number };
  /** who has led it, and from when (the last few; for the Bands view) */
  reigns?: { name: string; from: number; heir?: boolean }[];
  /** a chiefdom's ruling house (named for its founder): since when, how many have ruled from it */
  house?: { name: string; from: number; rulers: number };
  /** how a family's fields pass on (docs/PROGRESSION.md §7, track 3): to all the children, or to the eldest son */
  inherit?: 'share' | 'eldest';
  /** the anger of those with nothing (0..1, weighed each year), and the last rising */
  unrest?: number; rose?: number;
  /** a chief's death contested by a rival (person index): the band breaks in a civil war */
  dispute?: { rival: number; heir: number; dead: string };
  /** the landless are leaving to clear land of their own (set by landYearly, taken up by maybeSplit) */
  exodus?: boolean;
  /** landless men are taking to the woods, after a rising put down or in a hungry year (taken up by maybeSplit) */
  outlaws?: 'rising' | 'hunger';
  /** outlaws in the woods since this day: they live by taking from others, and everyone is against them */
  outlaw?: number;
  /** the faith it keeps (Society.faiths id), and the last day a prophet rose among it */
  faith?: number; prophet?: number;
  /** a prophet's teaching branded a heresy here: their followers will go (taken up by maybeSplit) */
  heresy?: { prophet: number; faith: number };
}
/**
 * A faith (docs/SETTLEMENTS.md §8, PROGRESSION.md §7 track 6). Spirits: what a hamlet's land and beasts
 * make sacred, kept at its standing stone. Revealed: a prophet's teaching, born in a crisis, carried
 * by missionaries and traders.
 */
export interface Faith {
  id: number; name: string; kind: 'spirits' | 'revealed';
  /** what it teaches (revealed faiths): plague → purity, famine → sharing, conquest → deliverance */
  tenet?: 'purity' | 'sharing' | 'deliverance';
  /** a beast its keepers will not hunt (spirits of a grazer), SPECIES index */
  taboo?: number;
  /** where it was born (the holy site), when, by whom, and in what */
  x: number; y: number; founded: number; band: number; founder?: string; crisis?: string;
  /** the faith it broke from (a heresy or a reformed church) */
  parent?: number;
}
export type Polity = 'king' | 'temple' | 'league' | 'empire' | 'republic' | 'riders' | 'feudal' | 'crown' | 'absolute';
/** a war king's line: a kingdom, an empire grown from one, a feudal lordship or a crown ruling through officials */
const royal = (b: Band) => b.polity === 'king' || b.polity === 'empire' || b.polity === 'feudal' || b.polity === 'crown' || b.polity === 'absolute';
export interface War { members: number[]; target: number; kind: 'revenge' | 'pillage' | 'conquest'; start: number; struck: boolean; loot: { food: number; goods: Goods; beasts: number; species: number }; /** a campaign: the day the siege began, days of food carried */ siege?: number; supply?: number }

/** Make band b the current context (its camp, move, memory…) for the code that follows. */
function useBand(s: Society, b: Band) {
  s.cur = b.id; s.camp = b.camp; s.move = b.move; s.home = b.home; s.forage = b.forage; s.embers = b.embers;
  s.tradition = b.tradition; s.places = b.places;
}
/** Write the current context back into its band. */
function keepBand(s: Society, b: Band) {
  b.camp = s.camp; b.move = s.move; b.home = s.home; b.forage = s.forage; b.embers = s.embers;
  b.tradition = s.tradition; b.places = s.places;
}
const member = (s: Society, j: number) => s.alive[j] === 1 && s.band[j] === s.cur;
/** knowledge by index into ALL_KNOWLEDGE (either mask) */
const hasK = (s: Society, i: number, k: number) => { const w = kWord(k); return ((w === 0 ? s.knows[i] : w === 1 ? s.knows2[i] : s.kx[i * KX + w - 2]) & kBit(k)) !== 0; };
const giveK = (s: Society, i: number, k: number) => { const w = kWord(k); if (w === 0) s.knows[i] |= kBit(k); else if (w === 1) s.knows2[i] |= kBit(k); else s.kx[i * KX + w - 2] |= kBit(k); };
/** does person i know discovery k (index into ALL_KNOWLEDGE)? */
export const personKnows = hasK;
const kxDiff = (s: Society, a: number, b: number) => { for (let w = 0; w < KX; w++) if (s.kx[a * KX + w] & ~s.kx[b * KX + w]) return true; return false; };
/** the first discovery `a` knows and `b` does not (-1 if none) */
const firstGap = (s: Society, a: number, b: number) => {
  if (!(s.knows[a] & ~s.knows[b]) && !(s.knows2[a] & ~s.knows2[b]) && !kxDiff(s, a, b)) return -1;
  for (let k = 0; k < ALL_KNOWLEDGE.length; k++) if (hasK(s, a, k) && !hasK(s, b, k)) return k;
  return -1;
};
/** The living members of band `b`, in index order (the same order as a scan of everyone). Don't hold on to the list across a birth, death or move between bands. */
export function members(s: Society, b: number): number[] {
  if (s.rosterDirty || !s.roster) {
    const r: number[][] = s.bands.map(() => []);
    for (let j = 0; j < s.n; j++) if (s.alive[j]) (r[s.band[j]] ??= []).push(j);
    s.roster = r; s.rosterDirty = false;
  }
  return s.roster[b] ?? NONE;
}
const NONE: number[] = [];
/** someone was born, died or changed band: the rosters are rebuilt when next asked for */
const rosterChanged = (s: Society) => { s.rosterDirty = true; };
export const bandSize = (s: Society, b: number) => members(s, b).length;

const HOME_R = 40, HOME_W = HOME_R * 2 + 1;

/** Breadth-first distances from the camp tile, so people can find their way back round obstacles. */
function buildHomeField(s: Society, w: WorldData) {
  // while the band is on the move, the field leads to the new site
  const c = s.move?.started ? s.move : s.camps[s.camp];
  const f = s.home.field;
  f.fill(-1);
  if (!c) return;
  let mask = 0;
  for (let i = 0; i < s.n; i++) if (s.alive[i]) mask |= s.knows[i];
  const x0 = Math.floor(c.x) - HOME_R, y0 = Math.floor(c.y) - HOME_R;
  s.home.x0 = x0; s.home.y0 = y0;
  const q = new Int32Array(HOME_W * HOME_W);
  // each tile's footing, looked at once (the flood below asks about each tile many times)
  const ok = new Uint8Array(HOME_W * HOME_W);
  for (let y = 0; y < HOME_W; y++) for (let x = 0; x < HOME_W; x++) ok[y * HOME_W + x] = personWalkable(w, x0 + x + 0.5, y0 + y + 0.5, mask) ? 1 : 0;
  let head = 0, tail = 0;
  const start = HOME_R * HOME_W + HOME_R;
  f[start] = 0; q[tail++] = start;
  while (head < tail) {
    const k = q[head++], kx = k % HOME_W, ky = (k / HOME_W) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = kx + dx, ny = ky + dy;
      if (nx < 0 || ny < 0 || nx >= HOME_W || ny >= HOME_W) continue;
      const nk = ny * HOME_W + nx;
      if (f[nk] >= 0 || !ok[nk]) continue;
      // no corner-cutting past a blocked tile
      if (dx && dy && (!ok[ky * HOME_W + kx + dx] || !ok[(ky + dy) * HOME_W + kx])) continue;
      f[nk] = f[k] + 1; q[tail++] = nk;
    }
  }
}

/** Walk toward a spot in camp, following the home field when the straight line is blocked. */
function walkHome(s: Society, w: WorldData, i: number, hx: number, hy: number, speed: number): number {
  const fx = Math.floor(s.x[i]) - s.home.x0, fy = Math.floor(s.y[i]) - s.home.y0;
  const d = Math.hypot(hx - s.x[i], hy - s.y[i]);
  if (d < 2.5 || fx < 0 || fy < 0 || fx >= HOME_W || fy >= HOME_W) return step(s, w, i, hx, hy, speed);
  const f = s.home.field, here = f[fy * HOME_W + fx];
  if (here < 0) {
    // cut off (across a stream, in a pocket): make for the nearest ground with a way home
    let bd = Infinity, nx = -1, ny = -1;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      const x = fx + dx, y = fy + dy;
      if (x < 0 || y < 0 || x >= HOME_W || y >= HOME_W || f[y * HOME_W + x] < 0) continue;
      const dd = dx * dx + dy * dy + f[y * HOME_W + x] * 0.01;
      if (dd < bd) { bd = dd; nx = x; ny = y; }
    }
    if (nx < 0) return step(s, w, i, hx, hy, speed);
    // wading or scrambling across a short gap if need be
    const tx = s.home.x0 + nx + 0.5, ty = s.home.y0 + ny + 0.5;
    if (step(s, w, i, tx, ty, speed) === 0 && s.stuck[i] > 5) { s.x[i] = tx; s.y[i] = ty; s.stuck[i] = 0; }
    return d;
  }
  // the straight line is clear: just walk it
  if (s.stuck[i] === 0 && reachable(w, s.x[i], s.y[i], hx, hy, s.knows[i])) return step(s, w, i, hx, hy, speed);
  let best = here, bx = -1, by = -1;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const nx = fx + dx, ny = fy + dy;
    if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= HOME_W || ny >= HOME_W) continue;
    const v = f[ny * HOME_W + nx];
    if (v >= 0 && v < best) { best = v; bx = nx; by = ny; }
  }
  if (bx < 0) return step(s, w, i, hx, hy, speed);
  step(s, w, i, s.home.x0 + bx + 0.5, s.home.y0 + by + 0.5, speed);
  return d;
}

const SYL = ['ka', 'ru', 'mi', 'to', 'sa', 'en', 'li', 'bo', 'ar', 'un', 'ta', 'ne', 'ko', 'ha', 'yi', 'du', 'ol', 'ma', 'ri', 'wa', 'ze', 'ip', 'na', 'go'];
function makeName(r: () => number): string {
  const n = 2 + (r() < 0.25 ? 1 : 0);
  let s = '';
  for (let k = 0; k < n; k++) s += SYL[Math.floor(r() * SYL.length)];
  return s[0].toUpperCase() + s.slice(1);
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const tileOf = (w: WorldData, x: number, y: number) => {
  const tx = Math.floor(x), ty = Math.floor(y);
  return tx < 0 || ty < 0 || tx >= w.width || ty >= w.height ? -1 : ty * w.width + tx;
};
/** Season temperature offset now (people can walk on frozen lakes). */
let seasonNow = 0;
/** the cold of the age today (climateCold, ≤ 0) */
let coldNow = 0;
export function personWalkable(w: WorldData, x: number, y: number, mask = 0): boolean {
  const i = tileOf(w, x, y);
  if (i < 0) return false;
  if (isWater(w.biome[i])) return isFrozen(w, i, seasonNow);
  if (w.terrain[i] === 3 && !knows(mask, K.climbing)) return false; // cliffs need ropes
  if (w.river[i] === 3 && !knows(mask, K.swimming)) return false; // big rivers need swimming
  return true;
}
let ecoRef: Ecology | null = null;
let dayNow = 0;
let tickNow = 0;
let phaseNow = 0;
/** what the band being stepped knows between them (ideas combine across people) */
let bandMaskNow = 0;
/** how many people the band being stepped has (for spreading them round the camp) */
let bandCountNow = 0;
/** the current band's second knowledge mask (KNOWLEDGE2) */
let bandMask2Now = 0;
/** people alive in the band this tick (crowded camps breed disease) */
let crowd = 0;
const dayOf = (tick: number) => Math.floor(tick / TICKS_PER_DAY);

/** Open water a dugout can go on: lakes, rivers and the shallow sea (where there are fish), not ice or the deep sea. */
function boatWater(w: WorldData, x: number, y: number): boolean {
  const i = tileOf(w, x, y);
  return i >= 0 && isWater(w.biome[i]) && !!ecoRef && ecoRef.capF[i] > 0 && !isFrozen(w, i, seasonNow);
}
/** Fishing from a canoe: this person may go out on the water. */
const inCanoe = (s: Society, i: number) => s.task[i] === Task.Fish && (s.knows2[i] & K2.canoe) !== 0;
/** Is (bx, by) reachable from (ax, ay) along a straight walkable line? (No pathfinding yet.) */
function reachable(w: WorldData, ax: number, ay: number, bx: number, by: number, mask: number): boolean {
  const d = Math.hypot(bx - ax, by - ay), n = Math.ceil(d / 0.5);
  for (let k = 1; k <= n; k++) if (!personWalkable(w, ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n, mask)) return false;
  return true;
}

/** Food the land around (x, y) offers people: berries, roots (shrub), and small game. */
function siteFood(w: WorldData, eco: Ecology, x: number, y: number, r: () => number): number {
  let food = 0;
  for (let k = 0; k < 16; k++) {
    const a = r() * Math.PI * 2, d = 1.5 + r() * 6; // the land a forager can work in a day
    const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d;
    const i = tileOf(w, px, py);
    if (i < 0 || isWater(w.biome[i]) || !reachable(w, x, y, px, py, START_KNOWLEDGE)) continue;
    food += eco.berries[i] * 3 + eco.shrub[i] * 0.8 + eco.grass[i] * 0.9;
  }
  return food / 16;
}

/** How good a place is to camp right now (higher is better). */
function siteScore(s: Society, w: WorldData, eco: Ecology, fauna: Fauna, x: number, y: number, shelter: number, cold: number): number {
  const i = tileOf(w, x, y);
  if (i < 0 || isWater(w.biome[i]) || w.elevation[i] < SEA_LEVEL) return -1;
  const b = w.biome[i];
  if (b === Biome.Snow || b === Biome.Mountain || b === Biome.Marsh || b === Biome.Bog) return -1;
  const wd = fauna.waterDist[i];
  // water is fetched many times a day: camps sit by it (a day is short; every walk counts)
  const water = wd <= 2 ? 1 : wd <= 4 ? 0.6 : -1;
  if (water < 0) return -1;
  const warm = clamp01((w.temperature[i] - 0.15) * 2);
  const food = siteFood(w, eco, x, y, s.rng);
  // by a stream, not in it: the hearth wants dry ground a couple of steps from the water
  if (!dryGround(w, x, y, 2)) return -1;
  // the flood plain: rich but wet. Everyone shuns ground under water now; a band that has been
  // flooded out keeps off low ground by big rivers, most of all in the wet months
  const prone = w.floodplain[i] / 255;
  const wetSeason = phaseNow > 0.7 || phaseNow < 0.3 ? 1 : 0.45;
  const wary = s.floodWary.has(s.cur) ? 1 : 0.3;
  const flood = (w.river[i] >= 2 ? 0.15 : 0) + prone * (0.2 + 0.9 * wary) * wetSeason + eco.flood[i] * 3;
  // in the cold, fuel: a winter camp on bare moor or tundra cannot keep a fire or put up boughs
  const fuel = cold > 0.05 ? cold * (1 - clamp01(fuelNear(w, eco, x, y) / 0.2)) * 1.2 : 0;
  return food * 2 + water * 0.6 + warm * 0.5 + (shelter === 2 ? 0.9 : shelter === 1 ? 0.5 : 0) * (0.3 + cold) - flood - fuel;
}

/** Wood and brush within a fetch of (x, y): trees count fully, shrub by half (0 = bare ground). */
function fuelNear(w: WorldData, eco: Ecology, x: number, y: number): number {
  let sum = 0, n = 0;
  const x0 = Math.floor(x), y0 = Math.floor(y);
  for (let dy = -8; dy <= 8; dy += 2) for (let dx = -8; dx <= 8; dx += 2) {
    if (dx * dx + dy * dy > 64) continue;
    const t = tileOf(w, x0 + dx + 0.5, y0 + dy + 0.5);
    if (t < 0) continue;
    n++;
    if (!isWater(w.biome[t])) sum += eco.trees[t] + eco.shrub[t] * 0.5;
  }
  return n ? sum / n : 0;
}

export function createSociety(world: WorldData, eco: Ecology, fauna: Fauna): Society {
  // module state must not leak from a previous run (determinism)
  seasonNow = seasonTemp(0); coldNow = 0; ecoRef = eco; dayNow = 0;
  const N = MAX_PEOPLE;
  const rng = mulberry32(hashSeed(world.seed) ^ 0xba0d);
  const s: Society = {
    n: 0, pace: 1,
    alive: new Uint8Array(N), uid: new Uint32Array(N), name: new Array(N).fill(''),
    sex: new Uint8Array(N), age: new Float32Array(N), lifespan: new Float32Array(N),
    x: new Float32Array(N), y: new Float32Array(N), tx: new Float32Array(N), ty: new Float32Array(N),
    energy: new Float32Array(N), thirst: new Float32Array(N), fatigue: new Float32Array(N), health: new Float32Array(N), cold: new Float32Array(N),
    task: new Uint8Array(N), taskT: new Float32Array(N), target: new Int32Array(N).fill(-1), why: new Array(N).fill(''),
    carryFood: new Float32Array(N), carryWood: new Float32Array(N), carryMeat: new Float32Array(N),
    dir: new Uint8Array(N), moving: new Uint8Array(N), knows: new Uint32Array(N), knows2: new Uint32Array(N), kx: new Uint32Array(N * KX), look: new Uint8Array(N),
    hunterPref: new Float32Array(N), partner: new Int32Array(N).fill(-1), pregnant: new Float32Array(N), mother: new Int32Array(N).fill(-1), father: new Int32Array(N).fill(-1), estate: new Uint8Array(N),
    stalking: new Uint8Array(N), stuck: new Uint16Array(N), logs: Array.from({ length: N }, () => []),
    free: [], nextUid: 1, rng, camps: [], camp: -1, move: null, events: [], bandEvents: [], eventsTotal: 0, annals: [], routes: new Map(), faiths: [],
    wear: new Float32Array(world.width * world.height), worn: new Set(), path: new Uint8Array(world.width * world.height), pathVersion: 0, territory: new Int16Array(Math.ceil(world.width / TERR) * Math.ceil(world.height / TERR)).fill(-1), territoryVersion: 0, firsts: new Set(), floodWary: new Set(),
    births: 0, deaths: [0, 0, 0, 0, 0, 0, 0, 0], discoveries: 0, foodIn: 0, foodEaten: 0, foodField: 0,
    presence: { n: 0, x: new Float32Array(N), y: new Float32Array(N), stalking: new Uint8Array(N) }, homeDay: new Uint8Array(N),
    home: { field: new Int16Array(HOME_W * HOME_W).fill(-1), x0: 0, y0: 0 }, forage: 1, embers: 0, family: new Int32Array(N).fill(-1),
    opinion: new Float32Array(N * N), standing: new Float32Array(N), generosity: new Float32Array(N), temper: new Float32Array(N), grief: new Float32Array(N), mood: new Float32Array(N).fill(0.55), cheer: new Float32Array(N), cheerWhy: new Uint8Array(N), craft: new Uint8Array(N),
    emote: new Uint8Array(N), emoteT: new Float32Array(N),
    tradition: { burial: 0, kinFirst: false, talkItOut: true, residence: 2 }, places: [],
    bands: [], band: new Int32Array(N), cur: 0, gathering: null, lastGathering: -1, marks: [], visiting: new Int32Array(N).fill(-1), visitT: new Float32Array(N), visitDay: new Int32Array(N), pack: new Int8Array(N).fill(-1), packAmt: new Float32Array(N), wounded: new Int32Array(N).fill(-1), woundedBy: new Int32Array(N).fill(-1), captive: new Int32Array(N).fill(-1), captiveDay: new Int32Array(N), defected: new Int32Array(N).fill(-1), had: new Uint32Array(N), ills: [],
  };

  // Where the band starts: the best of many sampled places (fresh water, food, mild, shelter near)
  let best = -Infinity, bx = world.width / 2, by = world.height / 2, bShelter = 0;
  for (let k = 0; k < 1500; k++) {
    const i = Math.floor(rng() * world.biome.length);
    const x = (i % world.width) + 0.5, y = ((i / world.width) | 0) + 0.5;
    const t = world.temperature[i];
    if (t < 0.35 || t > 0.72) continue;
    const sc = siteScore(s, world, eco, fauna, x, y, world.shelter[i], 0.2);
    if (sc > best) { best = sc; bx = x; by = y; bShelter = world.shelter[i]; }
  }
  foundCamp(s, world, bx, by, bShelter, 0, true);

  // The founding band: two elders, eight adults, four children
  const ages = [52, 47, 34, 31, 29, 27, 24, 22, 20, 18, 9, 7, 4, 1];
  ages.forEach((years, k) => {
    const p = addPerson(s, bx + (rng() - 0.5) * 4, by + (rng() - 0.5) * 4, k % 2, years * YEAR + rng() * YEAR);
    s.lifespan[p] = Math.max(s.lifespan[p], s.age[p] + (8 + rng() * 15) * YEAR);
    s.knows[p] = years >= 15 ? START_KNOWLEDGE : 0;
  });
  // pair up some adults; children belong to a mother
  const adults = (sex: number) => [...Array(s.n).keys()].filter((i) => s.sex[i] === sex && s.age[i] > ADULT && s.age[i] < ELDER);
  const women = adults(0), men = adults(1);
  for (let k = 0; k < Math.min(women.length, men.length) - 1; k++) { s.partner[women[k]] = men[k]; s.partner[men[k]] = women[k]; }
  for (let i = 0; i < s.n; i++) if (s.age[i] < ADULT) s.mother[i] = women[i % women.length] ?? -1;
  event(s, 0, `${s.n} people make camp ${bShelter === 2 ? 'in a cave' : bShelter === 1 ? 'under a rock overhang' : 'in the open'}, carrying embers from a lightning fire. No one knows how to make fire.`);
  updatePresence(s);
  return s;
}

export function addPerson(s: Society, x: number, y: number, sex: number, age: number): number {
  const reused = s.free.length > 0;
  const i = reused ? s.free.pop()! : s.n < MAX_PEOPLE ? s.n++ : -1;
  if (i < 0) return -1;
  // a slot of the dead taken again: nothing may still point at it as if it were the one who died
  // (orphans would gain a newborn for a mother, a band a baby for a chief, a war party a recruit)
  if (reused) {
    for (let k = 0; k < s.n; k++) { if (s.mother[k] === i) s.mother[k] = -1; if (s.father[k] === i) s.father[k] = -1; }
    for (const b of s.bands) {
      if (b.leader === i) b.leader = -1;
      if (b.war) b.war.members = b.war.members.filter((k) => k !== i);
      if (b.party) b.party.members = b.party.members.filter((k) => k !== i);
      if (b.move) { b.move.order = b.move.order.filter((k) => k !== i); b.move.at = undefined; }
    }
    if (s.move) { s.move.order = s.move.order.filter((k) => k !== i); s.move.at = undefined; }
  }
  const r = s.rng;
  s.alive[i] = 1; rosterChanged(s); s.uid[i] = s.nextUid++; s.name[i] = makeName(r);
  s.sex[i] = sex; s.age[i] = age; s.lifespan[i] = (45 + r() * 25) * YEAR;
  s.x[i] = x; s.y[i] = y; s.tx[i] = x; s.ty[i] = y;
  s.energy[i] = 0.8; s.thirst[i] = r() * 0.3; s.fatigue[i] = r() * 0.3; s.health[i] = 1; s.cold[i] = 0;
  s.task[i] = Task.Idle; s.taskT[i] = 0; s.target[i] = -1; s.why[i] = '';
  s.carryFood[i] = 0; s.carryWood[i] = 0; s.carryMeat[i] = 0; s.dir[i] = 0; s.moving[i] = 0; s.knows[i] = 0; s.knows2[i] = 0; s.kx.fill(0, i * KX, i * KX + KX);
  s.look[i] = Math.floor(r() * 4) | (Math.floor(r() * 5) << 2) | ((r() < 0.5 ? 1 : 0) << 5);
  // a tendency, not a rule: in most forager groups men did more of the big-game hunting
  s.hunterPref[i] = r() * 0.65 + (sex === 1 ? 0.35 : 0);
  s.generosity[i] = Math.min(1, Math.max(0, 0.6 + (r() - 0.5) * 0.7));
  s.temper[i] = Math.max(-1, Math.min(1, (r() + r() - 1) * 1.1));
  s.standing[i] = 0; s.grief[i] = 0; s.mood[i] = 0.55; s.cheer[i] = 0; s.craft[i] = 0; s.emote[i] = 0; s.emoteT[i] = 0; s.visiting[i] = -1; s.visitT[i] = 0; s.wounded[i] = -1; s.defected[i] = -1; s.pack[i] = -1; s.packAmt[i] = 0; s.woundedBy[i] = -1; s.captive[i] = -1; s.had[i] = 0;
  for (let j = 0; j < MAX_PEOPLE; j++) { s.opinion[i * MAX_PEOPLE + j] = 0.1; s.opinion[j * MAX_PEOPLE + i] = 0.1; }
  s.partner[i] = -1; s.pregnant[i] = 0; s.mother[i] = -1; s.father[i] = -1; s.estate[i] = 0; s.stalking[i] = 0;
  s.logs[i] = [];
  return i;
}

/**
 * What a life is remembered by (Track 10's memory digest): pairing, children, kin lost, offices,
 * discoveries, wounds, captivity, wars, far journeys. Everyday lines scroll away (14 kept); these stay
 * (24 kept), so a notable's card and, later, a conversation can draw on the whole life.
 */
const MILESTONE = /^(Born |Paired with|Married|Gave birth|Our (son|daughter)|Came of age|Became |Began to preach|Discovered|Left with|Taken captive|Escaped|No longer a captive|Killed the |Mauled|Wounded by|Gored|Went after the man-eating|Marched with|Sent home|We leave this country|Came home from scouting with word|Caught by the fire|Burned getting|Brought home a bison calf|The river flooded|Settled among)|( died| was carried off| left me| set me aside)/;
function log(s: Society, i: number, day: number, text: string) {
  const l = s.logs[i];
  if (l.length && l[l.length - 1].text === text) return;
  const m = MILESTONE.test(text);
  l.push(m ? { day, text, m: 1 } : { day, text });
  if (l.length <= 14) return;
  let kept = 0;
  for (const e of l) if (e.m) kept++;
  if (l.length - kept > 14) l.splice(l.findIndex((e) => !e.m), 1);
  else if (kept > 24) l.splice(l.findIndex((e) => e.m), 1);
}
function event(s: Society, day: number, text: string) {
  const cur = s.bands[s.cur];
  // news between two other bands (a fight between neighbours, noticed while stepping a third) is
  // theirs: no prefix, and it goes in their chronicles, not the third's. A line naming one other
  // band is this band's dealings with it (a trade, a raid) and stays this band's.
  const named = s.bands.length > 1 ? s.bands.filter((o) => text.includes(o.name)) : [];
  const mine = !!cur && (named.length < 2 || named.includes(cur));
  if (s.bands.length > 1 && mine) text = `${cur.name}: ${text}`;
  s.events.push({ day, text });
  s.eventsTotal++;
  if (s.events.length > 60) s.events.shift();
  if (mine) bandEvent(s, s.cur, day, text);
  // the other bands it names (a raid, tribute, a trader) keep it in their chronicle too
  for (const o of named) if (o.id !== s.cur) bandEvent(s, o.id, day, text);
}
/** Where a camp is, in a few words for the chronicle: the water it lies beside and the lie of the land
 *  ('by the river in the woods', 'beside the lake among the scrub', 'up in the hills'). */
function placeWords(w: WorldData, x: number, y: number): string {
  let sea = 99, lake = 99, river = 99, bigRiver = false;
  for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
    const t = tileOf(w, x + dx, y + dy);
    if (t < 0) continue;
    const d = Math.hypot(dx, dy), b = w.biome[t];
    if (w.elevation[t] < SEA_LEVEL && b !== Biome.Lake) sea = Math.min(sea, d);
    else if (b === Biome.Lake) lake = Math.min(lake, d);
    else if (w.river[t] > 0 && d < river) { river = d; bigRiver = w.river[t] >= 2; }
  }
  const near = Math.min(sea, lake, river);
  const water = near > 4 ? '' : near === sea ? 'by the sea' : near === lake ? 'beside the lake' : bigRiver ? 'by the river' : 'by a stream';
  const t = tileOf(w, x, y), b = t >= 0 ? w.biome[t] : -1;
  let land = '';
  if (t >= 0 && w.terrain[t] >= 2) land = 'up in the hills';
  else switch (b) {
    case Biome.Forest: case Biome.Woodland: case Biome.Taiga: case Biome.Rainforest: case Biome.TemperateRainforest: land = 'in the woods'; break;
    case Biome.Marsh: case Biome.Bog: case Biome.Mangrove: land = 'at the edge of the marsh'; break;
    case Biome.Savanna: case Biome.Grassland: case Biome.Steppe: land = 'on the open grass'; break;
    case Biome.Heath: case Biome.Shrubland: land = 'among the scrub'; break;
    case Biome.Desert: case Biome.Dunes: case Biome.Badlands: land = 'in the dry country'; break;
    case Biome.Tundra: case Biome.AlpineMeadow: case Biome.Mountain: case Biome.Snow: land = 'on the bare high ground'; break;
    case Biome.Beach: land = water === 'by the sea' ? '' : 'on the sand'; break;
    default: land = t >= 0 && w.terrain[t] === 1 ? 'on a rise' : '';
  }
  return [water, land].filter(Boolean).join(' ') || 'on open ground';
}

/** A line for the chronicle when it is worth it, else for person i's diary. */
function say(s: Society, i: number, day: number, text: string, worth: boolean) {
  if (worth) event(s, day, text); else log(s, i, day, text);
}
/** Has band b's chronicle had a line containing both `a` and `b2` within the last `span` days? (Read from the
 *  saved chronicle, so a resumed save tells the same.) */
function recentEvent(s: Society, b: number, day: number, span: number, a: string, b2: string): boolean {
  const l = s.bandEvents[b];
  if (!l) return false;
  for (let k = l.length - 1; k >= 0 && l[k].day > day - span; k--) if (l[k].text.includes(a) && l[k].text.includes(b2)) return true;
  return false;
}
/** News for the whole island (no band's name in front): the island chronicle and every living band's. */
function islandEvent(s: Society, day: number, text: string) {
  s.events.push({ day, text });
  s.eventsTotal++;
  if (s.events.length > 60) s.events.shift();
  for (const b of s.bands) if (bandSize(s, b.id) > 0) bandEvent(s, b.id, day, text);
}
/** Once a day: a species people hunted out has died out on the island. */
function lastOfKind(s: Society, fauna: Fauna, day: number) {
  for (const sp of fauna.cast) {
    if (!fauna.gone[sp] || fauna.count[sp] > 0 || !first(s, `extinct:${sp}`)) continue;
    islandEvent(s, day, `The last ${SPECIES[sp].name.toLowerCase()} on the island has been killed; no one will see one again.`);
  }
}
/** Once a day: the island's chronicle notes a cold age coming and going, and a year without a summer. */
function climateNews(s: Society, w: WorldData, day: number) {
  const now = coldSpell(w.seed, day), then = coldSpell(w.seed, day - 1);
  if (now >= 0.3 && then < 0.3) islandEvent(s, day, 'The winters have grown long and the summers short; the old people say it was never so cold.');
  else if (now < 0.1 && then >= 0.1) islandEvent(s, day, 'The cold years are passing: the summers are warm again, and the snow goes early.');
  if (day % DAYS_PER_YEAR === 4 && dimYear(w.seed, Math.floor(day / DAYS_PER_YEAR))) islandEvent(s, day, 'A haze hangs over the sun; the light is dim and red at noon, and the spring is cold. No one has seen the like.');
}
function bandEvent(s: Society, band: number, day: number, text: string) {
  if (band < 0) return;
  const l = (s.bandEvents[band] ??= []);
  l.push({ day, text });
  if (l.length > 40) l.shift();
}

function foundCamp(s: Society, w: WorldData, x: number, y: number, shelter: number, day: number, ember: boolean) {
  const prev0 = s.camps[s.camp];
  if (prev0 && prev0.band !== s.cur) {
    // a new band splitting off: it takes a share of the stores and leaves the old camp standing
    const c: Camp = {
      id: s.camps.length, band: s.cur, x, y, shelter, founded: day, left: -1, foodIn0: s.foodIn,
      fire: ember ? 0.45 : 0, food: prev0.food * 0.35, wood: 1, meat: 0, dried: prev0.dried * 0.35, hides: 0, structures: [],
    };
    prev0.food *= 0.65; prev0.dried *= 0.65;
    if (prev0.goods) { const g = prev0.goods, n = noGoods(); for (const k of GOOD_KEYS) { n[k] = g[k] * 0.35; g[k] *= 0.65; } c.goods = n; }
    if (prev0.herd && prev0.herd.n >= 4) { const k = Math.floor(prev0.herd.n * 0.35); c.herd = { species: prev0.herd.species, n: k }; prev0.herd.n -= k; }
    c.structures.push({ kind: 'hearth', x, y: y + 0.3, progress: 0, angle: 0 });
    s.camps.push(c);
    s.camp = c.id;
    return;
  }
  const prev = prev0;
  // back at the winter home: camp in the same spot, and the pit houses are still standing
  const home = oldBase(s, x, y);
  if (home) { x = home.x; y = home.y; shelter = 0; }
  const c: Camp = {
    id: s.camps.length, band: s.cur, x, y, shelter, founded: day, left: -1, foodIn0: s.foodIn,
    fire: ember ? 0.45 : 0, food: prev ? prev.food * 0.8 : 1.5, wood: prev ? Math.min(prev.wood, 3) : 2, meat: prev ? prev.meat * 0.8 : 0, dried: prev ? prev.dried : 0, structures: [],
    // hides come along, and so do the tents (rolled up: their hides go up again at the new camp)
    hides: prev ? prev.hides + prev.structures.filter((t) => t.kind === 'tent').length * TENT_HIDES : 0,
    goods: prev?.goods ? { ...prev.goods } : undefined,
  };
  if (prev?.goods) prev.goods = noGoods();
  // plan the camp: a hearth, a bed per adult, windbreaks on the windward side (not in a cave)
  c.structures.push({ kind: 'hearth', x, y: y + 0.3, progress: 0, angle: 0 });
  const wa = w.windAngle; // wind blows toward wa → it comes from wa + π
  const upX = -Math.cos(wa), upY = -Math.sin(wa);
  if (shelter === 0) {
    for (let k = 0; k < 2; k++) {
      const side = (k - 0.5) * 2.2;
      const wx = x + upX * 2.6 - upY * side, wy = y + upY * 2.6 + upX * side;
      if (dryGround(w, wx, wy, 0)) c.structures.push({ kind: 'windbreak', x: wx, y: wy, progress: 0, angle: wa + Math.PI });
    }
  }
  if (home) {
    const away = day - home.left;
    c.base = true;
    for (const t of home.structures) if (lasting(t.kind)) {
      // a roof left a long while slumps and needs work before it is lived in again
      if (t.kind === 'pithouse' && away > 30) t.progress = Math.min(t.progress, 0.75);
      c.structures.push(t);
    }
    home.structures = home.structures.filter((t) => !lasting(t.kind));
    home.base = false;
    const houses = c.structures.some((t) => t.kind === 'house') ? 'houses' : 'pit houses';
    if (home.band !== s.cur && home.ruin && away >= 10 * DAYS_PER_YEAR) {
      // long empty: the roofs are gone, but the walls stand; what they show can be learned again
      const r = home.ruin;
      event(s, day, home.razed
        ? `They settled among the ruins of ${r.of}'s ${r.town ? 'town' : 'village'}, burned by ${home.razed} ${Math.round(away / DAYS_PER_YEAR)} years before, and set about roofing the old walls.`
        : `They settled among the ruins of the ${r.town ? 'town' : 'village'} ${r.of} had left ${Math.round(away / DAYS_PER_YEAR)} years before, and set about roofing the old walls.`);
      const keys = r.lore.filter((k) => !bt(s.bands[s.cur], k));
      if (keys.length) c.oldLore = { of: r.of, keys };
      for (const t of c.structures) if (t.kind !== 'field') t.progress = Math.min(t.progress, 0.85);
    } else if (home.band !== s.cur) {
      event(s, day, `They moved into the empty ${houses} that ${s.bands[home.band]?.name ?? 'another band'} had left, and set about mending them.`);
      for (const t of c.structures) if (t.kind !== 'field') t.progress = Math.min(t.progress, 0.85);
    } else event(s, day, `They came home to their ${houses}.`);
  }
  if (prev) {
    prev.left = day; prev.fire = 0;
    if (prev.herd) { c.herd = prev.herd; prev.herd = undefined; }
    if (prev.oxen) { c.oxen = true; prev.oxen = undefined; }
    // a camp lived in for a while leaves a midden of bones, shells and ash
    if (day - prev.founded >= 6) {
      // one heap per place: coming back to a spot adds to the old midden (and freshens it)
      const old = s.marks.find((m) => m.kind === 'midden' && Math.hypot(m.x - prev.x - 1.6, m.y - prev.y - 1.2) < 5);
      if (old) old.day = day;
      else addMark(s, { kind: 'midden', x: prev.x + 1.6, y: prev.y + 1.2, day, style: 0, name: '' });
    }
    // remember how the place served them, for this season (the seasonal round is built from these)
    const stayed = Math.max(1, day - prev.founded);
    const yieldPerDay = (s.foodIn - prev.foodIn0) / stayed / Math.max(1, livingCount(s));
    const season = Math.floor((((prev.founded + stayed / 2) / DAYS_PER_YEAR) % 1) * 4);
    const known = s.places.find((p) => Math.hypot(p.x - prev.x, p.y - prev.y) < 5 && p.season === season);
    if (known) { known.yield = known.yield * 0.5 + yieldPerDay * 0.5; known.visits++; }
    else s.places.push({ x: prev.x, y: prev.y, season, yield: yieldPerDay, shelter: prev.shelter, visits: 1 });
    if (s.places.length > 40) s.places.sort((a, b) => b.yield - a.yield).length = 40;
  }
  s.camps.push(c);
  s.camp = c.id;
}

/** Beds: one per adult or elder (children share), arranged around the hearth, away from the wind. */
/** Dry ground for a bed or windbreak: walkable, and no stream through it or right beside it. */
function dryGround(w: WorldData, x: number, y: number, r = 1): boolean {
  if (!personWalkable(w, x, y)) return false;
  const tx = Math.floor(x), ty = Math.floor(y);
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const i = tileOf(w, tx + dx, ty + dy);
    if (i < 0 || w.river[i] > 0 || isWater(w.biome[i])) return false;
  }
  return true;
}

const TENT_HIDES = 3;

/**
 * Shelters for sleeping in the open: lean-tos of poles and boughs (known from the start),
 * hide tents once someone knows how and the camp has the hides. A cave or overhang needs none.
 * Planned round the leeward side of the hearth; built like any structure.
 */
/**
 * Pairing, once a day. Unattached adults (including the widowed) find a partner among the
 * unattached of the other sex: not a parent, child or sibling, and not too far apart in age.
 * In a small band the choice is small, which is why later bands exchange spouses (EARLY-LIFE §2).
 */
/** Close kin who do not marry: parent and child, brother and sister (by either parent). */
function closeKin(s: Society, a: number, b: number): boolean {
  return s.mother[a] === b || s.mother[b] === a || s.father[a] === b || s.father[b] === a ||
    (s.mother[a] >= 0 && s.mother[a] === s.mother[b]) || (s.father[a] >= 0 && s.father[a] === s.father[b]);
}
/** End person i's marriage(s): their partner, or a husband's wives, are left alone. A husband whose first
 *  wife goes keeps his second as his partner. Returns those left (for their diaries). */
function unpair(s: Society, i: number): number[] {
  const p = s.partner[i], left: number[] = [];
  s.partner[i] = -1;
  for (let j = 0; j < s.n; j++) if (s.partner[j] === i) { s.partner[j] = -1; left.push(j); }
  if (p >= 0 && !left.includes(p)) left.push(p); // a second wife's husband
  if (p >= 0 && s.partner[p] < 0 && s.alive[p]) for (let j = 0; j < s.n; j++) if (j !== i && s.alive[j] && s.partner[j] === p) { s.partner[p] = j; break; }
  return left;
}
/**
 * A woman with no man free to marry (none in the band near her age, none to be had from a friendly
 * band) may become a married man's second wife, as in most forager and farming peoples: a band
 * whose men have died off still has children. The man of most standing who can keep another hearth.
 */
function secondWife(s: Society, i: number, day: number) {
  if (s.age[i] > 38 * YEAR || s.rng() > 0.25) return;
  const band = s.bands[s.band[i]];
  if (!band || band.faith !== undefined && s.faiths[band.faith]?.kind === 'revealed') return; // the revealed faiths ask one wife
  let best = -1, bs = -Infinity;
  for (const h of members(s, s.band[i])) {
    if (!member(s, h) || s.sex[h] !== 1 || s.partner[h] < 0 || s.age[h] < ADULT || s.age[h] > 55 * YEAR || closeKin(s, i, h)) continue;
    if (Math.abs(s.age[h] - s.age[i]) > 20 * YEAR) continue;
    let wives = 0;
    for (let j = 0; j < s.n; j++) if (s.alive[j] && s.partner[j] === h && s.sex[j] === 0) wives++;
    if (wives >= 2 || closeKin(s, i, s.partner[h])) continue;
    const sc = s.standing[h] + s.hunterPref[h] * 0.3 + s.rng() * 0.3;
    if (sc > bs) { bs = sc; best = h; }
  }
  if (best < 0) return;
  const w1 = s.partner[best];
  s.partner[i] = best; // his partner stays his first wife
  s.opinion[i * MAX_PEOPLE + best] = Math.max(0.5, s.opinion[i * MAX_PEOPLE + best]);
  if (w1 >= 0) bump(s, w1, i, -0.15); // the first wife is not always glad of it
  log(s, i, day, `Became ${s.name[best]}'s second wife.`);
  log(s, best, day, `Took ${s.name[i]} as a second wife.`);
  if (w1 >= 0) log(s, w1, day, `${s.name[best]} took ${s.name[i]} as a second wife.`);
  glad(s, i, GLAD.paired, 6);
  event(s, day, `${s.name[best]} took ${s.name[i]} as a second wife.`);
}
function pairUp(s: Society, day: number) {
  const r = s.rng;
  const kin = (a: number, b: number) => s.mother[a] === b || s.mother[b] === a || (s.mother[a] >= 0 && s.mother[a] === s.mother[b]);
  for (let i = 0; i < s.n; i++) {
    if (!member(s, i) || s.partner[i] >= 0 || s.age[i] < ADULT || r() > 0.05) continue;
    let best = -1, bd = Infinity;
    for (let j = 0; j < s.n; j++) {
      if (j === i || !member(s, j) || s.partner[j] >= 0 || s.sex[j] === s.sex[i] || s.age[j] < ADULT || kin(i, j)) continue;
      const gap = Math.abs(s.age[i] - s.age[j]);
      if (gap > 15 * YEAR) continue;
      const d = gap + r() * 4 * YEAR;
      if (d < bd) { bd = d; best = j; }
    }
    if (best < 0) best = marryOut(s, i, day);
    if (best < 0) { if (s.sex[i] === 0) secondWife(s, i, day); continue; }
    // others who hoped for one of them resent the match
    for (let k = 0; k < s.n; k++) {
      if (!s.alive[k] || k === i || k === best || s.partner[k] >= 0 || s.age[k] < ADULT) continue;
      if (s.sex[k] !== s.sex[best] && op(s, k, best) > 0.45) { bump(s, k, i, -0.35); log(s, k, day, `Wanted ${s.name[best]}; ${s.name[i]} got there first.`); }
      if (s.sex[k] !== s.sex[i] && op(s, k, i) > 0.45) { bump(s, k, best, -0.35); log(s, k, day, `Wanted ${s.name[i]}; ${s.name[best]} got there first.`); }
    }
    s.partner[i] = best; s.partner[best] = i;
    s.opinion[i * MAX_PEOPLE + best] = Math.max(0.6, s.opinion[i * MAX_PEOPLE + best]); s.opinion[best * MAX_PEOPLE + i] = Math.max(0.6, s.opinion[best * MAX_PEOPLE + i]);
    log(s, i, day, `Paired with ${s.name[best]}.`); log(s, best, day, `Paired with ${s.name[i]}.`);
    glad(s, i, GLAD.paired, 8); glad(s, best, GLAD.paired, 8);
    feel(s, i, EMOTE.Love, 0.6); feel(s, best, EMOTE.Love, 0.6);
    event(s, day, `${s.name[i]} and ${s.name[best]} became a pair.`);
  }
}

// ── the social life of the band (docs/EARLY-LIFE.md §3) ───────────────────────

/** Show a feeling over someone's head for a while (a third of a day). */
const feel = (s: Society, i: number, e: number, days = 0.35) => { s.emote[i] = e; s.emoteT[i] = days; };

const op = (s: Society, i: number, j: number) => s.opinion[i * MAX_PEOPLE + j];
const bump = (s: Society, i: number, j: number, d: number) => { const k = i * MAX_PEOPLE + j; s.opinion[k] = Math.max(-1, Math.min(1, s.opinion[k] + d)); };

/**
 * A hunter home with meat: it goes into the common store (sharing is the rule), and the band
 * thinks well of a giver. A stingy hunter, or a band whose custom is kin-first, keeps the best
 * part for the family; the rest of the band notices.
 */
function shareMeat(s: Society, i: number, day: number) {
  const c = s.camps[s.camp];
  const meat = s.carryMeat[i];
  s.carryMeat[i] = 0;
  s.foodIn += meat;
  const keep = s.generosity[i] < 0.3 || (s.tradition.kinFirst && s.generosity[i] < 0.6) ? 0.35 : 0;
  if (keep > 0) {
    // the family eats first
    let fed = 0;
    for (let j = 0; j < s.n; j++) if (s.alive[j] && s.family[j] === s.family[i] && s.energy[j] < 0.95) { s.energy[j] = Math.min(1, s.energy[j] + (meat * keep) / 3); fed++; }
    for (const j of members(s, s.cur)) if (member(s, j) && s.family[j] !== s.family[i]) bump(s, j, i, -0.04);
    if (meat > 0.8) say(s, i, day, `${s.name[i]} kept the best of the meat for their own family. People talked.`, !recentEvent(s, s.cur, day, 20, 'kept the best of the meat', ''));
  }
  c.meat += meat * (1 - keep);
  if (keep === 0) {
    s.standing[i] += 0.02 * meat;
    for (const j of members(s, s.cur)) if (member(s, j) && j !== i) bump(s, j, i, 0.015 * Math.min(2, meat));
  }
  log(s, i, day, keep ? 'Brought meat home; kept some for my family.' : 'Brought meat home and shared it.');
  if (!keep) feel(s, i, EMOTE.Share);
}

/**
 * Demand sharing: someone hungry asks a person carrying food. Refusing is possible but costs
 * goodwill, and a refusal between people who already dislike each other can become a quarrel.
 */
function demandShare(s: Society, i: number, day: number) {
  for (let j = 0; j < s.n; j++) {
    if (j === i || !s.alive[j] || s.carryFood[j] < 0.3) continue;
    if (Math.abs(s.x[j] - s.x[i]) > 2 || Math.abs(s.y[j] - s.y[i]) > 2) continue;
    const kin = s.family[j] === s.family[i];
    const give = kin || s.rng() < s.generosity[j] * 0.7 + op(s, j, i) * 0.4 + 0.15;
    if (give) {
      const g = Math.min(s.carryFood[j], 0.3);
      s.carryFood[j] -= g; s.energy[i] = Math.min(1, s.energy[i] + g);
      bump(s, i, j, 0.05);
      log(s, i, day, `Asked ${s.name[j]} for food; they shared.`);
    } else {
      bump(s, i, j, -0.15);
      log(s, i, day, `Asked ${s.name[j]} for food and was refused.`);
      feel(s, i, EMOTE.Hurt);
      log(s, j, day, `Refused ${s.name[i]} food.`);
      if (op(s, i, j) < -0.3) quarrel(s, i, j, day, 'food refused');
    }
    return;
  }
}

/**
 * A quarrel and how it ends: talked out at the fire (more likely with a respected elder about
 * and a custom of talking), the two avoiding each other, or a fight. (Families leaving to join
 * another band comes with multiple bands.)
 */
function quarrel(s: Society, a: number, b: number, day: number, why: string) {
  const r = s.rng;
  let mediator = -1, best = 0.05;
  for (let k = 0; k < s.n; k++) if (k !== a && k !== b && s.alive[k] && s.band[k] === s.band[a] && s.age[k] > ADULT && s.standing[k] > best) { best = s.standing[k]; mediator = k; }
  // a quarrel is the band's news while it is small, or when the leader is in it; in a big village it is gossip (the diaries keep it)
  // one patched up the same evening is news only when the leader is in it or it is between bands
  const ba = s.bands[s.band[a]], big = a === ba?.leader || b === ba?.leader || s.band[a] !== s.band[b], news = bandSize(s, s.band[a]) <= 25 || big;
  const say = (text: string, worth: boolean) => { if (worth) event(s, day, text); else { log(s, a, day, text); log(s, b, day, text); } };
  // where the law is written, a judge settles it
  const law = bt(s.bands[s.band[a]], 'law');
  const talk = (s.tradition.talkItOut ? 0.5 : 0.2) + (mediator >= 0 ? 0.25 : 0) + (law ? 0.2 : 0);
  const roll = r();
  if (roll < talk) {
    bump(s, a, b, 0.3); bump(s, b, a, 0.3);
    if (mediator >= 0) { s.standing[mediator] += 0.05; feel(s, mediator, EMOTE.Talk); }
    feel(s, a, EMOTE.Talk); feel(s, b, EMOTE.Talk);
    say(`${s.name[a]} and ${s.name[b]} quarrelled over ${why}; ${mediator >= 0 ? `${s.name[mediator]} talked them round` : 'they talked it out'} at the fire.`, big);
  } else if (roll < talk + 0.35) {
    bump(s, a, b, -0.05); bump(s, b, a, -0.05);
    feel(s, a, EMOTE.Hurt); feel(s, b, EMOTE.Hurt);
    say(`${s.name[a]} and ${s.name[b]} quarrelled over ${why} and now keep away from each other.`, big);
  } else {
    s.health[a] -= 0.15 + r() * 0.25; s.health[b] -= 0.15 + r() * 0.25;
    bump(s, a, b, -0.2); bump(s, b, a, -0.2);
    feel(s, a, EMOTE.Anger, 0.5); feel(s, b, EMOTE.Anger, 0.5);
    for (let k = 0; k < s.n; k++) if (s.alive[k] && k !== a && k !== b && (s.band[k] === s.band[a] || s.band[k] === s.band[b])) { bump(s, k, a, -0.03); bump(s, k, b, -0.03); }
    // blows are the band's news while it is small (once in a while: the chronicle is not a list of scuffles), or when it is serious
    const hurt = Math.min(s.health[a], s.health[b]) < 0.35;
    say(`${s.name[a]} and ${s.name[b]} came to blows over ${why}${hurt ? '; one of them was badly hurt' : ''}.`, big || hurt || (news && !recentEvent(s, s.band[a], day, 20, 'came to blows', '')));
  }
}

/**
 * Once a day: grief eases, care for the injured (kin tend them, which heals faster and binds
 * them closer), standing slowly fades unless renewed, and old grudges can flare into quarrels.
 */
function dailySocial(s: Society, day: number) {
  const r = s.rng;
  // people deal with those at the same fire: their own band, or the band they are visiting
  const at = (i: number) => (s.visiting[i] >= 0 ? s.visiting[i] : s.band[i]);
  const fire = new Map<number, number[]>();
  for (let i = 0; i < s.n; i++) if (s.alive[i]) { const k = at(i); let l = fire.get(k); if (!l) fire.set(k, (l = [])); l.push(i); }
  for (let i = 0; i < s.n; i++) {
    if (!s.alive[i]) continue;
    s.grief[i] = Math.max(0, s.grief[i] - 1);
    s.cheer[i] = Math.max(0, s.cheer[i] - 1);
    s.standing[i] *= 0.995;
    const near = fire.get(at(i))!;
    if (s.health[i] < 0.75) {
      for (const j of near) {
        if (j === i || s.age[j] < 10 * YEAR || op(s, j, i) < 0.3) continue;
        s.health[i] = Math.min(1, s.health[i] + 0.15);
        bump(s, i, j, 0.08);
        log(s, i, day, `${s.name[j]} tended my wounds.`);
        break;
      }
    }
    // everyday rubbing along: a few dealings a day nudge people's views of each other; the
    // generous and the tight-fisted grate on one another
    if (s.age[i] > 12 * YEAR) for (let k = 0; k < 3; k++) {
      const j = near[Math.floor(r() * near.length)];
      if (j === i || s.age[j] < 12 * YEAR) continue;
      const clash = Math.abs(s.generosity[i] - s.generosity[j]);
      bump(s, i, j, (r() - 0.47) * 0.25 - clash * 0.04);
    }
    // a grudge flares up now and then
    if (s.age[i] > 12 * YEAR && r() < 0.05 * (1 + 2.5 * Math.max(0, 0.5 - s.mood[i]))) { // the miserable are quicker to take offence
      for (const j of near) {
        if (j === i || s.age[j] < 12 * YEAR) continue;
        if (op(s, i, j) < -0.25 && r() < 0.35) { quarrel(s, i, j, day, r() < 0.5 ? 'an old grudge' : 'an insult'); break; }
      }
    }
  }
}

// ── specialists (docs/PROGRESSION.md §4, era 5) ───────────────────────────────
// A big settled village with a smithy, a kiln, a temple or a market and food to spare frees a few
// people from foraging and farming: smiths (better blades, sickles and hoes), potters (jars that
// keep food), priests (the rites: comfort, and the faith grows), traders (more trips, carried by
// someone who knows the road). They eat from the store, so a lean year sends them back to the
// fields. Their skill earns them standing: the first gap between people who work the land and
// people who do not.

export const CRAFT = { smith: 1, potter: 2, priest: 3, trader: 4, scholar: 5 } as const;
export const CRAFT_NAMES = ['', 'smith', 'potter', 'priest', 'trader', 'scholar'];
const CRAFT_WHY = ['', 'At the forge', 'At the kiln, throwing pots', 'Keeping the rites', 'Minding the market', 'Reading and copying the old writings'];
const CRAFT_AT: StructureKind[][] = [[], ['smithy'], ['kiln'], ['temple', 'shrine'], ['market'], ['monastery', 'temple']];

function specialists(s: Society, day: number) {
  const r = s.rng;
  for (const b of s.bands) {
    const size = bandSize(s, b.id);
    const have = [0, 0, 0, 0, 0, 0];
    const mine: number[] = [];
    for (const i of members(s, b.id)) if (s.alive[i] && s.band[i] === b.id) { mine.push(i); if (s.craft[i]) have[s.craft[i]]++; }
    const c = campOf(s, b);
    const settled = !!c && c.base && c.left < 0 && !b.move && size >= 30;
    const store = c ? (c.food + c.dried) / Math.max(1, size) : 0;
    const want = [0, 0, 0, 0, 0, 0];
    if (settled && store >= (bt(b, 'banking') ? 1.0 : 1.2)) {
      const built = (k: StructureKind) => c!.structures.some((t) => t.kind === k && t.progress >= 1);
      if (built('smithy')) want[CRAFT.smith] = Math.min(3, Math.floor(size / 25));
      if (built('kiln')) want[CRAFT.potter] = Math.min(3, Math.floor(size / 30));
      if (built('temple')) want[CRAFT.priest] = Math.min(3, 1 + Math.floor(size / 50)); else if (built('shrine') && size >= 40) want[CRAFT.priest] = 1;
      if (built('market')) want[CRAFT.trader] = Math.min(3, Math.floor(size / 35));
      // scholars: kept where there are schools or a monastery's library, to read, copy and work things out
      if ((bt(b, 'school') || built('monastery')) && size >= 60) want[CRAFT.scholar] = Math.min(3, Math.floor(size / 40) + (bt(b, 'printing') ? 1 : 0));
    }
    const say = (text: string) => { const prev = s.cur; s.cur = b.id; event(s, day, text); s.cur = prev; };
    // too many (a lean year, the building gone, the band smaller): the youngest go back to the fields
    const released: number[] = [];
    for (let k = 1; k < 6; k++) while (have[k] > want[k]) {
      let y = -1;
      for (const i of mine) if (s.craft[i] === k && (y < 0 || s.age[i] < s.age[y])) y = i;
      if (y < 0) break;
      s.craft[y] = 0; have[k]--; released.push(y);
      log(s, y, day, `Went back to the fields: the store cannot feed a ${CRAFT_NAMES[k]} now.`);
    }
    if (released.length >= 2 && store < 1.2) say(`A lean season at ${b.name}: ${released.map((i) => s.name[i]).join(' and ')} put down their crafts and went back to the fields.`);
    // too few: the most able take it up (for the rites, the old; for the rest, those in their prime)
    for (let k = 1; k < 6; k++) while (have[k] < want[k]) {
      let best = -1, bv = -Infinity;
      for (const i of mine) {
        if (s.craft[i] || s.age[i] < 18 * YEAR || s.age[i] > 60 * YEAR || i === b.leader || s.captive[i] >= 0 || s.pregnant[i] > 0) continue;
        const v = (k === CRAFT.priest ? s.age[i] / YEAR / 40 : 1 - Math.abs(s.age[i] / YEAR - 32) / 30) + s.standing[i] + r() * 0.5 - s.hunterPref[i] * 0.5 + (s.estate[i] === EST.landless ? 0.4 : 0); // younger sons with no land go to the crafts and the cloister
        if (v > bv) { bv = v; best = i; }
      }
      if (best < 0) break;
      s.craft[best] = k; have[k]++;
      log(s, best, day, `Became the ${CRAFT_NAMES[k]} of ${b.name}: the store feeds me, and I work at it all day.`);
      if (first(s, `craft${k}:${b.id}`)) say(`${s.name[best]} became the first ${CRAFT_NAMES[k]} of ${b.name}, fed from the store and freed from the fields.`);
    }
    b.crafts = have;
    // skill earns standing; the rites strengthen the faith
    for (const i of mine) if (s.craft[i]) s.standing[i] = Math.min(1, s.standing[i] + 0.002);
    if (have[CRAFT.priest]) markWay(b.culture, 'faith', 0.004 * have[CRAFT.priest]);
  }
}

// ── who has what: land, inheritance, estates (docs/PROGRESSION.md §7, track 3) ──
//
// In a home with fields each field is held by a family (its holder's uid; co-heirs share one). When a
// holder dies, the band's custom decides: all the children share (land splinters), or the eldest son
// takes it whole (the younger sons are left landless). Land is short when a family has less than a
// field to itself, and that is when chiefs and kings turn to the eldest. The landless go to the crafts
// and the cloister, march first, clear new land elsewhere, or rise; a rising is put down, heard, or
// walks away, depending on the ruler and the law.

/** where a person stands (Society.estate) */
export const EST = { none: 0, noble: 1, priest: 2, craft: 3, farmer: 4, landless: 5, unfree: 6 } as const;
export const EST_NAMES = ['', 'high born', 'priest', 'craftsman', 'farmer', 'landless', 'unfree'];

/** Once a year after the harvest, in a home with fields: shares pass on, common land is allotted, estates are set, and the landless weigh their lot. */
function landYearly(s: Society, b: Band, day: number) {
  const c = s.camps[s.camp];
  const mem: number[] = [];
  for (const i of members(s, b.id)) if (member(s, i)) mem.push(i);
  const ruling = !!b.chief || royal(b);
  const plain = (i: number) => (s.captive[i] >= 0 ? EST.unfree : ruling && s.estate[i] === EST.noble ? EST.noble : s.craft[i] === CRAFT.priest || s.craft[i] === CRAFT.scholar ? EST.priest : s.craft[i] ? EST.craft : EST.none);
  const fieldsL = c && c.base && c.left < 0 ? c.structures.filter((t) => t.kind === 'field' && (t.salt ?? 0) < 0.6) : [];
  if (!fieldsL.length || mem.length < 6) { for (const i of mem) s.estate[i] = plain(i); return; }
  const r = s.rng;
  b.inherit ??= 'share';
  const byUid = new Map<number, number>();
  for (const i of mem) byUid.set(s.uid[i], i);
  // the shares of the dead (and of those who left) pass to their children here, or to the widow
  const gone = new Map<number, Structure[]>();
  for (const f of fieldsL) for (const u of f.hold ?? []) if (!byUid.has(u)) { if (!gone.has(u)) gone.set(u, []); gone.get(u)!.push(f); }
  if (gone.size) {
    const slot = new Map<number, number>();
    for (let k = 0; k < s.n; k++) slot.set(s.uid[k], k);
    for (const [u, fs] of gone) {
      for (const f of fs) f.hold = f.hold!.filter((x) => x !== u);
      const h = slot.get(u);
      let heirs: number[] = [];
      if (h !== undefined) {
        heirs = mem.filter((j) => s.mother[j] === h || s.father[j] === h).sort((x, y) => s.age[y] - s.age[x]);
        if (b.inherit === 'eldest' && heirs.length) heirs = [heirs.find((j) => s.sex[j] === 1) ?? heirs[0]];
        const p = s.partner[h];
        if (!heirs.length && p >= 0 && byUid.get(s.uid[p]) === p) heirs = [p];
      }
      // one field to each child in turn; more children than fields share them
      for (let k = 0; k < Math.max(fs.length, heirs.length) && heirs.length; k++) {
        const f = fs[k % fs.length], u2 = s.uid[heirs[k % heirs.length]];
        if (!f.hold!.includes(u2) && f.hold!.length < 8) f.hold!.push(u2);
      }
      for (const f of fs) if (!f.hold!.length) f.hold = undefined;
    }
  }
  // what each household holds (a shared field counts in part)
  const fams = new Map<number, number[]>();
  for (const i of mem) { const f = s.family[i]; if (!fams.has(f)) fams.set(f, []); fams.get(f)!.push(i); }
  const land = new Map<number, number>();
  const tally = () => { land.clear(); for (const f of fieldsL) for (const u of f.hold ?? []) { const i = byUid.get(u)!; land.set(s.family[i], (land.get(s.family[i]) ?? 0) + 1 / f.hold!.length); } };
  tally();
  const head = (ms: number[]) => {
    let h = -1;
    for (const i of ms) if (s.age[i] >= ADULT && s.captive[i] < 0 && (h < 0 || (s.sex[i] === 1 && s.sex[h] === 0) || (s.sex[i] === s.sex[h] && s.age[i] > s.age[h]))) h = i;
    return h;
  };
  // where children share, parents with plenty give a married child a field of their own
  if (b.inherit === 'share') for (const [f, ms] of fams) {
    if ((land.get(f) ?? 0) >= 0.3) continue;
    const h = head(ms);
    if (h < 0) continue;
    const parent = [s.mother[h], s.father[h]].find((p) => p >= 0 && s.alive[p] && s.band[p] === b.id && (land.get(s.family[p]) ?? 0) >= 1.5);
    if (parent === undefined) continue;
    const pf = s.family[parent];
    const g = fieldsL.find((t) => t.hold?.length === 1 && s.family[byUid.get(t.hold[0])!] === pf);
    if (g) { g.hold = [s.uid[h]]; land.set(pf, land.get(pf)! - 1); land.set(f, (land.get(f) ?? 0) + 1); }
  }
  // the band's common land (new clearings, fields with no heir) goes to households with none, the biggest first
  const common = fieldsL.filter((t) => !t.hold?.length);
  if (common.length) {
    const want = [...fams.entries()].filter(([f, ms]) => (land.get(f) ?? 0) < 0.3 && head(ms) >= 0).sort((x, y) => (land.get(x[0]) ?? 0) - (land.get(y[0]) ?? 0) || y[1].length - x[1].length);
    for (const [f, ms] of want) { const g = common.pop(); if (!g) break; g.hold = [s.uid[head(ms)]]; land.set(f, (land.get(f) ?? 0) + 1); }
  }
  // estates: the ruling kin, the priests, the crafts, those with land, and those with none
  const L = b.leader ?? -1;
  if (ruling && L >= 0 && s.alive[L] && s.band[L] === b.id) {
    s.estate[L] = EST.noble;
    for (const i of mem) if (i === s.partner[L] || s.mother[i] === L || s.father[i] === L || (s.mother[L] >= 0 && s.mother[i] === s.mother[L])) s.estate[i] = EST.noble;
  }
  let low = 0, adults = 0, landless = 0, households = 0;
  for (const i of mem) {
    const e = plain(i);
    s.estate[i] = e !== EST.none ? e : (land.get(s.family[i]) ?? 0) >= 0.3 ? EST.farmer : EST.landless;
    if (s.age[i] >= ADULT) { adults++; if (s.estate[i] === EST.landless || s.estate[i] === EST.unfree) low++; if (s.estate[i] === EST.landless) landless++; }
  }
  for (const ms of fams.values()) if (head(ms) >= 0) households++;
  const say = (t: string) => event(s, day, t);
  // the custom drifts with how much land there is to go round
  const perHouse = fieldsL.length / Math.max(1, households);
  if (b.inherit === 'share' && (ruling || bt(b, 'heavyPlough')) && perHouse < 0.8 && r() < 0.12) {
    b.inherit = 'eldest';
    say(`So that the land is not split to nothing, ${b.name} now pass a family's fields whole to the eldest son; the younger ones must make their own way.`);
  } else if (b.inherit === 'eldest' && !ruling && perHouse > 1.3 && r() < 0.1) {
    b.inherit = 'share';
    say(`With land enough for all, ${b.name} divide a family's fields among all the children again.`);
  }
  // the landless weigh their lot: hunger beside full granaries is what turns it to anger
  const share = adults ? low / adults : 0;
  const h = hunger(s, b);
  b.unrest = (b.unrest ?? 0) * 0.5 + Math.max(0, share - 0.25) * (1 + 3 * h) + ((b.mood ?? 0.55) < 0.45 ? 0.1 : 0);
  if (bandEra(s, b) >= 4 && b.unrest > 0.45 && landless >= 5 && day - (b.rose ?? -1e9) > 12 * DAYS_PER_YEAR && r() < 0.5) rising(s, b, day, fieldsL, byUid, mem);
  // or younger sons simply go and clear land of their own
  else if (landless >= 6 && share > 0.3 && bandSize(s, b.id) >= 24 && r() < 0.2) b.exodus = true;
  // in a hungry year, the landless young men with nothing to lose take to the woods
  else if (bandEra(s, b) >= 3 && h > 0.35 && landless >= 4 && r() < 0.15 * (1 + Math.max(0, leadTemper(s, b)))) b.outlaws = 'hunger';
}

/** The Bands view's line on land: the custom and how many of each estate (adults), '' where there are no fields. */
export function estateLine(s: Society, b: Band): string {
  if (!b.inherit) return '';
  const n = [0, 0, 0, 0, 0, 0, 0];
  for (const i of members(s, b.id)) if (s.alive[i] && s.band[i] === b.id && s.age[i] >= ADULT) n[s.estate[i]]++;
  const names = ['', 'high born', 'priests', 'craftsmen', 'farmers', 'landless', 'unfree'];
  const parts = [4, 5, 1, 2, 3, 6].filter((k) => n[k]).map((k) => `${n[k]} ${k === 2 && n[k] === 1 ? 'priest' : k === 3 && n[k] === 1 ? 'craftsman' : k === 4 && n[k] === 1 ? 'farmer' : names[k]}`);
  return `${b.inherit === 'eldest' ? 'Land goes to the eldest son' : 'Land is shared among the children'}${parts.length ? `: ${parts.join(', ')}` : ''}${(b.unrest ?? 0) > 0.3 ? '; the landless are restless' : ''}`;
}

/** The landless rise: put down by a hard ruler, heard where there is law or a mild one, or they walk out. */
function rising(s: Society, b: Band, day: number, fieldsL: Structure[], byUid: Map<number, number>, mem: number[]) {
  const r = s.rng;
  b.rose = day; b.unrest = 0;
  const L = b.leader ?? -1;
  const ruler = L >= 0 && s.alive[L] ? s.name[L] : 'the elders';
  const poor = mem.filter((i) => s.age[i] >= ADULT && s.estate[i] === EST.landless);
  const t = leadTemper(s, b);
  if (bt(b, 'law') || b.polity === 'republic' || t < -0.2) {
    // heard: a field from every great holding goes to a family with none
    const great = new Map<number, Structure[]>();
    for (const f of fieldsL) if (f.hold?.length === 1) { const fam = s.family[byUid.get(f.hold[0])!]; if (!great.has(fam)) great.set(fam, []); great.get(fam)!.push(f); }
    const poorFams = [...new Set(poor.map((i) => s.family[i]))];
    let moved = 0;
    for (const fs of great.values()) {
      if (fs.length < 2 || !poorFams.length) continue;
      const fam = poorFams.pop()!;
      const to = poor.find((i) => s.family[i] === fam)!;
      fs[0].hold = [s.uid[to]]; moved++;
    }
    b.inherit = 'share';
    for (const i of poor) glad(s, i, GLAD.land, 8);
    event(s, day, `The landless of ${b.name} rose against ${ruler}. ${bt(b, 'law') ? 'The law heard them' : `${ruler} heard them`}: ${moved ? `${moved} field${moved > 1 ? 's were' : ' was'} taken from the great holdings and given to families with none, and ` : ''}land is to be shared among all the children.`);
  } else if (t > 0.3 && L >= 0 && s.alive[L]) {
    // put down: the boldest are killed
    const bold = poor.filter((i) => s.sex[i] === 1).sort((x, y) => s.temper[y] - s.temper[x]).slice(0, 1 + Math.floor(r() * 3));
    for (const i of bold) { s.health[i] = 0; s.wounded[i] = day; s.woundedBy[i] = b.id; }
    for (const i of poor) { bump(s, i, L, -0.3); feel(s, i, EMOTE.Anger); }
    event(s, day, `The landless of ${b.name} rose against ${ruler}, and ${ruler}'s men put them down.${bold.length ? ` ${bold.map((i) => s.name[i]).join(', ')} ${bold.length > 1 ? 'were' : 'was'} killed.` : ''}`);
    if (r() < 0.6) b.outlaws = 'rising'; // the rest of the bold run for the woods
  } else {
    b.exodus = true;
    event(s, day, `The landless of ${b.name} rose against ${ruler}, and would not be held: they mean to leave and clear land of their own.`);
  }
}

// ── faith (docs/SETTLEMENTS.md §8, PROGRESSION.md §7 track 6) ─────────────────
//
// A hamlet that raises a standing stone or a shrine makes sacred what its land and beasts press on it:
// the lake, the sea, the high mountain, the river that floods, the killer it fears, the big grazer it
// reveres (and will not hunt), or else its dead. Its daughters keep it; bands that come to the stone
// may take it up. In a village's worst years (plague, famine, conquest) a prophet can rise with a
// teaching shaped by that crisis; missionaries and traders carry it to neighbours, most easily to
// those with no faith or in trouble of their own. Where a temple already keeps a revealed faith, a
// prophet's followers are heretics and go. Faiths bind and divide: a shared faith warms two bands,
// rival revealed faiths cool them, and deliverance makes war on unbelievers and masters of another faith.

export const TENET_WORDS = { purity: 'purity', sharing: 'sharing', deliverance: 'deliverance' } as const;
const TEACH = {
  purity: 'that the sickness is the anger of the gods at unclean hands, and must be washed away',
  sharing: 'that no one may eat while a neighbour starves',
  deliverance: 'that the gods will raise up the beaten against their masters',
} as const;
const faithOf = (s: Society, b: Band | undefined): Faith | undefined => (b?.faith !== undefined ? s.faiths[b.faith] : undefined);
/** how faith bears on two bands' feeling for each other (added to what their affinity settles toward) */
function faithBond(s: Society, a: Band, b: Band): number {
  const fa = faithOf(s, a), fb = faithOf(s, b);
  if (!fa || !fb) return 0;
  if (fa.id === fb.id) return 0.15;
  if (fa.kind === 'revealed' && fb.kind === 'revealed') return fa.tenet === 'deliverance' || fb.tenet === 'deliverance' ? -0.18 : -0.1;
  return 0;
}
/** a war of faith: a people of deliverance against those of another revealed faith (or any faith, if they are its masters) */
function holyWar(s: Society, a: Band, b: Band): boolean {
  const fa = faithOf(s, a), fb = faithOf(s, b);
  return !!fa && fa.kind === 'revealed' && fa.tenet === 'deliverance' && fa.id !== fb?.id && (fb?.kind === 'revealed' || a.overlord === b.id);
}
function newFaith(s: Society, f: Omit<Faith, 'id'>): Faith {
  const g: Faith = { ...f, id: s.faiths.length };
  s.faiths.push(g);
  return g;
}

/** What a hamlet's land makes sacred. */
function spiritsOf(s: Society, w: WorldData, fauna: Fauna, b: Band, c: Camp): { name: string; taboo?: number } {
  const r = s.rng;
  const cand: { name: string; taboo?: number }[] = [];
  let lake = 0, flood = 0, peak = 0;
  for (let dy = -12; dy <= 12; dy += 2) for (let dx = -12; dx <= 12; dx += 2) {
    const t = tileOf(w, c.x + dx, c.y + dy);
    if (t < 0) continue;
    if (w.biome[t] === Biome.Lake) lake++;
    if (w.floodplain[t] > 60) flood++;
    peak = Math.max(peak, w.elevation[t]);
  }
  if (lake >= 6) cand.push({ name: 'the spirit of the lake' });
  if ((b.culture?.ways[WAY.sea] ?? 0) >= 0.3) cand.push({ name: 'the sea' });
  if (peak > 0.8) cand.push({ name: 'the mountain' });
  if (flood >= 10) cand.push({ name: 'the river that floods' });
  // the beasts round home: a common killer is feared and appeased; the biggest common grazer is revered, and not hunted
  const n = new Map<number, number>();
  near(fauna, c.x, c.y, 25, (j) => { n.set(fauna.species[j], (n.get(fauna.species[j]) ?? 0) + 1); });
  let graze = -1, kill = -1;
  for (const [k, m] of n) {
    const sp = SPECIES[k];
    if (m < 3 || sp.mass < 25) continue;
    if (sp.prey.length) { if (kill < 0 || m > n.get(kill)!) kill = k; } else if (graze < 0 || sp.mass > SPECIES[graze].mass) graze = k;
  }
  if (kill >= 0) cand.push({ name: `the ${SPECIES[kill].name.toLowerCase()}` });
  if (graze >= 0) cand.push({ name: `the ${SPECIES[graze].name.toLowerCase()}`, taboo: graze });
  return cand.length && r() < 0.85 ? cand[Math.floor(r() * cand.length)] : { name: 'the ancestors' };
}

/** Once a season per band: spirits at the stone, a prophet in a famine; once a year, missionaries. */
function faithDaily(s: Society, w: WorldData, fauna: Fauna, day: number) {
  const r = s.rng;
  for (const b of s.bands) {
    if (day % DAYS_PER_SEASON !== (b.id * 7 + 3) % DAYS_PER_SEASON) continue;
    const size = bandSize(s, b.id), c = campOf(s, b);
    if (!size || !c) continue;
    const say = (t: string) => { const prev = s.cur; s.cur = b.id; event(s, day, t); s.cur = prev; };
    if (b.faith === undefined && c.base) {
      const st = stoneNear(s, c.x, c.y, 20);
      let m2 = 0;
      for (const i of members(s, b.id)) if (s.alive[i]) m2 |= s.knows2[i];
      // a stone that already has its spirits teaches them to those who come to live by it
      const old = st ? s.faiths.find((f) => f.kind === 'spirits' && Math.hypot(f.x - st.x, f.y - st.y) < 3) : undefined;
      if (old && r() < 0.3) { b.faith = old.id; say(`${b.name} took up the offerings to ${old.name} at the old stone.`); }
      else if (!old && (st || m2 & K2.shrine)) {
        const sp = spiritsOf(s, w, fauna, b, c);
        const f = newFaith(s, { name: sp.name, kind: 'spirits', taboo: sp.taboo, x: st?.x ?? c.x, y: st?.y ?? c.y, founded: day, band: b.id });
        b.faith = f.id;
        say(`${b.name} began to leave offerings to ${sp.name} at ${st ? 'their standing stone' : 'their shrine'}${sp.taboo !== undefined ? ', and will not hunt it' : ''}.`);
      }
    }
    if (hunger(s, b) > 0.45) crisis(s, b, 'famine', day);
    if (Math.floor(day / DAYS_PER_SEASON) % 4 === b.id % 4) mission(s, b, c, day);
  }
}

/** A band in its worst years: a prophet may rise with a teaching shaped by what befell them. */
function crisis(s: Society, b: Band, kind: 'plague' | 'famine' | 'conquest', day: number) {
  const c = campOf(s, b);
  if (!c || bandSize(s, b.id) < 20 || bandEra(s, b) < 3 || day - (b.prophet ?? -1e9) < 25 * DAYS_PER_YEAR) return;
  const r = s.rng;
  if (r() > 0.2 * (0.6 + (b.culture?.ways[WAY.faith] ?? 0))) return;
  let p = -1, pv = -Infinity;
  for (const i of members(s, b.id)) if (s.alive[i] && s.age[i] >= 22 * YEAR && s.age[i] < 60 * YEAR && s.captive[i] < 0 && s.health[i] > 0.4) {
    const v = s.standing[i] + (s.craft[i] === CRAFT.priest ? 0.3 : 0) + Math.abs(s.temper[i]) * 0.2 + r() * 0.3;
    if (v > pv) { pv = v; p = i; }
  }
  if (p < 0) return;
  b.prophet = day;
  const tenet = kind === 'plague' ? 'purity' : kind === 'famine' ? 'sharing' : 'deliverance';
  const old = faithOf(s, b);
  const f = newFaith(s, { name: `the way of ${s.name[p]}`, kind: 'revealed', tenet, x: c.x, y: c.y, founded: day, band: b.id, founder: s.name[p], crisis: kind, parent: old?.id });
  s.standing[p] = Math.min(1, s.standing[p] + 0.3);
  log(s, p, day, `Began to preach ${TEACH[tenet]}.`);
  const what = kind === 'plague' ? 'the sickness' : kind === 'famine' ? 'the hunger' : 'their defeat';
  const prev = s.cur; s.cur = b.id;
  // where a temple keeps a revealed faith, the new teaching is a heresy, and its followers go
  if (old?.kind === 'revealed' && b.leader !== p && c.structures.some((t) => t.kind === 'temple' && t.progress >= 1)) {
    b.heresy = { prophet: p, faith: f.id };
    event(s, day, `In the time of ${what}, ${s.name[p]} began to preach ${TEACH[tenet]}. The keepers of ${old.name} called it a lie.`);
  } else {
    b.faith = f.id;
    event(s, day, `In the time of ${what}, ${s.name[p]} began to preach ${TEACH[tenet]}. ${b.name} turned to ${f.name}${old ? `, leaving ${old.name}` : ''}.`);
  }
  s.cur = prev;
}

/** The Bands view's line on faith ('' for none). */
export function faithLine(s: Society, b: Band): string {
  const f = faithOf(s, b), c = campOf(s, b);
  if (!f) return '';
  const holy = !!c && Math.hypot(f.x - c.x, f.y - c.y) < 15;
  if (f.kind === 'spirits') return `Offerings to ${f.name}${f.taboo !== undefined ? ', never hunted' : ''}${holy ? ', at their own stone' : ''}`;
  const why = f.crisis === 'reformation' ? ', reformed by the readers' : f.crisis ? ` in a time of ${f.crisis}` : '';
  return `Keep ${f.name} (${f.tenet}), taught by ${f.founder} in year ${Math.floor(f.founded / DAYS_PER_YEAR) + 1}${why}${holy ? '; the holy place is theirs' : ''}`;
}

/** Missionaries (and traders who talk of their gods): a revealed faith reaches a neighbour. */
function mission(s: Society, a: Band, ca: Camp, day: number) {
  const f = faithOf(s, a);
  if (!f || f.kind !== 'revealed' || inSiege(s, a)) return;
  const r = s.rng;
  const priests = a.crafts?.[CRAFT.priest] ?? 0;
  if (!priests && r() > 0.4) return; // without priests only now and then a believer goes out
  const reach = 80 * (bt(a, 'sail') ? 1.4 : 1) * (bt(a, 'riding') ? 1.2 : 1);
  const cands = s.bands.filter((b) => {
    if (b.id === a.id || b.faith === f.id || bandSize(s, b.id) < 6 || (b.affinity[a.id] ?? 0) < -0.3 || inSiege(s, b)) return false;
    const cb = campOf(s, b);
    return !!cb && Math.hypot(cb.x - ca.x, cb.y - ca.y) < reach;
  });
  if (!cands.length) return;
  const b = cands[Math.floor(r() * cands.length)], cb = campOf(s, b)!;
  const g = faithOf(s, b);
  const route = s.routes.get(a.id < b.id ? `${a.id}-${b.id}` : `${b.id}-${a.id}`)?.n ?? 0;
  const temple = cb.structures.some((t) => t.kind === 'temple' && t.progress >= 1);
  const p = 0.25 * (!g ? 1.5 : g.kind === 'spirits' ? 1 : 0.3) * (b.sick || hunger(s, b) > 0.3 ? 2 : 1) * (route >= 2 ? 1.5 : 1) * (temple && g?.kind === 'revealed' ? 0.4 : 1)
    * (0.6 + (a.culture?.ways[WAY.faith] ?? 0)) * (1 + 0.3 * Math.min(3, priests)) * (a.overlord === undefined && b.overlord === a.id ? 1.5 : 1); // vassals take up their masters' gods
  const prev = s.cur; s.cur = b.id;
  if (r() < p) {
    b.faith = f.id;
    shiftAffinity(s, a.id, b.id, 0.05);
    event(s, day, `${route >= 2 ? 'Traders and missionaries' : 'Missionaries'} of ${f.name} came from ${a.name}; ${b.name} took up the faith${g ? `, leaving ${g.name}` : ''}.`);
  } else if (g?.kind === 'revealed') shiftAffinity(s, a.id, b.id, -0.03);
  s.cur = prev;
}

// ── happiness ─────────────────────────────────────────────────────────────────
// Each person's mood drifts toward what their life actually gives them: food, water, warmth,
// health, the people they love and the ones they quarrel with, respect, freedom, rest, shelter,
// and what hangs over the whole band (hunger, raids, sickness, crowding). Good days (a pairing,
// a child, a feast, coming home free) lift it for a while; grief pulls it down. It matters:
// the miserable quarrel and leave, conceive less, blame their leader; an unhappy band splits.

export const GLAD = { paired: 1, child: 2, feast: 3, free: 4, harvest: 5, land: 6 } as const;
const GLAD_WHY = ['', 'newly paired', 'a new child', 'the feast', 'free again', 'a good harvest', 'land of their own'];
export function glad(s: Society, i: number, why: number, days: number) { if (days >= s.cheer[i]) { s.cheer[i] = days; s.cheerWhy[i] = why; } }

interface BandMood { enclosed: boolean; absolute: boolean; hunger: number; fear: boolean; sick: boolean; crowd: number; shelter: boolean; house: boolean; ale: boolean; winter: boolean; rites: boolean; assembly: boolean }
function bandMoodCtx(s: Society, b: Band, day: number): BandMood {
  const c = campOf(s, b);
  const size = bandSize(s, b.id);
  const done = (k: StructureKind) => !!c && c.structures.some((t) => t.kind === k && t.progress >= 1);
  return {
    hunger: hunger(s, b),
    fear: (b.raided ?? -999) > day - DAYS_PER_YEAR || (b.grudge ?? []).some((g) => g >= 0.8),
    sick: !!b.sick,
    crowd: size / (COMFORT[Math.min(8, bandEra(s, b))] * (b.polity === 'temple' ? 1.25 : 1)),
    shelter: done('house') || done('longhouse') || done('pithouse') || done('tent'),
    house: done('house') || done('longhouse'),
    ale: bt(b, 'brewing'),
    winter: Math.floor((day % DAYS_PER_YEAR) / DAYS_PER_SEASON) === 3,
    rites: (b.crafts?.[CRAFT.priest] ?? 0) > 0,
    assembly: b.polity === 'republic',
    enclosed: bt(b, 'enclosure'),
    absolute: b.polity === 'absolute',
  };
}

/** a life with nothing much in it either way; an ordinary good life (fed, a partner, children, friends) comes to about 0.7 */
const MOOD_BASE = 0.45;
/** What makes person i happy or unhappy right now: [reason, weight] (weights add to MOOD_BASE). */
/** children per person while moodDaily runs (null elsewhere: the card counts them itself) */
let kidsNow: Int16Array | null = null;
export function moodFactors(s: Society, i: number, day: number, ctx?: BandMood): [string, number][] {
  const b = s.bands[s.band[i]];
  const x = ctx ?? (b ? bandMoodCtx(s, b, day) : null);
  const f: [string, number][] = [];
  const add = (why: string, v: number) => { if (Math.abs(v) >= 0.01) f.push([why, v]); };
  if (s.energy[i] < 0.45) add('hungry', -(0.45 - s.energy[i]) * 1.2); else if (s.energy[i] > 0.7) add('well fed', 0.05);
  if (s.thirst[i] > 0.6) add('thirsty', -0.15);
  if (s.cold[i] > 0.1) add('cold', -Math.min(0.25, s.cold[i] * 0.5));
  if (s.health[i] < 0.75) add(s.wounded[i] >= 0 && day - s.wounded[i] < 20 ? 'wounded' : 'ill', -(0.75 - s.health[i]) * 0.8);
  if (s.grief[i] > 0) add('grieving', -Math.min(0.35, 0.1 + s.grief[i] * 0.08));
  if (s.cheer[i] > 0) add(GLAD_WHY[s.cheerWhy[i]] ?? 'glad', Math.min(0.25, 0.08 + s.cheer[i] * 0.02));
  if (s.fatigue[i] > 0.75) add('worn out', -0.08);
  if (s.captive[i] >= 0) add('held captive', -0.3);
  const adult = s.age[i] >= ADULT;
  if (adult) {
    const p = s.partner[i];
    if (p >= 0 && s.alive[p]) add('a partner', 0.06); else if (s.age[i] > 25 * YEAR) add('alone', -0.06);
    let kids = 0, friends = 0, foes = 0;
    if (kidsNow) kids = kidsNow[i];
    else for (let j = 0; j < s.n; j++) if (j !== i && s.alive[j] && (s.mother[j] === i || (s.mother[j] >= 0 && s.partner[s.mother[j]] === i))) kids++;
    for (const j of members(s, s.band[i])) {
      if (j === i) continue;
      const o = op(s, i, j);
      if (o > 0.4) friends++; else if (o < -0.4) foes++;
    }
    if (kids) add('children', Math.min(0.08, 0.04 * kids));
    if (friends) add('friends', Math.min(0.08, 0.02 * friends));
    if (foes) add('quarrels', -Math.min(0.15, 0.04 * foes));
    if (s.standing[i] > 0.5) add('respected', 0.05); else if (s.age[i] > 30 * YEAR && s.standing[i] < 0.1) add('overlooked', -0.04);
    if (s.estate[i] === EST.landless) add('no land of their own', -0.07);
    else if (s.estate[i] === EST.noble) add('high born', 0.04);
  }
  if (x) {
    if (x.hunger > 0.3) add('the band goes hungry', -0.12 * x.hunger);
    if (x.fear) add('fear of raids', -0.07);
    if (x.sick) add('the sickness', -0.08);
    if (x.crowd > 1) add('crowded', -Math.min(0.12, (x.crowd - 1) * 0.15));
    if (x.winter && !x.shelter) add('no warm shelter', -0.08); else if (x.house) add('a good house', 0.04);
    if (x.ale && adult) add('ale', 0.03);
    if (x.rites) add('the rites', 0.03);
    if (x.assembly && s.age[i] >= ADULT) add('a say in the assembly', 0.03);
    if (x.enclosed && s.age[i] >= ADULT && s.craft[i] === 0) add('the commons hedged', -0.04);
    if (x.absolute && s.age[i] >= ADULT) add('no say under the crown', -0.02);
  }
  return f;
}

function moodDaily(s: Society, day: number) {
  const ctx = new Map<number, BandMood>();
  for (const b of s.bands) if (bandSize(s, b.id)) ctx.set(b.id, bandMoodCtx(s, b, day));
  const sum = new Map<number, number>(), cnt = new Map<number, number>();
  // everyone's children (theirs, or their partner's), counted once for the day
  kidsNow = new Int16Array(s.n);
  for (let j = 0; j < s.n; j++) {
    const m = s.mother[j];
    if (!s.alive[j] || m < 0) continue;
    if (m !== j) kidsNow[m]++;
    const p = s.partner[m];
    if (p >= 0 && p !== m && p !== j) kidsNow[p]++;
  }
  for (let i = 0; i < s.n; i++) {
    if (!s.alive[i]) continue;
    // in a town each person is weighed every third day (friends and quarrels are a sum over the
    // whole band), drifting as far as three days would have taken them
    const every = bandSize(s, s.band[i]) > 60 ? 3 : 1;
    if ((i + day) % every === 0) {
      let t = MOOD_BASE;
      for (const [, v] of moodFactors(s, i, day, ctx.get(s.band[i]))) t += v;
      t = Math.max(0, Math.min(1, t));
      s.mood[i] += (t - s.mood[i]) * (every === 1 ? 0.2 : 1 - 0.8 ** every); // days, not hours: a bad week shows, a bad hour does not
    }
    if (s.age[i] >= ADULT) { sum.set(s.band[i], (sum.get(s.band[i]) ?? 0) + s.mood[i]); cnt.set(s.band[i], (cnt.get(s.band[i]) ?? 0) + 1); }
  }
  for (const b of s.bands) {
    const n = cnt.get(b.id);
    if (!n) continue;
    b.mood = sum.get(b.id)! / n;
    // the people blame (or thank) the one they listen to
    const L = b.leader ?? -1;
    if (L >= 0 && s.alive[L] && s.band[L] === b.id) {
      if (b.mood < 0.35) s.standing[L] *= 0.985;
      else if (b.mood > 0.65) s.standing[L] = Math.min(1, s.standing[L] + 0.002);
    }
  }
  kidsNow = null;
}

/** A band's mood in words, with what weighs on it (or lifts it) most, for the Bands modal. */
export function bandMoodWords(s: Society, b: Band, day: number): string {
  const m = b.mood ?? 0.55;
  const word = m < 0.3 ? 'Miserable' : m < 0.42 ? 'Unhappy' : m < 0.58 ? 'Getting by' : m < 0.74 ? 'Content' : 'Happy';
  const tally = new Map<string, number>();
  const x = bandMoodCtx(s, b, day);
  for (const i of members(s, b.id)) if (s.alive[i] && s.band[i] === b.id && s.age[i] >= ADULT) for (const [why, v] of moodFactors(s, i, day, x)) tally.set(why, (tally.get(why) ?? 0) + v);
  const top = [...tally.entries()].filter(([, v]) => (m < 0.5 ? v < 0 : v > 0)).sort((a, c) => Math.abs(c[1]) - Math.abs(a[1])).slice(0, 2).map(([w]) => w);
  return top.length ? `${word} (${top.join(', ')})` : word;
}

// ── the summer gathering (docs/EARLY-LIFE.md §1, Upper Palaeolithic) ─────────────

/**
 * Gatherings happen when they can, not by the calendar. In a good season (late spring to late
 * summer) a band with food to spare may call the others to a rich place it knows; each band
 * decides for itself whether to come (how it feels about the others, how far, how its own food
 * is going, whether it is grieving). It lasts as long as the food and the peace hold.
 */
function gatherings(s: Society, w: WorldData, day: number, phase: number) {
  const g = s.gathering;
  const year = Math.floor(day / DAYS_PER_YEAR);
  const r = s.rng;
  if (g) {
    // rivals at the same fires can break it up early
    let rivalry = false;
    for (const a of g.bands) for (const b of g.bands) if (a < b && (s.bands[a]?.affinity[b] ?? 0) < -0.05) rivalry = true;
    const early = rivalry && g.feasted && r() < 0.25;
    if (day < g.until && !early) return;
    for (const id of g.bands) {
      const b = s.bands[id];
      if (!b) continue;
      useBand(s, b);
      event(s, day, early ? 'Old grudges flared at the gathering; it broke up early.' : 'The gathering broke up; the bands went their own ways.');
      // those who walked over from a home go back to it (the stay-at-homes' visitors walk back alone)
      const c = s.camps[s.camp], home = b.returnTo;
      if (home && c && !s.move && Math.hypot(c.x - home.x, c.y - home.y) > 4) {
        s.move = { x: home.x, y: home.y, shelter: 0, ember: c.fire > 0, since: day + 1, depart: tickNow + TICKS_PER_DAY, started: false, order: [] };
        event(s, day, 'They set off home tomorrow.');
      }
      b.returnTo = null;
      keepBand(s, b);
    }
    s.gathering = null;
    return;
  }
  if (phase < 0.2 || phase > 0.5 || s.lastGathering === year || r() > 0.12) return; // some days in a good season, at most once a year
  const live = s.bands.filter((b) => bandSize(s, b.id) > 0 && !b.move && campOf(s, b));
  if (live.length < 2) return;
  // the caller: a band with plenty, that the others would come to
  const plenty = (b: Band) => { const c = campOf(s, b)!; return (c.food + c.dried + c.meat) / Math.max(1, bandSize(s, b.id)); };
  const caller = live.filter((b) => plenty(b) > 0.8).sort((a, b) => plenty(b) - plenty(a))[0];
  if (!caller) {
    // a lean summer: no one has enough to share
    if (phase > 0.45 && r() < 0.5) { s.lastGathering = year; useBand(s, live[0]); event(s, day, 'Game and roots were scarce this summer; the bands did not gather.'); keepBand(s, live[0]); }
    return;
  }
  const cc = campOf(s, caller)!;
  // where: a summer place the caller remembers as rich, within reach; else its own camp
  const spot = caller.places.filter((p) => p.season === 1 && Math.hypot(p.x - cc.x, p.y - cc.y) < 40).sort((a, b) => b.yield - a.yield)[0];
  // a standing stone near the caller is where the bands meet (the ancestors' place)
  const stone = stoneNear(s, cc.x, cc.y, 40);
  const atHome = isHome(cc) && !(stone && Math.hypot(stone.x - cc.x, stone.y - cc.y) < 15);
  const gx = atHome ? cc.x : stone ? stone.x + 3 : spot ? spot.x : cc.x, gy = atHome ? cc.y : stone ? stone.y + 2 : spot ? spot.y : cc.y;
  const grieving = (b: Band) => { for (const i of members(s, b.id)) if (s.alive[i] && s.band[i] === b.id && s.grief[i] > 1) return true; return false; };
  const comers = live.filter((b) => {
    if (b.id === caller.id) return false;
    const c = campOf(s, b)!;
    const d = Math.hypot(c.x - gx, c.y - gy);
    if (d > 90) return false;
    const want = 0.25 + (stone ? 0.15 : 0) + (b.affinity[caller.id] ?? 0) * 0.6 - d / 300 + Math.min(0.2, plenty(b) * 0.1) - (grieving(b) ? 0.3 : 0);
    return r() < want;
  });
  if (!comers.length) return; // nobody came this time; maybe later in the summer
  s.lastGathering = year;
  s.gathering = { x: gx, y: gy, host: caller.id, until: day + 6 + Math.floor(r() * 7), bands: [caller.id, ...comers.map((b) => b.id)], year, feasted: false, stone: !!stone };
  const placeName = atHome ? `the houses of ${caller.name}` : stone ? `the standing stone of ${stone.name}` : spot ? 'the rich summer ground they know' : `the camp of ${caller.name}`;
  // everyone (the caller too, if the place is elsewhere) breaks camp tomorrow and camps near the spot
  [caller, ...comers].forEach((b, k) => {
    useBand(s, b);
    if (k === 0) event(s, day, `With food to spare, the band sent word for a gathering at ${placeName}. ${comers.map((x) => x.name).join(' and ')} ${comers.length > 1 ? 'are' : 'is'} coming.`);
    else event(s, day, `The band agreed to go to the gathering called by ${caller.name}.`);
    const c = campOf(s, b)!;
    if (k === 0 && Math.hypot(c.x - gx, c.y - gy) < 3) { keepBand(s, b); return; }
    // people with a home don't pack it up: a few go as their band's guests, the rest stay
    if (isHome(c) && Math.hypot(c.x - gx, c.y - gy) > 3) {
      const host = k === 0 ? null : caller;
      const go = members(s, s.cur).filter((i) => member(s, i) && s.age[i] >= ADULT && s.health[i] > 0.6 && s.visiting[i] < 0).sort(() => r() - 0.5).slice(0, 3);
      if (host) for (const i of go) { s.visiting[i] = host.id; s.visitT[i] = 0; s.visitDay[i] = day; set(s, i, Task.Visit, `At the gathering of ${host.name}`); log(s, i, day, `Went to the gathering of ${host.name} for our people.`); }
      event(s, day, host ? `${go.map((i) => s.name[i]).join(', ')} went for the band; the rest stayed with the houses.` : 'They stayed with their houses; the others come to them.');
      keepBand(s, b); return;
    }
    b.returnTo = c.base && c.structures.some((t) => lasting(t.kind)) ? { x: c.x, y: c.y } : null;
    const a = (k / (comers.length + 1)) * Math.PI * 2 + r();
    let x = gx + Math.cos(a) * (k === 0 ? 0 : 8), y = gy + Math.sin(a) * (k === 0 ? 0 : 8);
    if (!dryGround(w, x, y, 1)) { x = gx + Math.cos(a + 1.5) * 9; y = gy + Math.sin(a + 1.5) * 9; }
    s.move = { x, y, shelter: 0, ember: (s.camps[s.camp]?.fire ?? 0) > 0, since: day + 1, depart: tickNow + TICKS_PER_DAY, started: false, order: [] };
    keepBand(s, b);
  });
}

/** A real home: a base with a finished house or pit house standing. */
const isHome = (c: Camp | undefined) => !!c && !!c.base && c.structures.some((t) => (t.kind === 'house' || t.kind === 'pithouse' || t.kind === 'longhouse') && t.progress >= 1);

/** When everyone has arrived: a feast if there is food for one, and the bands warm to each other. */
function feast(s: Society, day: number) {
  const g = s.gathering;
  if (!g || g.feasted) return;
  if (!g.bands.every((id) => !s.bands[id]?.move)) return;
  g.feasted = true;
  const host = s.bands[g.host];
  const hc = campOf(s, host);
  const food = hc ? hc.food + hc.dried + hc.meat : 0;
  const people = g.bands.reduce((n, id) => n + bandSize(s, id), 0);
  const rich = food > people * 0.5;
  for (const a of g.bands) for (const b of g.bands) if (a !== b && s.bands[a] && s.bands[b]) tellLand(s.bands[a], s.bands[b]);
  // a sickness in one camp spreads through a gathering
  for (const a of g.bands) if (s.bands[a]?.sick) for (const b of g.bands) if (b !== a && s.bands[b] && s.rng() < 0.4) catchSickness(s, s.bands[b], s.bands[a], day);
  // old wrongs are talked over at the fires: feuds cool between bands that meet as guests
  for (const a of g.bands) for (const b of g.bands) if (a !== b && s.bands[a]?.grudge?.[b]) s.bands[a].grudge![b] *= 0.7;
  // a gathering is where most trading was done
  for (const a of g.bands) for (const b of g.bands) if (a < b && s.bands[a] && s.bands[b]) { const ca = campOf(s, s.bands[a]), cb = campOf(s, s.bands[b]); if (ca && cb) for (let k = 0; k < 3; k++) exchange(s, s.bands[a], s.bands[b], ca, cb, day); }
  for (const a of g.bands) for (const b of g.bands) if (a < b) shiftAffinity(s, a, b, (rich ? 0.15 : 0.06) + (g.stone ? 0.06 : 0));
  if (rich && hc) {
    const share = Math.min(food * 0.5, people * 0.2);
    hc.food = Math.max(0, hc.food - share);
    for (let i = 0; i < s.n; i++) if (s.alive[i] && g.bands.includes(s.band[i])) { s.energy[i] = Math.min(1, s.energy[i] + share / people); if (s.rng() < 0.3) feel(s, i, EMOTE.Share); }
  }
  useBand(s, host);
  if (rich) for (let i = 0; i < s.n; i++) if (s.alive[i] && g.bands.includes(s.band[i])) glad(s, i, GLAD.feast, 5);
  event(s, day, (rich ? 'The bands feasted together: meat, roots and stories late into the night.' : 'The bands met, though there was little to share; they talked late at the fires.') + (g.stone ? ' At the stone they honoured the ancestors together.' : ''));
  keepBand(s, host);
}

// ── between bands: affinity, visits, rival ground (docs/EARLY-LIFE.md §4) ──────────

/**
 * Real want (0..1): pressure on the land counts only while the store is low. A village living off a
 * full granary is not hungry, even if the wild food round it is long gone.
 */
function hunger(s: Society, b: Band): number {
  const c = campOf(s, b);
  const n = Math.max(1, bandSize(s, b.id));
  const store = c ? (c.food + c.dried + c.meat) / n : 0;
  return (b.stress ?? 0) * Math.max(0, 1 - store / 3);
}
const hungerOf = hunger;

function shiftAffinity(s: Society, a: number, b: number, d: number) {
  const A = s.bands[a], B = s.bands[b];
  if (!A || !B || a === b) return;
  // goodwill has diminishing returns: one more visit means little between bands already close;
  // a killing or a raid hurts whatever came before
  const up = (x: number) => (d > 0 ? d * Math.min(1, 1.2 * (1 - x)) : d);
  A.affinity[b] = Math.max(-1, Math.min(1, (A.affinity[b] ?? 0) + up(A.affinity[b] ?? 0)));
  B.affinity[a] = Math.max(-1, Math.min(1, (B.affinity[a] ?? 0) + up(B.affinity[a] ?? 0)));
}

/** How the land near (x, y) feels given who camps there: near friends is good, near rivals is not. */
function neighbours(s: Society, x: number, y: number): number {
  let v = 0;
  const me = s.bands[s.cur];
  if (!me) return 0;
  for (const o of s.bands) {
    if (o.id === s.cur || bandSize(s, o.id) === 0) continue;
    const oc = s.camps[o.camp];
    if (!oc || oc.left >= 0) continue;
    const d = Math.hypot(oc.x - x, oc.y - y);
    if (d > 40) continue;
    const aff = me.affinity[o.id] ?? 0;
    // too close crowds the hunting; rivals are kept well away, kin a day or two off is welcome
    v += d < 15 ? -0.5 : aff < 0 ? aff * 0.6 : aff * 0.08;
  }
  return v;
}

const campOf = (s: Society, b: Band) => { const c = s.camps[b.camp]; return c && c.left < 0 ? c : undefined; };

/**
 * Once a day, between every pair of bands: feeling drifts apart without contact and is held up by
 * shared kin; bands on top of each other compete for game (and can come to words); and a band may
 * send a few people to visit kin in another.
 */
function bandRelations(s: Society, day: number) {
  const r = s.rng;
  const live = s.bands.filter((b) => bandSize(s, b.id) > 0);
  // kin across two bands keep the feeling alive: counted once for all pairs, from a's side of the pair
  // (someone in a with their mother or partner in b, and someone in b whose mother is in a)
  const NB = s.bands.length, kinAB = new Int32Array(NB * NB);
  for (let i = 0; i < s.n; i++) {
    if (!s.alive[i]) continue;
    const A = s.band[i], m = s.mother[i], p = s.partner[i];
    const bm = m >= 0 && s.alive[m] ? s.band[m] : -1, bp = p >= 0 && s.alive[p] ? s.band[p] : -1;
    if (bm >= 0 && bm !== A) kinAB[A * NB + bm]++;
    if (bp >= 0 && bp !== A && bp !== bm) kinAB[A * NB + bp]++;
    if (bm >= 0 && bm !== A) kinAB[bm * NB + A]++; // the mother's side: her child in another band
  }
  for (const a of live) for (const b of live) {
    if (a.id >= b.id) continue;
    const ca = campOf(s, a), cb = campOf(s, b);
    const kin = kinAB[a.id * NB + b.id];
    // How two bands feel settles, over a couple of years, toward what really ties or divides them;
    // feasts, gifts, quarrels and raids move it for a while on top of that:
    // - close kin living in both bands (a mother and her grown children, a married couple's families)
    //   keep them friendly; once those are dead, a daughter band is just a neighbour;
    // - pressure on the same land (the wild food round both homes stripped, hunger) sours them;
    // - one going hungry next to one with full stores breeds envy;
    // - the leaders' tempers: fierce ones make enemies, peaceable ones friends; a league or an alliance binds them.
    const ta = leadTemper(s, a) + leadTemper(s, b);
    const dd = ca && cb ? Math.hypot(ca.x - cb.x, ca.y - cb.y) : 999;
    const close = dd < 50;
    const pressure = close ? Math.min(1, Math.max(0, ((a.stress ?? 0) + (b.stress ?? 0) - 0.3) / 0.9)) : 0;
    const envy = close && (hunger(s, a) > 0.3) !== (hunger(s, b) > 0.3) ? 0.15 : 0;
    const target = Math.min(0.7, 0.12 * kin) - 0.45 * pressure - envy - 0.12 * Math.max(0, ta) + (ta < -0.6 ? 0.1 : 0) + (a.league !== undefined && a.league === b.league ? 0.3 : 0) + (a.allies?.includes(b.id) ? 0.3 : 0) + faithBond(s, a, b);
    shiftAffinity(s, a.id, b.id, (target - ((a.affinity[b.id] ?? 0) + (b.affinity[a.id] ?? 0)) / 2) * 0.025);
    if (!ca || !cb) continue;
    const d = dd;
    // crowding the same ground: the game thins and tempers fray
    const together = !!s.gathering && s.gathering.bands.includes(a.id) && s.gathering.bands.includes(b.id);
    const tempers = ta;
    // hungry bands on the same ground blame each other for the empty country
    if (d < 40 && hunger(s, a) + hunger(s, b) > 0.5) shiftAffinity(s, a.id, b.id, -0.006 * Math.max(0.3, 1 + 0.5 * tempers));
    if (d < 20 && !together) {
      shiftAffinity(s, a.id, b.id, -0.01 * Math.max(0.3, 1 + 0.4 * tempers));
      if ((a.affinity[b.id] ?? 0) < -0.1 && r() < 0.15) {
        const x = pick(s, a.id, r), y = pick(s, b.id, r);
        if (x >= 0 && y >= 0) {
          event(s, day, `Hunters of ${a.name} and ${b.name} met on the same ground.`);
          quarrel(s, x, y, day, 'hunting grounds');
          shiftAffinity(s, a.id, b.id, -0.08);
        }
      }
    }
  }
  // visits: a band sends one or two people to see kin in a band camped within a few days' walk
  // (no one comes or goes at a town under siege, nor at the camp of the army round it)
  const besieged = new Set<number>();
  for (const b of live) if (b.war && b.war.siege !== undefined && !b.war.struck) { besieged.add(b.war.target); besieged.add(b.id); }
  for (const a of live) {
    if (a.move || r() > (s.gathering?.bands.includes(a.id) ? 0.6 : 0.08)) continue;
    const ca = campOf(s, a);
    if (!ca || besieged.has(a.id)) continue;
    const near = live.filter((b) => b.id !== a.id && !b.move && !besieged.has(b.id) && campOf(s, b) && Math.hypot(campOf(s, b)!.x - ca.x, campOf(s, b)!.y - ca.y) < 60);
    if (!near.length) continue;
    const b = near[Math.floor(r() * near.length)];
    const who: number[] = [];
    for (let i = 0; i < s.n && who.length < 2; i++) {
      if (!s.alive[i] || s.band[i] !== a.id || s.age[i] < ADULT || s.pregnant[i] > 0 || s.visiting[i] >= 0) continue;
      const t = s.task[i];
      if (t === Task.Hunt || t === Task.Travel || t === Task.Flee || t === Task.Build || t === Task.Visit || t === Task.Raid || s.energy[i] < 0.45) continue;
      if (r() < 0.35) who.push(i);
    }
    if (!who.length) continue;
    for (const i of who) { s.visiting[i] = b.id; s.visitT[i] = 0; s.visitDay[i] = day; set(s, i, Task.Visit, `Visiting ${b.name}`); log(s, i, day, `Set off to visit ${b.name}.`); }
  }
}

function pick(s: Society, band: number, r: () => number): number {
  const xs: number[] = [];
  for (const i of members(s, band)) if (s.alive[i] && s.band[i] === band && s.age[i] >= ADULT) xs.push(i);
  return xs.length ? xs[Math.floor(r() * xs.length)] : -1;
}

function arriveVisit(s: Society, i: number, host: number, day: number) {
  const mine = s.band[i];
  const aff = s.bands[host].affinity[mine] ?? 0;
  if (s.pack[i] >= 0 && aff > -0.3) tradeArrive(s, i, s.bands[host], day);
  // sickness travels with visitors, both ways
  const vb = s.bands[mine], hb = s.bands[host];
  if (vb.sick && s.rng() < 0.3) catchSickness(s, hb, vb, day);
  else if (hb.sick && s.rng() < 0.3) catchSickness(s, vb, hb, day);
  // now and then a visit goes wrong: an insult, a theft, a rivalry over a woman, and it comes to blows
  if (s.rng() < (aff < 0 ? 0.05 : 0.012) * Math.max(0.3, 1 + s.temper[i])) brawl(s, i, host, day);
  // the chronicle tells of one visit between two bands a season (a party arrives one by one, and
  // neighbours on good terms come and go all the time); the visitor's diary keeps every one
  const told = recentEvent(s, host, day, 20, ` of ${s.bands[mine].name} `, s.bands[host].name);
  if (aff > -0.1) {
    shiftAffinity(s, mine, host, s.knows[i] & K.ochre ? 0.08 : 0.05); // gifts of ochre
    feel(s, i, EMOTE.Talk);
    if (!told) event(s, day, `${s.name[i]} of ${s.bands[mine].name} came to visit ${s.bands[host].name} and was made welcome.`);
    log(s, i, day, `Visited ${s.bands[host].name} and was made welcome.`);
  } else {
    shiftAffinity(s, mine, host, -0.03);
    feel(s, i, EMOTE.Hurt);
    if (!told) event(s, day, `${s.name[i]} of ${s.bands[mine].name} visited ${s.bands[host].name} and was coldly received.`);
    log(s, i, day, `Visited ${s.bands[host].name} and was coldly received.`);
    s.visitT[i] = 0.9; // a short stay
  }
  s.visitT[i] += 0.01;
}

/** A fight at another band's fire: someone is hurt, now and then killed (a blood debt). */
function brawl(s: Society, i: number, host: number, day: number) {
  const r = s.rng;
  const j = fighter(s, host, r);
  if (j < 0 || j === i) return;
  const mine = s.band[i];
  const [loser, winner] = r() < 0.5 + 0.2 * (s.temper[j] - s.temper[i]) ? [i, j] : [j, i];
  const hard = r() < 0.12 ? 0.9 + r() * 0.4 : 0.15 + r() * 0.35; // seldom a killing blow
  s.health[loser] -= hard; s.wounded[loser] = day; s.woundedBy[loser] = s.band[winner];
  feel(s, loser, EMOTE.Hurt, 1); feel(s, winner, EMOTE.Anger, 0.8);
  bump(s, loser, winner, -0.6); bump(s, winner, loser, -0.3);
  addGrudge(s, s.bands[s.band[loser]], s.band[winner], 0.2);
  markWay(s.bands[s.band[winner]].culture, 'war', 0.02);
  shiftAffinity(s, mine, host, -0.12);
  const why = ['an insult', 'a stolen spear', 'a woman', 'an old grudge', 'meat not shared'][Math.floor(r() * 5)];
  event(s, day, `At the fire of ${s.bands[host].name}, ${s.name[i]} of ${s.bands[mine].name} and ${s.name[j]} came to blows over ${why}; ${s.name[loser]} was ${hard > 0.8 ? 'badly hurt' : 'hurt'}.`);
  log(s, i, day, `Fought ${s.name[j]} of ${s.bands[host].name} over ${why}.`);
  if (loser === i) s.visitT[i] = 1.2; // sent home
}

function endVisit(s: Society, i: number, day: number) {
  const host = s.bands[s.visiting[i]], mine = s.bands[s.band[i]];
  if (host && mine && host !== mine) tellLand(host, mine);
  if (s.visiting[i] >= 0) log(s, i, day, `Came home from visiting ${s.bands[s.visiting[i]]?.name ?? 'another band'}.`);
  s.visiting[i] = -1; s.visitT[i] = 0;
  set(s, i, Task.Return, 'Home from a visit');
}

/** Record the first day each band had each piece of knowledge (bookkeeping for the UI). */
function noteKnowledge(s: Society, day: number) {
  for (const b of s.bands) {
    let m1 = 0, m2 = 0;
    const mx = new Uint32Array(KX);
    for (const i of members(s, b.id)) if (s.alive[i] && s.band[i] === b.id) { m1 |= s.knows[i]; m2 |= s.knows2[i]; for (let w = 0; w < KX; w++) mx[w] |= s.kx[i * KX + w]; }
    b.tech = mx;
    for (let k = 0; k < ALL_KNOWLEDGE.length; k++) { const w = kWord(k); if ((w === 0 ? m1 : w === 1 ? m2 : mx[w - 2]) & kBit(k) && (b.known[k] ?? -1) < 0) b.known[k] = day; }
  }
}

/**
 * Breaking camp: everyone falls in behind the most respected adult, the rest by standing, small
 * children beside their mothers; the embers go in a horn. The file walks at a steady pace.
 */
function startMove(s: Society, w: WorldData, day: number) {
  const m = s.move!;
  m.started = true; m.since = day;
  const old = s.camps[s.camp];
  if (old && !m.from) m.from = { x: old.x, y: old.y };
  const adults = members(s, s.cur).filter((i) => member(s, i) && s.age[i] >= ADULT).sort((a, b) => s.standing[b] - s.standing[a]);
  const order: number[] = [];
  // each adult, then her children (gathered once: a town on the move is a thousand people)
  const kids = new Map<number, number[]>();
  for (const k of members(s, s.cur)) if (member(s, k) && s.age[k] < ADULT && s.mother[k] >= 0) { const l = kids.get(s.mother[k]); if (l) l.push(k); else kids.set(s.mother[k], [k]); }
  for (const a of adults) { order.push(a); for (const k of kids.get(a) ?? []) order.push(k); }
  const placed = new Set(order);
  for (const k of members(s, s.cur)) if (member(s, k) && !placed.has(k)) order.push(k);
  m.order = order; m.at = undefined;
  buildHomeField(s, w);
  const lead = order[0];
  // the council already said they would go: the setting off is news only for a long trek (or the first time)
  if (m.long || first(s, 'setOff')) event(s, day, `At first light they broke camp and set off, ${lead !== undefined ? `${s.name[lead]} leading` : 'together'}.${m.ember ? ' They carry embers.' : ''}`);
  for (const i of order) { s.visiting[i] = -1; s.visitT[i] = 0; set(s, i, Task.Travel, 'The band is moving camp'); log(s, i, day, 'Broke camp and set off with the band.'); }
}

/**
 * No one free at home: look to a neighbouring band (camped within ~60 tiles). The couple lives
 * with the husband's band, the wife's, or the smaller one's partner moves, as custom says; young
 * children go with their mother. Returns the partner, already moved, or -1.
 */
function marryOut(s: Society, i: number, day: number): number {
  if (s.bands.length < 2 || s.rng() > (s.gathering?.bands.includes(s.cur) ? 0.9 : 0.3)) return -1;
  const here = s.camps[s.camp];
  if (!here) return -1;
  const kin = (a: number, b: number) => s.mother[a] === b || s.mother[b] === a || (s.mother[a] >= 0 && s.mother[a] === s.mother[b]);
  let best = -1, bd = Infinity;
  for (let j = 0; j < s.n; j++) {
    if (!s.alive[j] || s.band[j] === s.cur || s.partner[j] >= 0 || s.sex[j] === s.sex[i] || s.age[j] < ADULT || kin(i, j)) continue;
    const other = s.camps[s.bands[s.band[j]].camp];
    if (!other || other.left >= 0 || Math.hypot(other.x - here.x, other.y - here.y) > 60) continue;
    if ((s.bands[s.cur].affinity[s.band[j]] ?? 0) < 0.25) continue; // no marrying into a band you don't trust
    const gap = Math.abs(s.age[i] - s.age[j]);
    if (gap > 15 * YEAR) continue;
    const d = gap + s.rng() * 4 * YEAR;
    if (d < bd) { bd = d; best = j; }
  }
  if (best < 0) return -1;
  shiftAffinity(s, s.cur, s.band[best], 0.12); // a marriage binds the two bands
  const res = s.tradition.residence;
  const wife = s.sex[i] === 0 ? i : best, husband = wife === i ? best : i;
  const mover = res === 0 ? wife : res === 1 ? husband : (bandSize(s, s.band[i]) > bandSize(s, s.band[best]) ? best : i);
  const to = s.band[mover === i ? best : i], from = s.band[mover];
  for (let k = 0; k < s.n; k++) if (k === mover || (s.alive[k] && s.mother[k] === mover && s.age[k] < ADULT && s.band[k] === from)) {
    s.band[k] = to; rosterChanged(s);
    set(s, k, Task.Return, `Going to live with ${s.bands[to].name}`);
  }
  const fromName = s.bands[from].name, toName = s.bands[to].name;
  s.eventsTotal++;
  const text = `${s.name[i]} and ${s.name[best]} married across bands; ${s.name[mover]} left ${fromName} to live with ${toName}.`;
  s.events.push({ day, text });
  if (s.events.length > 60) s.events.shift();
  bandEvent(s, from, day, `${fromName}: ${text}`); bandEvent(s, to, day, `${toName}: ${text}`);
  return best;
}

/**
 * Fission: a band grown past what its land and its relationships can carry splits. A cluster
 * of families — the least content first, kin going together — walks off to make camp a few
 * days' walk away. The new band carries embers, a share of the stores, the old band's memory
 * of places, and its customs (which will drift). Named for the most respected among them.
 */
/**
 * Bands part when living together stops working, not at a set size (docs/EARLY-LIFE.md §4). Four
 * things press on them: (1) scale: past a few dozen people quarrels multiply and no one can settle
 * them all (more hold together with houses, stores and fields to share, or a strong leader to listen
 * to); (2) hunger: a stripped range cannot feed them all in one place; (3) discord: a family at odds
 * with the rest wants to go; (4) the season: no one sets off in the snow. Each day these add to a
 * small chance, so one band parts at 24 and the next holds on to 35. Who goes is a cluster: the
 * most discontented family and the families closest to it, not a fixed share.
 */
const COMFORT = [22, 28, 42, 65, 100, 150, 200, 260, 330]; // the size each era holds together without strain
function maybeSplit(s: Society, w: WorldData, eco: Ecology, fauna: Fauna, b: Band, day: number, force = false, faith = false) {
  const size = bandSize(s, b.id);
  if (s.move || !s.camps[s.camp] || day - b.founded < 20) return;
  if (faith) force = true;
  const preset = faith ? null : presetLeaving(s, b, size);
  const faction = faith ? [] : preset ? preset.leaving : factionLeaving(s, b, size);
  const era = bandEra(s, b);
  const r = s.rng;
  let comfort = COMFORT[Math.min(8, era)];
  if (b.polity === 'temple') comfort *= 1.25; // the gods' house holds them together
  if (b.polity === 'republic' || bt(b, 'law')) comfort *= 1.15;
  if (bt(b, 'guild') || b.polity === 'crown' || bt(b, 'manufactory')) comfort *= 1.1; // guilds and officials give a big town its order // disputes go to the judges and the assembly, not out of the gate
  const L = b.leader ?? -1;
  if (L >= 0 && s.alive[L] && s.band[L] === b.id && s.standing[L] > 0.5) comfort *= 1.15; // a leader they all listen to
  if (s.tradition.talkItOut) comfort *= 1.1; // quarrels talked out at the fire
  const crowd = size / comfort;
  if (!faction.length && !force && (size < 16 || crowd < 0.7)) return;
  if (!faction.length && !force && day % 3 !== b.id % 3) return; // weighed every few days
  // the roll for going is drawn before the (costly, in a town) weighing of families: with the most
  // discord there could be, would they go? if not, nothing below would change that
  let roll = -1, hunger = 0, seasonF = 1;
  if (!faction.length && !force) {
    hunger = hungerOf(s, b);
    const sd = Math.floor((day % DAYS_PER_YEAR) / DAYS_PER_SEASON);
    seasonF = sd === 3 ? 0.15 : sd === 2 ? 0.7 : 1.2; // spring and summer are the time to go
    const xMax = Math.max(0, crowd - 0.75 + 0.8 * hunger + 0.8);
    roll = r();
    if (roll > 0.09 * xMax * xMax * seasonF) return;
  }
  // families of this band, and how content each is with the rest
  const fams = new Map<number, number[]>(), mem: number[] = [];
  for (const i of members(s, s.cur)) if (member(s, i)) { mem.push(i); const f = s.family[i]; if (!fams.has(f)) fams.set(f, []); fams.get(f)!.push(i); }
  // what each family's adults think of each other family, summed once (pairs of families, not of people)
  const fk = [...fams.keys()], fIx = new Map(fk.map((f, k) => [f, k]));
  const F = fk.length, pairSum = new Float64Array(F * F), pairN = new Int32Array(F * F);
  const famOf = new Int32Array(mem.length);
  for (let k = 0; k < mem.length; k++) famOf[k] = fIx.get(s.family[mem[k]])!;
  for (let ka = 0; ka < mem.length; ka++) {
    const a = mem[ka];
    if (s.age[a] < ADULT) continue;
    const fa = famOf[ka], row = fa * F;
    for (let kj = 0; kj < mem.length; kj++) { const fj = famOf[kj]; if (fj === fa) continue; pairSum[row + fj] += op(s, a, mem[kj]); pairN[row + fj]++; }
  }
  /** how family `ms` feels about the families picked by `others` (mean opinion, adults' view) */
  const warmth = (ms: number[], others: (j: number) => boolean) => {
    const fa = fIx.get(s.family[ms[0]])!;
    let sum = 0, n = 0;
    for (let fj = 0; fj < F; fj++) if (fj !== fa && pairN[fa * F + fj] && others(fams.get(fk[fj])![0])) { sum += pairSum[fa * F + fj]; n += pairN[fa * F + fj]; }
    return n ? sum / n : 0;
  };
  const order = [...fams.entries()].map(([f, ms]) => ({ f, ms, k: warmth(ms, () => true) })).sort((a, b2) => a.k - b2.k);
  let why: 'crowd' | 'hunger' | 'discord' = 'crowd';
  if (!faction.length && !force) {
    const discord = Math.min(1, Math.max(0, -order[0].k * 3, ((b.mood ?? 0.55) < 0.42 ? (0.42 - (b.mood ?? 0.55)) * 3 : 0))); // a family at odds, or a whole band unhappy
    const x = Math.max(0, crowd - 0.75 + 0.8 * hunger + 0.8 * discord);
    if (roll > 0.09 * x * x * seasonF) return;
    why = discord * 0.8 > crowd - 0.75 && discord * 0.8 > 0.8 * hunger ? 'discord' : hunger * 0.8 > crowd - 0.75 ? 'hunger' : 'crowd';
  }
  const c = s.camps[s.camp];
  const leaving: number[] = [...faction];
  if (!faction.length) {
    // the most discontented family goes first, and the families that feel closest to those going follow
    const target = size * (0.3 + r() * 0.2);
    const going = new Set<number>();
    // each family's summed feeling toward all others, and toward those going (kept as families join)
    const sAll = new Float64Array(F), nAll = new Float64Array(F), sGo = new Float64Array(F), nGo = new Float64Array(F);
    for (let fa = 0; fa < F; fa++) for (let fj = 0; fj < F; fj++) { sAll[fa] += pairSum[fa * F + fj]; nAll[fa] += pairN[fa * F + fj]; }
    const take = (f: { f: number; ms: number[] }) => {
      going.add(f.f); leaving.push(...f.ms);
      const g = fIx.get(f.f)!;
      for (let fa = 0; fa < F; fa++) { sGo[fa] += pairSum[fa * F + g]; nGo[fa] += pairN[fa * F + g]; }
    };
    take(order[0]);
    while (leaving.length < target) {
      let best: (typeof order)[number] | null = null, bk = -Infinity;
      for (const o of order) {
        if (going.has(o.f)) continue;
        const fa = fIx.get(o.f)!, nStay = nAll[fa] - nGo[fa];
        const k = (nGo[fa] ? sGo[fa] / nGo[fa] : 0) - (nStay ? (sAll[fa] - sGo[fa]) / nStay : 0) + r() * 0.05;
        if (k > bk) { bk = k; best = o; }
      }
      if (!best || leaving.length + best.ms.length > size * 0.6) break;
      take(best);
    }
    if (size - leaving.length < 8) return; // the ones who stay must still be a band
  }
  const adults = leaving.filter((i) => s.age[i] >= ADULT);
  if (preset?.kind === 'outlaws' ? adults.length < 3 : adults.length < 4 || !adults.some((i) => s.sex[i] === 0) || !adults.some((i) => s.sex[i] === 1)) return; // outlaws: a few men
  // somewhere to go: good land a few days off
  let best = -Infinity, bx = 0, by = 0, bsh = 0;
  for (let k = 0; k < 120; k++) {
    const a = r() * Math.PI * 2, d = 25 + r() * 25;
    const x = c.x + Math.cos(a) * d, y = c.y + Math.sin(a) * d;
    if (landAt(b, x, y) < 2 || !reachable(w, c.x, c.y, x, y, START_KNOWLEDGE)) continue;
    const ti = tileOf(w, x, y);
    // free land they know: the daughter band settles clear of the other bands' ground
    const sc = siteScore(s, w, eco, fauna, x, y, ti >= 0 ? w.shelter[ti] : 0, 0.2) + neighbours(s, x, y) * 0.5;
    if (sc > best) { best = sc; bx = x; by = y; bsh = ti >= 0 ? w.shelter[ti] : 0; }
  }
  if (best <= 0) return;
  // named for the most respected among those leaving
  let lead = adults[0];
  for (const i of adults) if (s.standing[i] > s.standing[lead]) lead = i;
  if (preset?.lead !== undefined && adults.includes(preset.lead)) lead = preset.lead;
  const id = s.bands.length;
  const nb: Band = {
    id, name: uniqueName(s, s.name[lead], 'people'), parent: b.id, founded: day, camp: s.camp, faith: b.faith, // daughters keep their mother band's faith
    affinity: s.bands.map((o) => (o.id === b.id ? 0.7 : o.affinity[b.id] ?? 0.3)).concat([1]), color: (b.color + 1 + Math.floor(r() * 7)) % 8, known: [...b.known], eraSeen: b.eraSeen,
    move: { x: bx, y: by, shelter: bsh, ember: c.fire > 0, since: day, depart: tickNow, started: true, order: [] },
    home: { field: new Int16Array(HOME_W * HOME_W).fill(-1), x0: 0, y0: 0 }, forage: b.forage, embers: 0,
    // customs carry over, with a little drift (a new band does some things its own way)
    tradition: { ...b.tradition, ...(r() < 0.3 ? { talkItOut: !b.tradition.talkItOut } : r() < 0.3 ? { kinFirst: !b.tradition.kinFirst } : {}) },
    places: b.places.map((p) => ({ ...p })),
    range: b.range.slice(),
    // ways and the house plan go with them; walls, roof and layout they take from their own land
    culture: (() => { const k = forkCulture(b.culture ?? newCulture()); k.planPref = b.culture?.house?.plan; k.house = null; if (r() < 0.5) k.layout = undefined; return k; })(),
  };
  if (b.name === 'The band') b.name = uniqueName(s, s.name[mostRespected(s, b.id, leaving)], 'people');
  if (b.name === nb.name) nb.name = uniqueName(s, s.name[lead], 'people');
  for (const o of s.bands) o.affinity[id] = o.id === b.id ? 0.7 : o.affinity[b.id] ?? 0.3;
  s.bands.push(nb);
  nb.move!.order = [...leaving].sort((a, b2) => s.standing[b2] - s.standing[a]); nb.move!.at = undefined;
  nb.leader = lead; nb.leaderName = s.name[lead]; reign(s, nb, s.name[lead], day);
  if (faction.length || faith) { nb.affinity[b.id] = faith ? 0 : 0.1; b.affinity[id] = faith ? 0 : 0.1; } // they part on cool terms
  if (preset?.kind === 'exodus') { nb.affinity[b.id] = 0.4; b.affinity[id] = 0.4; }
  if (preset?.kind === 'heresy') { nb.affinity[b.id] = -0.3; b.affinity[id] = -0.3; addGrudge(s, nb, b.id, 0.3); }
  if (preset?.kind === 'dispute') { nb.affinity[b.id] = -0.5; b.affinity[id] = -0.5; addGrudge(s, nb, b.id, 0.6); addGrudge(s, b, id, 0.6); nb.chief = b.chief; nb.inherit = b.inherit; if (nb.chief) nb.house = { name: s.name[lead], from: day, rulers: 1 }; } // a civil war: both claim the chief's seat
  if (faith) {
    b.schism = day; nb.schism = day;
    const old = faithOf(s, b), c0 = s.camps[s.camp];
    nb.faith = newFaith(s, { name: old ? `the reformed ${old.name.replace(/^the /, '')}` : 'the faith of the readers', kind: 'revealed', tenet: old?.tenet ?? 'purity', x: c0?.x ?? 0, y: c0?.y ?? 0, founded: day, band: id, founder: s.name[lead], crisis: 'reformation', parent: old?.id }).id;
  }
  if (preset?.kind === 'heresy') nb.faith = preset.faith;
  if (preset?.kind === 'outlaws') {
    nb.outlaw = day; nb.name = uniqueName(s, s.name[lead], 'outlaws');
    for (const o of s.bands) if (o.id !== id) { const v = o.outlaw !== undefined ? 0.3 : -0.4; nb.affinity[o.id] = v; o.affinity[id] = v; }
    nb.affinity[b.id] = -0.6; b.affinity[id] = -0.6; addGrudge(s, nb, b.id, 0.6); addGrudge(s, b, id, 0.6);
  }
  for (const i of leaving) { s.band[i] = id; rosterChanged(s); set(s, i, Task.Travel, 'Leaving with my family to make our own band'); log(s, i, day, `Left with ${s.name[lead]}'s people to make a new band.`); }
  // the old band thinks a little less of those who left, and they of it
  for (const a of leaving) for (const j of members(s, s.cur)) if (member(s, j)) { bump(s, a, j, -0.05); bump(s, j, a, -0.05); }
  if (faith) event(s, day, `Printed scripture in their hands, ${leaving.length} of ${b.name} would no longer pray as the ${b.polity === 'temple' ? 'temple keepers' : 'priests'} told them. They left with ${s.name[lead]} to worship in their own way: ${nb.name}.`);
  else if (preset?.kind === 'dispute') event(s, day, `When ${preset.dead ?? 'the old chief'} died, ${s.name[lead]} would not bow to ${b.leaderName ?? 'the heir'}. ${b.name} broke apart in a civil war: ${leaving.length} followed ${s.name[lead]}, as ${nb.name}.`);
  else if (preset?.kind === 'heresy') event(s, day, `${leaving.length} of ${b.name} would not give up ${s.faiths[preset.faith!].name}; they left with ${s.name[lead]} to keep it: ${nb.name}.`);
  else if (preset?.kind === 'exodus') event(s, day, `${leaving.length} of ${b.name}, younger sons with no land and their families, left to clear land of their own: ${nb.name}.`);
  else if (preset?.kind === 'outlaws') event(s, day, `${preset.dead === 'rising' ? 'Hunted after the rising' : 'Hungry, with no land and nothing to lose'}, ${leaving.length} men of ${b.name} ${preset.dead === 'rising' ? 'fled' : 'went off'} to the woods with ${s.name[lead]}. Outlaws now, they will live by what they can take: ${nb.name}.`);
  else if (faction.length) event(s, day, `${b.name} split over who should lead: ${s.name[lead]} would not follow ${b.leaderName ?? 'them'} any longer, and ${leaving.length} went with ${s.name[lead]}.`);
  else {
    const fams3 = [...new Set(leaving.map((i) => s.name[s.family[i]]))].slice(0, 3).join(', ');
    const how = why === 'discord' ? `The families of ${fams3} could no longer live at one fire with the rest of ${b.name}`
      : why === 'hunger' ? `The land round ${b.name} could not feed all ${size} of them`
      : `${b.name} had grown to ${size}, too many to live as one`;
    event(s, day, `${how}. ${leaving.length} of them left to make their own band: ${nb.name}.`);
  }
  // the new band's home field leads to its new site
  useBand(s, nb); buildHomeField(s, w); keepBand(s, nb);
  useBand(s, b);
}

/**
 * The reformation: once printing puts scripture in many hands, a band whose faith is kept by priests (a
 * temple or a monastery) can break over how to worship, the readers going off on their own. Rare (about
 * once in 30 years where it can happen), once per band; the two part with no love lost.
 */
function reformation(s: Society, b: Band): boolean {
  if (b.schism !== undefined || !bt(b, 'printing') || bandSize(s, b.id) < 40) return false;
  const c = campOf(s, b);
  if (!c || !(bt(b, 'monastery') || b.polity === 'temple' || c.structures.some((t) => t.kind === 'temple' && t.progress >= 1))) return false;
  return s.rng() < (0.5 + (b.culture?.ways[WAY.faith] ?? 0)) / (30 * DAYS_PER_YEAR);
}

/**
 * A band that has dwindled (too few to hunt, gather and keep the fire) goes to live with another
 * band it is on decent terms with, if there is one: families did this all the time.
 */
function maybeMerge(s: Society, b: Band, day: number) {
  const size = bandSize(s, b.id);
  if (size >= 6 || s.move || s.bands.length < 2) return;
  const others = s.bands.filter((o) => o.id !== b.id && bandSize(s, o.id) > 0 && campOf(s, o) && (b.affinity[o.id] ?? 0) > -0.2);
  if (!others.length) return;
  const to = others.reduce((a, o) => ((b.affinity[o.id] ?? 0) + bandSize(s, o.id) * 0.02 > (b.affinity[a.id] ?? 0) + bandSize(s, a.id) * 0.02 ? o : a));
  joinBand(s, b, to, day, `Our band was too few; we went to live with ${to.name}.`);
  event(s, day, `Too few to go on alone, the last ${size} of ${b.name} went to live with ${to.name}.`);
}

/**
 * Synoecism: a town draws in the small hamlets round it. Friends come for the market, the walls and the
 * work; a king's town swallows weak neighbours. This is how towns grow past what their own births give
 * (and, on a full island, the only way). At most one band moves in per town per year.
 */
function drawIntoTowns(s: Society, live: Band[], day: number) {
  const r = s.rng;
  for (const a of live) {
    const ac = campOf(s, a), era = bandEra(s, a);
    if (era < 5 || !ac || ac.left >= 0) continue;
    const na = bandSize(s, a.id), room = COMFORT[Math.min(8, era)] * 0.9 - na;
    const reach = 50 * (bt(a, 'wheel') ? 1.3 : 1) * (bt(a, 'riding') ? 1.2 : 1);
    let best: Band | null = null, bestScore = 0;
    for (const b of live) {
      const bc = campOf(s, b);
      if (b.id === a.id || b.chief || b.polity || !bc || bandEra(s, b) >= 4) continue;
      const nb = bandSize(s, b.id), aff = b.affinity[a.id] ?? 0, d = Math.hypot(ac.x - bc.x, ac.y - bc.y);
      if (nb > 30 || nb > room || d > reach || grudgeOf(b, a.id) >= 0.5) continue;
      const annex = royal(a) && nb <= na * 0.3 && d <= reach * 0.8;
      if (aff < 0.35 && !annex) continue;
      const score = (aff + (annex ? 0.3 : 0)) * (1 - d / (reach + 1));
      if (score > bestScore) { bestScore = score; best = b; }
    }
    if (!best || r() > 0.15) continue;
    const b = best, nb = bandSize(s, b.id), willing = (b.affinity[a.id] ?? 0) >= 0.35;
    joinBand(s, b, a, day, willing ? `We left our hamlet and went to live in the town of ${a.name}.` : `The ${royal(a) ? 'king' : 'lords'} of ${a.name} took our land; we were brought to live in their town.`);
    event(s, day, willing ? `The ${nb} of ${b.name} left their hamlet and came to live in the town of ${a.name}: there is a market, work for many hands, and walls.` : `${a.name} took the land of ${b.name}; its ${nb} people were brought to live in the town, under its ${royal(a) ? 'king' : 'rulers'}.`);
  }
}

/** Everyone in band `from` goes to live with band `to` (merger, fusion); its camp is left. */
function joinBand(s: Society, from: Band, to: Band, day: number, why: string) {
  for (const i of members(s, from.id)) if (s.alive[i] && s.band[i] === from.id) {
    s.band[i] = to.id; rosterChanged(s); s.visiting[i] = -1; s.visitT[i] = 0;
    set(s, i, Task.Return, `Going to live with ${to.name}`); log(s, i, day, why);
  }
  const c = campOf(s, from), tc = campOf(s, to);
  if (c && tc) { tc.food += c.food * 0.5; tc.dried += c.dried; tc.meat += c.meat * 0.5; c.food = c.dried = c.meat = 0; if (c.goods) { const g = goodsOf(tc); for (const k of GOOD_KEYS) g[k] += c.goods[k] ?? 0; c.goods = undefined; } }
  if (c && tc && c.herd && (!tc.herd || tc.herd.species === c.herd.species)) { tc.herd = tc.herd ?? { species: c.herd.species, n: 0 }; tc.herd.n += c.herd.n; c.herd = undefined; }
  if (c && tc && c.oxen) { tc.oxen = true; c.oxen = undefined; }
  if (c) { c.left = day; c.fire = 0; }
  from.move = null;
  if (s.cur === from.id) s.move = null;
  // what they knew of the land comes with them
  for (const p of from.places) if (!to.places.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 6)) to.places.push({ ...p });
  for (let k = 0; k < to.range.length; k++) to.range[k] = Math.max(to.range[k], from.range[k]);
  from.party = null; from.war = null;
}

// ── territory, help and defection between bands ──────────────────────────────

/**
 * What a band could put up if it came to a fight: its able adults (men count most), more with
 * bows and dogs, and more at a home it has built (people hold their own ground hardest).
 */
function strength(s: Society, b: Band): number {
  let n = 0, mask = 0, mask2 = 0;
  for (const i of members(s, b.id)) {
    if (s.age[i] < ADULT || s.age[i] > ELDER + 10 * YEAR || s.health[i] < 0.4) continue;
    n += s.sex[i] === 1 ? 1 : 0.5;
    mask |= s.knows[i]; mask2 |= s.knows2[i];
  }
  const c = campOf(s, b);
  return n * arms(b, mask, mask2, c) * (c?.base ? 1.3 : 1) * (c?.base && bt(b, 'castle') ? (s.bands.some((o) => bt(o, 'gunpowder')) ? 1.1 : 1.4) : 1) * (b.polity === 'feudal' ? 1.1 : 1) * (c?.structures.some((t) => t.kind === 'wall' && t.progress >= 1) ? 1.9 : c?.structures.some((t) => t.kind === 'palisade' && t.progress >= 1) ? 1.5 : 1);
}

/**
 * What one fighter of the band is worth away from home: weapons, a war band's discipline, bows and
 * dogs. Metal blades need metal: a settled people out of it (no ore near, no trade) fight with less.
 */
function arms(b: Band, mask: number, mask2: number, c?: Camp): number {
  const blade = bt(b, 'iron') ? 1.45 : bt(b, 'bronze') ? 1.35 : bt(b, 'arsenic') ? 1.25 : mask2 & K2.copper ? 1.15 : 1;
  const metal = c?.base && c.goods?.metal !== undefined ? Math.min(1, 0.5 + c.goods.metal / 6) : 1;
  return (bt(b, 'gunpowder') ? 1.35 : 1) * (bt(b, 'army') ? 1.3 : 1) * (1 + (blade - 1) * metal) * (b.chief ? 1.2 : 1) * (royal(b) ? 1.25 : 1) * (b.polity === 'empire' || b.polity === 'riders' ? 1.15 : 1) * (1 + 0.06 * Math.min(bt(b, 'manufactory') ? 10 : bt(b, 'guild') ? 6 : 3, b.crafts?.[CRAFT.smith] ?? 0)) * (bt(b, 'riding') ? 1.1 : 1) // metal blades; a chief's men answer one call; a king's war band; riders
    * (knows(mask, K.bow) ? 1.3 : 1) * (knows(mask, K.dogs) ? 1.1 : 1);
}

/** An able man of the band if there is one (else any adult), for a fight. */
function fighter(s: Society, band: number, r: () => number): number {
  const xs: number[] = [], ys: number[] = [];
  for (const i of members(s, band)) if (s.alive[i] && s.band[i] === band && s.age[i] >= ADULT && s.age[i] < ELDER && s.health[i] > 0.4) (s.sex[i] === 1 ? xs : ys).push(i);
  const pool = xs.length ? xs : ys;
  return pool.length ? pool[Math.floor(r() * pool.length)] : -1;
}

/**
 * Hunters of two hostile bands meet on contested ground and it comes to spears. Usually someone
 * is hurt, now and then killed (wounds that do not heal). The weaker side tends to come off worse.
 */
function clash(s: Society, a: Band, b: Band, day: number) {
  markWay(a.culture, 'war', 0.03); markWay(b.culture, 'war', 0.03);
  const r = s.rng;
  const x = fighter(s, a.id, r), y = fighter(s, b.id, r);
  if (x < 0 || y < 0) return;
  const sa = strength(s, a), sb = strength(s, b);
  const [loser, winner] = r() < sb / (sa + sb) ? [x, y] : [y, x];
  const wound = 0.25 + r() * 0.55;
  s.health[loser] -= wound; s.wounded[loser] = day; s.woundedBy[loser] = s.band[winner];
  s.health[winner] -= r() * 0.15; s.wounded[winner] = day; s.woundedBy[winner] = s.band[loser];
  addGrudge(s, s.bands[s.band[loser]], s.band[winner], 0.25);
  feel(s, loser, EMOTE.Hurt, 1); feel(s, winner, EMOTE.Anger, 0.6);
  const lb = s.bands[s.band[loser]], wb = s.bands[s.band[winner]];
  event(s, day, `Men of ${a.name} and ${b.name} fought over the hunting grounds. ${s.name[loser]} of ${lb.name} was ${s.health[loser] <= 0 ? 'speared and did not get up' : wound > 0.5 ? 'badly wounded' : 'wounded'} by ${s.name[winner]} of ${wb.name}.`);
  log(s, loser, day, `Wounded by ${s.name[winner]} of ${wb.name} in a fight over hunting ground.`);
  log(s, winner, day, `Fought ${s.name[loser]} of ${lb.name} over hunting ground.`);
  shiftAffinity(s, a.id, b.id, -0.15);
  // the wounded man's people remember who did it
  for (const j of members(s, s.band[loser])) if (s.alive[j] && s.band[j] === s.band[loser]) bump(s, j, winner, -0.4);
  s.standing[winner] += 0.04;
}

/**
 * The weaker band gives way to a stronger, hostile neighbour: it breaks camp and moves off,
 * away from them. A band at a home it has built stands its ground unless badly outmatched.
 */
function giveWay(s: Society, w: WorldData, eco: Ecology, fauna: Fauna, weak: Band, strong: Band, ratio: number, day: number): boolean {
  const c = campOf(s, weak), sc = campOf(s, strong);
  if (!c || !sc || weak.move) return false;
  if (c.base && (ratio > 0.5 || c.structures.some((t) => t.kind === 'palisade'))) return false; // they will not be driven from their houses lightly
  const prev = s.bands[s.cur];
  if (prev) keepBand(s, prev);
  useBand(s, weak);
  const r = s.rng;
  const away = Math.atan2(c.y - sc.y, c.x - sc.x);
  let best = -Infinity, bx = 0, by = 0, bsh = 0;
  for (let k = 0; k < 60; k++) {
    const a = away + (r() - 0.5) * 2.4, d = 22 + r() * 28;
    const x = c.x + Math.cos(a) * d, y = c.y + Math.sin(a) * d;
    if (!reachable(w, c.x, c.y, x, y, START_KNOWLEDGE)) continue;
    const ti = tileOf(w, x, y);
    if (ti < 0) continue;
    const sh = w.shelter[ti];
    const site = siteScore(s, w, eco, fauna, x, y, sh, 0.2);
    if (site < 0) continue; // no water there (or marsh, or snow): not a place to go
    const v = site + neighbours(s, x, y) - d * 0.004;
    if (v > best) { best = v; bx = x; by = y; bsh = sh; }
  }
  if (best === -Infinity) { keepBand(s, weak); if (prev) useBand(s, prev); return false; }
  const ember = c.fire > 0 && members(s, s.cur).some((j) => member(s, j) && knows(s.knows[j], K.carryFire));
  s.move = { x: bx, y: by, shelter: bsh, ember, since: day + 1, depart: tickNow + TICKS_PER_DAY, started: false, order: [] };
  event(s, day, `${weak.name} would not fight ${strong.name} for the ground; they agreed to move away tomorrow.`);
  for (const i of members(s, s.cur)) if (member(s, i)) {
    log(s, i, day, `${strong.name} pressed on our hunting grounds; we move away tomorrow.`);
    if (s.age[i] >= ADULT && r() < 0.4) feel(s, i, EMOTE.Anger);
  }
  keepBand(s, weak);
  if (prev) useBand(s, prev);
  const lead = mostRespected(s, strong.id, []);
  if (lead >= 0) s.standing[lead] += 0.03;
  return true;
}

/**
 * Once a day, between bands that are camped near each other:
 *  - hostile neighbours: hunters clash now and then, and the weaker band (or, evenly matched,
 *    the later comer) gives way and moves off;
 *  - friends: a band with plenty carries food to one going hungry (remembered: it binds them);
 *  - two small bands on warm terms, camped close, may join into one.
 */
function bandDynamics(s: Society, w: WorldData, eco: Ecology, fauna: Fauna, day: number) {
  const r = s.rng;
  const live = s.bands.filter((b) => bandSize(s, b.id) > 0);
  for (const a of live) for (const b of live) {
    if (a.id >= b.id || bandSize(s, a.id) === 0 || bandSize(s, b.id) === 0) continue;
    const ca = campOf(s, a), cb = campOf(s, b);
    if (!ca || !cb) continue;
    const d = Math.hypot(ca.x - cb.x, ca.y - cb.y);
    const aff = ((a.affinity[b.id] ?? 0) + (b.affinity[a.id] ?? 0)) / 2;
    const together = !!s.gathering && s.gathering.bands.includes(a.id) && s.gathering.bands.includes(b.id);
    if (together) continue;
    // cattle raiding: hostile bands within a night's walk of a herd
    if (d < 45 && aff < -0.25 && (ca.herd || cb.herd) && r() < 0.03) {
      const [thief, victim] = cb.herd && (!ca.herd || r() < 0.5) ? [a, b] : [b, a];
      if (r() < Math.max(0.2, 1 + leadTemper(s, thief))) stockRaid(s, thief, victim, day);
    }
    // hostile neighbours
    if (d < 24 && aff < -0.15 && !a.move && !b.move) {
      const fierce = Math.max(0.2, 1 + 0.8 * Math.max(leadTemper(s, a), leadTemper(s, b)));
      if (aff < -0.35 && r() < (0.05 + (-aff - 0.35) * 0.25) * fierce) clash(s, a, b, day);
      const sa = strength(s, a), sb = strength(s, b);
      const ratio = Math.min(sa, sb) / Math.max(0.1, Math.max(sa, sb));
      const [weak, strong] = ratio < 0.85 ? (sa < sb ? [a, b] : [b, a]) : (ca.founded > cb.founded ? [a, b] : [b, a]);
      // a fierce leader is slow to give ground; a peaceable one would rather move than fight
      if (r() < (ratio < 0.85 ? 0.3 : 0.12) * Math.max(0.2, 1 - 0.7 * leadTemper(s, weak))) giveWay(s, w, eco, fauna, weak, strong, ratio, day);
      continue;
    }
    // friends swap what each has plenty of (or give it): goods travel far this way, hand to hand
    const reach = 60 * (bt(a, 'wheel') || bt(b, 'wheel') ? 1.4 : 1) * (bt(a, 'sail') || bt(b, 'sail') ? 1.5 : 1) * (bt(a, 'riding') || bt(b, 'riding') ? 1.3 : 1) * (bt(a, 'harbour') || bt(b, 'harbour') ? 1.3 : 1) * (bt(a, 'compass') || bt(b, 'compass') ? 1.3 : 1) * (bt(a, 'oceanShips') || bt(b, 'oceanShips') ? 1.5 : 1);
    if (d < reach && aff > 0.1 && r() < 0.1 * (bt(a, 'market') || bt(b, 'market') ? 1.6 : 1) * (bt(a, 'coinage') || bt(b, 'coinage') ? 1.4 : 1) * (bt(a, 'banking') || bt(b, 'banking') ? 1.3 : 1) * (a.league !== undefined && a.league === b.league ? 1.5 : 1) * (a.crafts?.[CRAFT.trader] || b.crafts?.[CRAFT.trader] ? 1.3 : 1) * (0.8 + 0.3 * ((a.culture?.ways[WAY.trade] ?? 0) + (b.culture?.ways[WAY.trade] ?? 0)))) { if (!sendTrader(s, a, b, ca, cb, day) && !sendTrader(s, b, a, cb, ca, day) && d < 12) exchange(s, a, b, ca, cb, day); }
    // friends in need
    if (d < 55 && aff > 0.2 && r() < 0.3) {
      const na = bandSize(s, a.id), nb = bandSize(s, b.id);
      const pa = edible(ca) / na, pb = edible(cb) / nb;
      const [giver, gc, taker, tc, pg, pt, nt] = pa > pb ? [a, ca, b, cb, pa, pb, nb] : [b, cb, a, ca, pb, pa, na];
      if (pg > 2.5 - (leadGenerosity(s, giver) - 0.6) * 2.5 - (faithOf(s, giver)?.tenet === 'sharing' ? 0.6 : 0) - (giver.faith !== undefined && giver.faith === taker.faith ? 0.3 : 0) && pt < 0.5) { // a generous leader gives sooner, and a faith of sharing, or to fellow believers
        const give = Math.min((pg - 1.5) * bandSize(s, giver.id), nt * 1.5);
        const fromDried = Math.min(gc.dried, give * 0.5), fromFood = Math.min(gc.food, give - fromDried);
        gc.dried -= fromDried; gc.food -= fromFood;
        tc.dried += fromDried; tc.food += fromFood;
        shiftAffinity(s, giver.id, taker.id, phaseNow > 0.7 || phaseNow < 0.15 ? 0.12 : 0.08);
        const lead = mostRespected(s, giver.id, []);
        if (lead >= 0) { s.standing[lead] += 0.03; for (const j of members(s, taker.id)) if (s.alive[j] && s.band[j] === taker.id) bump(s, j, lead, 0.1); }
        event(s, day, `${taker.name} were going hungry; ${giver.name} carried ${Math.round(fromFood + fromDried)} loads of food over to them.`);
        continue;
      }
    }
    // a market town with grain to spare sells it to a hungry neighbour who is not an enemy, for
    // whatever they have of worth (the dearer the scarcer: half a load of goods for a load of grain)
    if (d < reach && aff > -0.15 && r() < 0.08) {
      const na = bandSize(s, a.id), nb = bandSize(s, b.id);
      const pa = edible(ca) / na, pb = edible(cb) / nb;
      const [seller, sc, buyer, bc, ps, pbuy, nbuy] = pa > pb ? [a, ca, b, cb, pa, pb, nb] : [b, cb, a, ca, pb, pa, na];
      const gb = goodsOf(bc), pay = GOOD_KEYS.filter((k) => gb[k] >= 1).sort((x, y) => gb[y] - gb[x])[0];
      if (bt(seller, 'market') && ps > 3 && pbuy < 0.5 && pay) {
        const load = Math.min((ps - 2) * bandSize(s, seller.id), nbuy * 1.2, gb[pay] * 2);
        sc.food -= load; bc.food += load;
        gb[pay] -= load / 2; goodsOf(sc)[pay] = Math.min(GOOD_CAP[pay] * 1.5, goodsOf(sc)[pay] + load / 2);
        shiftAffinity(s, seller.id, buyer.id, 0.02);
        event(s, day, `${buyer.name}, going hungry, bought ${Math.round(load)} loads of grain at the market of ${seller.name}, paying in ${GOOD_NAMES[pay]}.`);
        continue;
      }
    }
    // two small friendly bands camped close come together as one
    if (d < 30 && aff > 0.45 && !a.move && !b.move && r() < 0.04) {
      const na = bandSize(s, a.id), nb = bandSize(s, b.id);
      // not a band that only just left (it went because they were too many), and not back up to the size they split at
      const young = Math.max(a.founded, b.founded) > day - 5 * DAYS_PER_YEAR && (a.parent === b.id || b.parent === a.id);
      if (Math.min(na, nb) <= 12 && na + nb <= Math.min(26, 0.6 * COMFORT[Math.min(8, Math.max(bandEra(s, a), bandEra(s, b)))]) && !young) {
        // the band with a home (or the bigger one) takes the other in
        const keep = ca.base && !cb.base ? a : cb.base && !ca.base ? b : na >= nb ? a : b;
        const go = keep === a ? b : a;
        joinBand(s, go, keep, day, `We joined ${keep.name}: we are kin, and more hands make lighter work.`);
        event(s, day, `${go.name} and ${keep.name}, long on good terms, became one band.`);
      }
    }
  }
}

/**
 * Once a day, a few people leave their band for another:
 *  - outcasts: someone most of the band has come to dislike goes where they have kin or friends;
 *  - hunger: a family whose band is starving goes to kin in a band that is eating well.
 * Young children go with their mother; a partner who still cares goes too, else they part.
 */
function defections(s: Society, day: number) {
  if (s.bands.length < 2) return;
  const r = s.rng;
  for (let i = 0; i < s.n; i++) {
    if (!s.alive[i] || s.age[i] < ADULT || s.visiting[i] >= 0) continue;
    if (s.defected[i] >= 0 && day - s.defected[i] < 3 * DAYS_PER_YEAR) continue; // they gave the new band a chance
    const own = s.bands[s.band[i]];
    const size = bandSize(s, own.id);
    if (size < 6 || own.move) continue;
    // in a town, a quarter of the adults are weighed each day (at four times the chance): what
    // the rest of the band thinks of each is a sum over the whole band
    const every = size > 60 ? 4 : 1;
    if ((i + day) % every) continue;
    let sum = 0, n = 0;
    for (const j of members(s, own.id)) if (j !== i && s.age[j] >= ADULT) { sum += op(s, j, i); n++; }
    const regard = n ? sum / n : 0;
    const c = campOf(s, own);
    const outcast = regard < -0.2;
    const hungry = !!c && edible(c) / size < 0.3 && s.energy[i] < 0.35;
    const miserable = s.mood[i] < 0.25 && regard < 0.1;
    if (!outcast && !hungry && !miserable) continue;
    if (r() > every * (outcast ? 0.03 + (-regard - 0.2) * 0.3 : hungry ? 0.04 : 0.015)) continue;
    // where would take them in
    let best: Band | null = null, bw = outcast ? 0 : 0.15, bond = false;
    for (const o of s.bands) {
      if (o.id === own.id || o.move) continue;
      const oc = campOf(s, o);
      const on = bandSize(s, o.id);
      if (!oc || on < 4 || Math.hypot(oc.x - s.x[i], oc.y - s.y[i]) > 70) continue;
      if (hungry && edible(oc) / on < 1.5) continue;
      let kin = 0, fr = 0, fn = 0;
      for (const j of members(s, o.id)) {
        if (s.mother[j] === i || s.mother[i] === j || (s.mother[i] >= 0 && s.mother[j] === s.mother[i])) kin++;
        if (s.age[j] >= ADULT) { fr += op(s, j, i); fn++; }
      }
      const there = fn ? fr / fn : 0;
      if (outcast && there < regard + 0.2) continue; // no better liked there than at home
      // the starving with no kin there can still be taken in by a chief's household or a town:
      // as bondsmen, working for their bread
      const bondage = hungry && !kin && (!!o.chief || bandEra(s, o) >= 4) && (o.affinity[own.id] ?? 0) > -0.3;
      const welcome = (o.affinity[own.id] ?? 0) * 0.5 + Math.min(2, kin) * 0.3 + there + (bondage ? 0.3 : 0) + r() * 0.1;
      if (welcome > bw) { bw = welcome; best = o; bond = bondage; }
    }
    if (!best) { if (outcast && regard < -0.35 && s.sex[i] === 1 && bandEra(s, own) >= 3) toTheWoods(s, i, own, day); continue; }
    const p = s.partner[i];
    const partnerComes = p >= 0 && s.alive[p] && s.band[p] === own.id && op(s, p, i) > 0.3 && (hungry || r() < 0.6);
    const going = new Set<number>([i]);
    if (partnerComes) going.add(p);
    for (const k of members(s, own.id)) if (s.alive[k] && s.band[k] === own.id && s.age[k] < ADULT && (going.has(s.mother[k]))) going.add(k);
    if (p >= 0 && !partnerComes && s.alive[p]) {
      unpair(s, i);
      log(s, p, day, `${s.name[i]} left me and went to ${best.name}.`);
    }
    for (const k of going) {
      s.band[k] = best.id; rosterChanged(s); s.visiting[k] = -1; s.visitT[k] = 0; s.defected[k] = day;
      if (bond) { s.captive[k] = own.id; s.captiveDay[k] = day; } // unfree: held, not stolen
      set(s, k, Task.Return, `Going to live with ${best.name}`);
      log(s, k, day, bond ? `We had nothing left to eat; I gave myself to ${best.name} to work for my bread.` : outcast && k === i ? `No one in ${own.name} would stand by me; I went to live with ${best.name}.` : `Went to live with ${best.name}.`);
    }
    const others = going.size - 1;
    event(s, day, bond
      ? `Starving, ${s.name[i]}${others ? ` and family (${others})` : ''} of ${own.name} gave themselves to ${best.name} as bondsmen, to work for their bread.`
      : outcast
      ? `${s.name[i]}, at odds with most of ${own.name}, left to live with ${best.name}${others ? ` (${others} went with them)` : ''}.`
      : `Hungry, ${s.name[i]}${others ? ` and family (${others})` : ''} left ${own.name} for kin in ${best.name}, who were eating well.`);
    if (hungry) shiftAffinity(s, own.id, best.id, 0.03);
    feel(s, i, outcast ? EMOTE.Hurt : EMOTE.Hungry, 0.5);
  }
}

function mostRespected(s: Society, band: number, except: number[]): number {
  let best = -1;
  for (const i of members(s, band)) if (s.alive[i] && s.band[i] === band && !except.includes(i) && s.age[i] >= ADULT && (best < 0 || s.standing[i] > s.standing[best])) best = i;
  return best >= 0 ? best : 0;
}

/** A drying rack once someone in the band knows how to dry meat (downwind of the hearth, in the smoke). */
function planRack(s: Society, w: WorldData, c: Camp) {
  if (c.left >= 0 || c.structures.some((t) => t.kind === 'rack')) return;
  let known = false;
  for (let i = 0; i < s.n && !known; i++) if (member(s, i) && knows(s.knows[i], K.drying)) known = true;
  if (!known) return;
  const a = w.windAngle;
  for (let k = 0; k < 8; k++) {
    const x = c.x + Math.cos(a + (k - 4) * 0.35) * 1.9, y = c.y + Math.sin(a + (k - 4) * 0.35) * 1.9;
    if (dryGround(w, x, y, 0) && !c.structures.some((t) => Math.hypot(t.x - x, t.y - y) < 1.2)) { c.structures.push({ kind: 'rack', x, y, progress: 0, angle: 0 }); return; }
  }
}

/** Snares set round camp catch small game now and then (if there is any about). */
function snareRound(s: Society, fauna: Fauna, day: number) {
  const c = s.camps[s.camp];
  if (!c || s.move) return;
  let setters = 0;
  for (const j of members(s, s.cur)) if (member(s, j) && s.age[j] >= ADULT && s.knows[j] & K.snares) setters++;
  if (!setters) return;
  let small = 0;
  near(fauna, c.x, c.y, 20, (k) => { if (SPECIES[fauna.species[k]].mass < 10 && SPECIES[fauna.species[k]].prey.length === 0) small++; });
  const catches = Math.min(setters, small) * 0.3;
  if (catches > 0 && s.rng() < Math.min(0.9, catches)) { c.meat += 0.2; if (s.rng() < 0.1) event(s, day, 'There were hares in the snares this morning.'); }
}

/** Does anyone in the current band know this? */
const bandKnows = (s: Society, bit: number) => { for (const j of members(s, s.cur)) if (member(s, j) && s.knows[j] & bit) return true; return false; };
const bandKnows2 = (s: Society, bit: number) => { for (const j of members(s, s.cur)) if (member(s, j) && s.knows2[j] & bit) return true; return false; };

/** Everything in the camp's stores that can be eaten. */
const edible = (c: Camp) => c.food + c.dried + c.meat * 0.8;

/** A mother still nursing a young child (under 2½ among foragers) does not conceive: births come about 4 years apart. */
function nursing(s: Society, m: number): boolean {
  // farming homes wean earlier (porridge and milk in pots), so births come closer together
  const c = s.camps[s.bands[s.band[m]]?.camp ?? -1];
  const wean = c && c.left < 0 && c.base && c.structures.some((t) => t.kind === 'field') ? (c.herd || c.structures.some((t) => t.kind === 'house') ? 1.8 : 2.1) * YEAR : 2.5 * YEAR;
  for (let j = 0; j < s.n; j++) if (s.alive[j] && s.mother[j] === m && s.age[j] < wean) return true;
  return false;
}

/**
 * Households. A couple and their children share a hearth-side shelter; a young adult without a
 * partner stays with their mother's family; a widowed elder joins a grown child's family; anyone
 * else is on their own (and sleeps in the shared lean-to of the unattached). See docs/EARLY-LIFE.md §2.
 */
export function computeFamilies(s: Society) {
  const f = s.family;
  f.fill(-1);
  const alive = (k: number) => k >= 0 && s.alive[k] === 1;
  for (let i = 0; i < s.n; i++) {
    if (!alive(i) || s.age[i] < ADULT) continue;
    const p = s.partner[i];
    // a second wife keeps her own hearth with her children (her husband's partner is his first wife)
    if (alive(p)) f[i] = s.partner[p] === i ? Math.min(i, p) : i;
  }
  // the young follow their mother (children, and young adults still unpaired)
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < s.n; i++) {
    if (!alive(i) || f[i] >= 0) continue;
    const m = s.mother[i];
    if (alive(m) && (s.age[i] < ADULT || s.age[i] < 20 * YEAR)) {
      if (f[m] < 0 && pass === 1) f[m] = m;
      if (f[m] >= 0) f[i] = f[m];
    }
  }
  // widowed elders move in with a grown child
  for (let i = 0; i < s.n; i++) {
    if (!alive(i) || f[i] >= 0 || s.age[i] < 40 * YEAR) continue;
    for (let j = 0; j < s.n; j++) if (alive(j) && s.mother[j] === i && f[j] >= 0 && s.age[j] >= ADULT) { f[i] = f[j]; break; }
  }
  for (let i = 0; i < s.n; i++) if (alive(i) && f[i] < 0) f[i] = i;
}

/** What the land round a camp offers to build with decides the shelter (docs/SETTLEMENTS.md §2a). */
function shelterStyle(w: WorldData, x: number, y: number): number {
  const n = [0, 0, 0, 0];
  for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
    const i = tileOf(w, x + dx, y + dy);
    if (i < 0) continue;
    const b = w.biome[i];
    if (b === Biome.Forest || b === Biome.Rainforest || b === Biome.Taiga || b === Biome.TemperateRainforest) n[1]++;
    else if (b === Biome.Marsh || b === Biome.Bog || b === Biome.Mangrove || b === Biome.Beach || b === Biome.Lake) n[2]++;
    else if (b === Biome.Grassland || b === Biome.Savanna || b === Biome.Steppe || b === Biome.Shrubland || b === Biome.Heath || b === Biome.Dunes || b === Biome.Desert || b === Biome.Badlands) n[3]++;
    else n[0]++;
  }
  let best = 0;
  for (let k = 1; k < 4; k++) if (n[k] > n[best] * 1.2) best = k;
  return best;
}

/** Families with ≥2 members (they get their own shelter); people on their own share one. */
function familySizes(s: Society): Map<number, number> {
  const m = new Map<number, number>();
  for (const i of members(s, s.cur)) if (member(s, i)) m.set(s.family[i], (m.get(s.family[i]) ?? 0) + 1);
  return m;
}

/**
 * Shelters in an open camp: one per family (a lean-to, or a hide tent once someone knows how and
 * the camp has the hides), plus one shared lean-to for the unattached. Caves and overhangs need
 * none. Placed round the leeward side of the hearth; built like any structure.
 */
function planShelters(s: Society, w: WorldData, c: Camp) {
  if (c.shelter !== 0 || c.left >= 0) return;
  let mask = 0;
  for (const i of members(s, s.cur)) if (member(s, i)) mask |= s.knows[i];
  const sizes = familySizes(s);
  let singles = 0;
  for (const [, n] of sizes) if (n === 1) singles++;
  const shelters = c.structures.filter((t) => isShelter(t.kind));
  // shelters of families that no longer exist pass to the unattached
  for (const t of shelters) if (t.owner !== undefined && t.owner >= 0 && (sizes.get(t.owner) ?? 0) < 2) t.owner = -1;
  // at a base camp, families dig pit houses in place of their huts and tents (one at a time);
  // once they know how, they build proper houses in place of those
  let mask2 = 0;
  for (const i of members(s, s.cur)) if (member(s, i)) mask2 |= s.knows2[i];
  if (c.base && mask2 & K2.longhouse) {
    // the biggest families first: a long hall for a family line
    const old = shelters.filter((t) => t.kind === 'house' && t.progress >= 1 && (t.owner ?? -1) >= 0)
      .sort((a, b) => (sizes.get(b.owner!) ?? 0) - (sizes.get(a.owner!) ?? 0))[0];
    if (old && (sizes.get(old.owner!) ?? 0) >= 4 && !shelters.some((t) => t.kind === 'longhouse' && t.progress < 1)) { old.kind = 'longhouse'; old.progress = 0; old.style = encodeForm(houseForm(s, w, s.bands[s.cur], c, dayNow)); return; }
  }
  // a town rebuilds its houses in better stuff, one at a time (track 2): stone or brick, then upper storeys
  if (c.base && mask2 & K2.houses && dayNow % 4 === 0 && !shelters.some((t) => (t.kind === 'house' || t.kind === 'longhouse') && t.progress < 1)) {
    const b = s.bands[s.cur], era = bandEra(s, b);
    if (era >= 5 && ecoRef) {
      c.land ??= landAround(w, ecoRef.trees, c.x, c.y);
      const old = shelters.find((t) => t.kind === 'house' && t.progress >= 1 && t.style !== undefined && townForm(t.style, era, c.land!) !== t.style);
      if (old) {
        const was = old.style!;
        old.style = townForm(was, era, c.land); old.progress = 0.35;
        if (((was >> 2) & 7) !== ((old.style >> 2) & 7) && first(s, `rebuild:${b.id}:${(old.style >> 2) & 7}`)) event(s, dayNow, `${b.name} have begun to rebuild their houses in ${WALL_NAMES[(old.style >> 2) & 7]}.`);
        if (old.style & STOREY && !(was & STOREY) && first(s, `storey:${b.id}`)) event(s, dayNow, `The houses of ${b.name} rise to two storeys now: the town is crowded and rich.`);
        return;
      }
    }
  }
  if (c.base && mask2 & K2.houses) {
    const old = shelters.filter((t) => t.kind !== 'house' && t.kind !== 'longhouse' && t.progress >= 1)
      .sort((a, b) => ((b.owner ?? -1) >= 0 ? 1 : 0) - ((a.owner ?? -1) >= 0 ? 1 : 0))[0];
    if (old && !shelters.some((t) => t.kind === 'house' && t.progress < 1)) {
      if (old.kind === 'tent') c.hides += TENT_HIDES;
      const b = s.bands[s.cur];
      old.kind = 'house'; old.progress = 0; old.style = houseStyle(s, w, b, c);
      const slot = houseSlot(s, w, b, c, old.owner ?? -1);
      if (slot) { old.x = slot.x; old.y = slot.y; }
      return;
    }
  }
  if (c.base && knows(mask, K.pitHouse) && !(mask2 & K2.houses)) {
    const old = shelters.filter((t) => t.kind !== 'pithouse' && (t.owner ?? -1) >= -1 && t.progress >= 1)
      .sort((a, b) => ((b.owner ?? -1) >= 0 ? 1 : 0) - ((a.owner ?? -1) >= 0 ? 1 : 0))[0];
    if (old && !shelters.some((t) => t.kind === 'pithouse' && t.progress < 1)) {
      if (old.kind === 'tent') c.hides += TENT_HIDES;
      old.kind = 'pithouse'; old.progress = 0;
      return;
    }
  }
  const tentKnown = knows(mask, K.hideTent);
  const wantTent = tentKnown && c.hides >= TENT_HIDES;
  // a tent goes up where a family's lean-to stood (biggest family first)
  if (wantTent) {
    const lt = shelters.filter((t) => t.kind === 'leanto' && (t.owner ?? -1) >= 0)
      .sort((a, b) => (sizes.get(b.owner!) ?? 0) - (sizes.get(a.owner!) ?? 0))[0];
    if (lt) { lt.kind = 'tent'; lt.progress = 0; c.hides -= TENT_HIDES; return; }
  }
  // who still needs a roof: a family without one, or the unattached
  let owner = -2;
  for (const [fam, n] of sizes) if (n >= 2 && !shelters.some((t) => t.owner === fam)) { owner = fam; break; }
  if (owner === -2 && singles >= 2 && !shelters.some((t) => t.owner === -1)) owner = -1;
  if (owner === -2 || (!wantTent && !knows(mask, K.leanTo))) return;
  const wa = w.windAngle; // wind blows toward wa: shelters go on the leeward side, backs to the wind
  for (let k = 0; k < 16; k++) {
    const a = wa + ((shelters.length + k) * 0.95) % (Math.PI * 1.7) - 0.85;
    const r = 2.6 + (k % 3) * 0.6;
    const x = c.x + Math.cos(a) * r, y = c.y + Math.sin(a) * r;
    if (!dryGround(w, x, y, 0) || !reachable(w, c.x, c.y, x, y, START_KNOWLEDGE)) continue;
    if (c.structures.some((t) => Math.hypot(t.x - x, t.y - y) < 1.6)) continue;
    const kind = wantTent && owner >= 0 ? 'tent' : 'leanto';
    if (kind === 'tent') c.hides -= TENT_HIDES;
    c.structures.push({ kind, x, y, progress: 0, angle: wa + Math.PI, owner, style: kind === 'leanto' ? shelterStyle(w, c.x, c.y) : 0 });
    return;
  }
}

/**
 * Once a day at the current camp: empty homes within a short walk (the band's own old ones, or
 * others' it may claim) are taken over. Families still under boughs or hides move into the empty
 * houses (their old shelter comes down); fields, store, pen and racks are taken in too. Slumped
 * roofs are mended by the builders like anything half built.
 */
function adoptNearby(s: Society, c: Camp, day: number) {
  if (c.left >= 0 || c.shelter !== 0 || s.move) return;
  const taken: Structure[] = [];
  let from: Camp | null = null;
  for (const o of s.camps) {
    if (o === c || o.left < 0 || !o.structures.some((t) => lasting(t.kind) && t.kind !== 'palisade')) continue;
    if (Math.hypot(o.x - c.x, o.y - c.y) > 10 || !claimable(s, o)) continue;
    for (const t of o.structures) if (lasting(t.kind) && t.kind !== 'palisade' && !(t.kind === 'pen' && c.structures.some((u) => u.kind === 'pen')) && !(t.kind === 'granary' && c.structures.some((u) => u.kind === 'granary'))) { taken.push(t); if (!from) from = o; }
    o.structures = o.structures.filter((t) => !taken.includes(t));
    if (!o.structures.some((t) => lasting(t.kind))) o.base = false;
  }
  if (!taken.length) return;
  // the houses go to families with the poorest roofs first
  const sizes = familySizes(s);
  const rank = (k: string) => (k === 'house' ? 3 : k === 'pithouse' ? 2 : k === 'tent' ? 1 : 0);
  const roofs = taken.filter((t) => t.kind === 'house' || t.kind === 'pithouse').sort((a, b) => rank(b.kind) - rank(a.kind));
  for (const t of roofs) t.owner = -1;
  const fams = [...sizes.entries()].filter(([, n]) => n >= 2).map(([f]) => f)
    .map((f) => ({ f, own: c.structures.find((t) => isShelter(t.kind) && t.owner === f) }))
    .sort((a, b) => rank(a.own?.kind ?? '') - rank(b.own?.kind ?? ''));
  for (const { f, own } of fams) {
    const better = roofs.find((t) => t.owner === -1 && rank(t.kind) > rank(own?.kind ?? ''));
    if (!better) continue;
    better.owner = f;
    if (own) { if (own.kind === 'tent' && own.progress >= 1) c.hides += TENT_HIDES; c.structures.splice(c.structures.indexOf(own), 1); }
  }
  c.structures.push(...taken);
  if (roofs.length || taken.some((t) => t.kind === 'field')) c.base = true;
  if (from?.ruin && from.band !== s.cur && !c.oldLore) { const keys = from.ruin.lore.filter((k) => !bt(s.bands[s.cur], k)); if (keys.length) c.oldLore = { of: from.ruin.of, keys }; }
  if (!roofs.length && from?.band === s.cur) return; // their own old racks and plots: nothing to tell
  const what = roofs.length ? `${roofs.length > 1 ? `${roofs.length} empty houses` : 'an empty house'}` : 'the empty fields and stores';
  // neighbours on the same seasonal round use each other's old drying racks and plots: told once a year
  if (!roofs.length && recentEvent(s, s.cur, day, DAYS_PER_YEAR, 'took over the empty fields', from ? s.bands[from.band]?.name ?? '' : '')) return;
  event(s, day, `They took over ${what} beside their camp${from && from.band !== s.cur ? `, left by ${s.bands[from.band]?.name ?? 'another band'}` : ''}.`);
}

function planBeds(s: Society, w: WorldData, c: Camp) {
  if (c.shelter === 0) return; // in the open they sleep under lean-tos and tents (planShelters)
  const want = [...Array(s.n).keys()].filter((i) => s.alive[i] && s.age[i] > 12 * YEAR).length;
  const have = c.structures.filter((t) => t.kind === 'bed').length;
  const wa = w.windAngle;
  for (let k = have; k < want; k++) {
    const a = wa + (k / Math.max(1, want)) * Math.PI * 1.4 - 0.7;
    const r = 1.8 + (k % 2) * 0.9;
    const bx = c.x + Math.cos(a) * r, by = c.y + Math.sin(a) * r;
    if (dryGround(w, bx, by, 0)) c.structures.push({ kind: 'bed', x: bx, y: by, progress: 0, angle: a });
  }
}

/** A predator is a danger if it's after people, or simply too close (a crocodile only right at the edge);
 *  one stalking game is a danger only near at hand (it has its eye on the herd, not on them). */
const isDanger = (f: Fauna, j: number, d2 = 0) => {
  const sp = SPECIES[f.species[j]];
  if (sp.prey.length === 0 || sp.mass < 30 || f.state[j] === AnimalState.Sleep) return false;
  if (sp.waterside) return d2 < 4;
  return f.state[j] === AnimalState.Hunt ? f.quarry[j] > 0 || d2 < 25 : d2 < 9;
};

// ── the tick ────────────────────────────────────────────────────────────────

/** Optional timing of the daily systems, for `npm run bench` only: reads the clock but never feeds it into the sim. */
let prof: Record<string, number> | null = null;
export function setProfile(p: Record<string, number> | null) { prof = p; }
function timed(name: string, f: () => void) {
  if (!prof) { f(); return; }
  const a = performance.now(); f(); prof[name] = (prof[name] ?? 0) + performance.now() - a;
}

export function stepSociety(s: Society, w: WorldData, eco: Ecology, fauna: Fauna, tick: number) {
  const phase = (tick / TICKS_PER_DAY / DAYS_PER_YEAR) % 1;
  coldNow = climateCold(w.seed, tick / TICKS_PER_DAY);
  const season = seasonTemp(phase) + coldNow;
  const dp = (tick % TICKS_PER_DAY) / TICKS_PER_DAY;
  const night = dp < 0.13 || dp > 0.88; // about a quarter of the day: a short game day is mostly for work
  const day = dayOf(tick);
  seasonNow = season;
  dayNow = day;
  tickNow = tick;
  phaseNow = phase;
  ecoRef = eco;
  rosterChanged(s);
  const daily = tick % TICKS_PER_DAY === Math.floor(TICKS_PER_DAY * 0.25);
  if (daily) { timed('computeFamilies', () => computeFamilies(s)); timed('dailySocial', () => dailySocial(s, day)); timed('moodDaily', () => moodDaily(s, day)); timed('specialists', () => specialists(s, day)); }
  // each band's people, gathered once a tick (not once per band); someone who changes band during
  // the tick is stepped with the band they started it in, and the newborn from the next tick
  const lists: number[][] = s.bands.map(() => []);
  for (let i = 0; i < s.n; i++) if (s.alive[i] && lists[s.band[i]]) lists[s.band[i]].push(i);
  for (const b of s.bands) {
    if (!lists[b.id]?.length) continue;
    useBand(s, b);
    stepBand(s, w, eco, fauna, tick, day, phase, season, dp, night, daily, lists[b.id]);
    keepBand(s, b);
  }
  if (daily) for (const b of [...s.bands]) { useBand(s, b); if (bandSize(s, b.id) > 0) { timed('maybeSplit', () => maybeSplit(s, w, eco, fauna, b, day, false, reformation(s, b))); timed('maybeMerge', () => maybeMerge(s, b, day)); } keepBand(s, b); }
  if (daily) for (const b of s.bands) { useBand(s, b); if (bandSize(s, b.id) > 0) { timed('settlingDown', () => settlingDown(s, w, fauna, day, phase)); timed('floodCheck', () => floodCheck(s, w, day)); townFire(s, w, b, day); fireGetsAway(s, w, eco, b, day); if (day % DAYS_PER_YEAR === 32) timed('landYearly', () => landYearly(s, b, day)); } keepBand(s, b); }
  // a wildfire reaching a camp (checked every few hours while anything burns)
  if (tick % 20 === 0 && eco.burning.length) for (const b of s.bands) { useBand(s, b); if (bandSize(s, b.id) > 0) wildfireAtCamp(s, w, eco, b, day); keepBand(s, b); }
  if (daily && day % DAYS_PER_YEAR === 0) {
    const live = s.bands.filter((b) => bandSize(s, b.id) > 0);
    routesYearly(s);
    const d0 = s.annalDeaths ?? s.deaths.map(() => 0), d = s.deaths;
    const past = Math.floor(day / DAYS_PER_YEAR) - 1; // the year just ended
    const cold = dimYear(w.seed, past) ? 2 : coldSpell(w.seed, day - DAYS_PER_YEAR / 2) > 0.3 ? 1 : 0, lean = live.filter((b) => b.lean === past).length;
    s.annals.push({ ...(cold ? { cold } : {}), ...(lean ? { lean } : {}), year: Math.floor(day / DAYS_PER_YEAR) + 1, people: livingCount(s), bands: live.length, era: live.reduce((e, b) => Math.max(e, bandEra(s, b)), 0),
      starved: d[DeathCause.Starved] + d[DeathCause.Thirst] - d0[DeathCause.Starved] - d0[DeathCause.Thirst], ill: d[DeathCause.Illness] - d0[DeathCause.Illness], killed: d[DeathCause.Violence] - d0[DeathCause.Violence] });
    s.annalDeaths = [...d];
  }
  if (daily && day % 5 === 0) timed('leaders', () => leaders(s, day));
  if (daily) timed('ruins', () => ruins(s, day));
  if (daily) { lastOfKind(s, fauna, day); climateNews(s, w, day); }
  if (daily && day % 5 === 2) timed('territory', () => territoryDaily(s, w));
  if (daily && s.bands.length > 1) { timed('bandRelations', () => bandRelations(s, day)); timed('bandDynamics', () => bandDynamics(s, w, eco, fauna, day)); timed('feuds', () => feuds(s, day)); outlawLife(s, day); timed('defections', () => defections(s, day)); timed('gatherings', () => gatherings(s, w, day, phase)); timed('feast', () => feast(s, day)); }
  if (daily) { timed('noteKnowledge', () => noteKnowledge(s, day)); timed('wearDaily', () => wearDaily(s, w)); timed('epidemics', () => epidemics(s, w, day)); timed('cultureDaily', () => cultureDaily(s)); timed('techDaily', () => techDaily(s, w, fauna, day)); timed('records', () => records(s, day)); timed('polityDaily', () => polityDaily(s, day)); timed('faithDaily', () => faithDaily(s, w, fauna, day)); if (s.bands.length > 1) timed('diplomacy', () => diplomacyDaily(s, w, day)); }
  stalkers(s, fauna);
  updatePresence(s);
}

function stepBand(s: Society, w: WorldData, eco: Ecology, fauna: Fauna, tick: number, day: number, phase: number, season: number, dp: number, night: boolean, daily: boolean, people: number[]) {
  bandMaskNow = 0; bandMask2Now = 0; bandCountNow = people.length;
  for (const j of people) if (member(s, j)) { bandMaskNow |= s.knows[j]; bandMask2Now |= s.knows2[j]; }
  if (tick % 24 === 0) tallyWays(s);
  const c = s.camps[s.camp];
  // camp upkeep: the fire burns down, food spoils
  if (c) {
    if (c.fire > 0) {
      c.fire = Math.max(0, c.fire - 0.45 * DAY);
      // worth the chronicle only where no one can make fire again (for the rest it is just relit)
      if (c.fire === 0 && !s.move && !knows(bandMaskNow, K.fireMaking) && c.structures.some((t) => t.kind === 'hearth' && t.progress >= 1)) event(s, day, 'The fire went out.');
    }
    // food keeps far better in the cold (frozen meat, dried berries)
    const ct = tileOf(w, c.x, c.y);
    const cold = ct >= 0 && w.temperature[ct] + season < 0.25;
    const cache = (bandKnows(s, K.caching) ? 0.6 : 1) * (bandKnows(s, K.pottery) ? 0.75 : 1) * (c.structures.some((t) => t.kind === 'granary' && t.progress >= 1) ? 0.5 : 1) * (c.structures.some((t) => t.kind === 'kiln' && t.progress >= 1) ? 0.8 : 1) * (bt(s.bands[s.cur], 'salt') && (c.goods?.salt ?? 0) >= 1 ? 0.75 : 1) * (bt(s.bands[s.cur], 'cheese') ? 0.85 : 1) * (bt(s.bands[s.cur], 'tally') ? 0.9 : 1) * (s.bands[s.cur]?.polity === 'temple' ? 0.85 : s.bands[s.cur]?.polity === 'crown' ? 0.9 : 1) * (s.bands[s.cur]?.crafts?.[CRAFT.potter] ? 0.9 : 1); // pits, pots, kiln-fired jars, salt, cheese and a counted store keep food longer
    c.food = Math.max(0, c.food - c.food * (cold ? 0.02 : 0.07) * cache * DAY);
    // raw meat goes off in days in the warm; dried meat keeps through the winter
    c.meat = Math.max(0, c.meat - c.meat * (cold ? 0.06 : 0.25) * DAY);
    c.dried = Math.max(0, c.dried - c.dried * 0.005 * DAY);
    // hides go hard and rot unless worked; clothing, bags and covers use them up
    c.hides = Math.max(0, c.hides - (c.hides * 0.01 + (bandKnows(s, K.sewnClothing) ? crowd * 0.01 : 0)) * DAY);
  }
  if (daily) { timed('snareRound', () => snareRound(s, fauna, day)); timed('rangeDaily', () => rangeDaily(s, w, eco, fauna, day, phase)); timed('trekDaily', () => trekDaily(s, w, eco)); timed('goodsDaily', () => goodsDaily(s, w)); timed('woodDaily', () => woodDaily(s, w, eco, day)); }
  if (daily) { if (s.camps[s.camp]) timed('adoptNearby', () => adoptNearby(s, s.camps[s.camp], day)); timed('bandCouncil', () => bandCouncil(s, w, eco, fauna, day, phase)); timed('buildHomeField', () => buildHomeField(s, w)); timed('pairUp', () => pairUp(s, day)); if (s.camps[s.camp]) timed('planShelters', () => { planShelters(s, w, s.camps[s.camp]); planRack(s, w, s.camps[s.camp]); }); if (s.camps[s.camp]) timed('siteFood', () => { s.forage = siteFood(w, eco, s.camps[s.camp].x, s.camps[s.camp].y, s.rng); }); }

  if (s.move && !s.move.started && tick >= s.move.depart) startMove(s, w, day);
  crowd = 0;
  for (const j of people) if (member(s, j)) crowd++;
  // a big band in camp (in time, a village or a town): people about their day at home are stepped every DECIDE_EVERY ticks
  // (on the tick they would decide anyway), for that much time (docs/SCALE.md, stage B)
  const b = s.bands[s.cur];
  const village = !!c && c.left < 0 && !s.move && crowd >= HOME_MIN;
  for (const i of people) {
    if (!member(s, i)) continue;
    const slot = (tick + i) % DECIDE_EVERY === 0;
    const home = village && atHomeTask(s, i, b);
    s.homeDay[i] = home ? 1 : 0;
    if (home && !slot) continue;
    if (home) stepSpan(DECIDE_EVERY);
    physiology(s, w, fauna, i, season, night, day);
    if (s.alive[i]) {
      s.taskT[i] += DT;
      if (slot) { if (prof && daily) timed('decide (daily tick)', () => decide(s, w, eco, fauna, i, night, day, dp, phase)); else decide(s, w, eco, fauna, i, night, day, dp, phase); }
      act(s, w, eco, fauna, i, day, night);
    }
    if (home) stepSpan(1);
  }
  arrive(s, w, fauna, day);
}

/** A band this big, in camp, steps its people at home coarsely. */
let HOME_MIN = 40;
/** For tests and the bench: the band size from which people at home are stepped coarsely (Infinity: never). */
export function setHomeMin(n: number) { HOME_MIN = n; }
/** What can be done at home in coarse steps: nothing here needs a tick-by-tick reaction. */
const HOME_TASKS = new Set<number>([Task.Idle, Task.Sleep, Task.Eat, Task.Drink, Task.Gather, Task.Wood, Task.Return, Task.Socialize, Task.Knap, Task.Play]);
/** Is person i going about a day at home (not leading, visiting, out hunting, fishing, scouting, fighting or fleeing)? */
function atHomeTask(s: Society, i: number, b: Band | undefined): boolean {
  return HOME_TASKS.has(s.task[i]) && s.visiting[i] < 0 && b?.leader !== i && s.stalking[i] === 0;
}

function updatePresence(s: Society) {
  let k = 0;
  for (let i = 0; i < s.n; i++) {
    if (!s.alive[i]) continue;
    s.presence.x[k] = s.x[i]; s.presence.y[k] = s.y[i]; s.presence.stalking[k] = s.stalking[i]; k++;
  }
  s.presence.n = k;
  setHumans(s.presence);
}

function physiology(s: Society, w: WorldData, fauna: Fauna, i: number, season: number, night: boolean, day: number) {
  const adult = s.age[i] > ADULT;
  const ti = tileOf(w, s.x[i], s.y[i]);
  const c = s.camps[s.camp];
  // the same slow physiology as animals: days are short next to how far people walk
  let burn = (adult ? 0.1 : 0.06) * DAY;
  if (s.moving[i] === 2) burn *= 2;
  if (s.pregnant[i] > 0) burn *= 1.2;
  // cold: how cold it is here vs. what protects you
  const t = (ti >= 0 ? w.temperature[ti] : 0.5) + season - (night ? 0.06 : 0);
  const need = clamp01((0.42 - t) * 2.5);
  let protect = knows(s.knows[i], K.sewnClothing) ? 0.55 : 0.25; // hides worn (sewn to fit: far warmer)
  if (c && c.hides >= 1 && !knows(s.knows[i], K.sewnClothing) && s.rng() < DL / 400 * (s.cold[i] > 0.1 ? 1 : 0)) learn(s, i, K.sewnClothing, day, 'cut a hide to fit and sewed it with sinew');
  if (c && Math.hypot(c.x - s.x[i], c.y - s.y[i]) < 4) {
    if (c.fire > 0) protect += 0.7;
    if (c.shelter === 2) protect += 0.5; else if (c.shelter === 1) protect += 0.35;
    const ix = campIx(c);
    if (ix.windbreak) protect += 0.25;
    if (bandMask2Now & K2.weaving) protect += 0.15; // woven cloth under the hides
    if (s.task[i] === Task.Sleep) {
      // under a roof for the night (your family's, or squeezed in with others): a hide tent is far warmer than boughs
      const k = Math.max(ix.shLast.get(s.family[i]) ?? -1, s.family[i] === i ? ix.shLast.get(-1) ?? -1 : -1);
      const mine: Structure | undefined = k >= 0 ? ix.sh[k] : undefined, any = ix.sh.length;
      if (mine) protect += mine.kind === 'longhouse' ? 0.95 : mine.kind === 'house' ? 0.9 : mine.kind === 'pithouse' ? 0.8 : mine.kind === 'tent' ? 0.55 : 0.35;
      else if (any) protect += 0.2;
    }
  }
  const stress = Math.max(0, need - protect);
  s.cold[i] = stress;
  burn *= 1 + stress;
  s.energy[i] -= burn;
  s.thirst[i] += 0.22 * DAY;
  s.fatigue[i] = s.task[i] === Task.Sleep ? Math.max(0, s.fatigue[i] - 3.4 * DAY) : s.fatigue[i] + 0.9 * DAY;
  s.health[i] = clamp01(s.health[i] - stress * 0.5 * DAY + (s.energy[i] > 0.3 && stress < 0.05 ? 0.15 * DAY : 0));
  s.age[i] += DAY;
  if (s.emoteT[i] > 0) { s.emoteT[i] -= DAY; if (s.emoteT[i] <= 0) s.emote[i] = 0; }
  if (s.grief[i] > 0.5 && s.emote[i] === 0 && s.rng() < DL / 20) feel(s, i, EMOTE.Grief, 0.2);
  // now and then show what is wrong: hunger, wounds or sickness
  if (s.emote[i] === 0 && s.rng() < DL / 30) {
    if (s.energy[i] < 0.25 && s.age[i] >= 2 * YEAR) feel(s, i, EMOTE.Hungry, 0.2);
    else if (s.health[i] < 0.5) feel(s, i, EMOTE.Sick, 0.2);
  }
  if (s.age[i] > ADULT && s.age[i] - DAY <= ADULT) log(s, i, day, 'Came of age.');
  // babies: mothers feed them
  const m = s.mother[i];
  if (s.age[i] < 2 * YEAR && m >= 0 && s.alive[m]) { s.energy[i] = Math.max(s.energy[i], 0.6); s.thirst[i] = 0.1; }
  // a young child near its mother (or any grown kin of the band) is given water from her skin
  else if (s.age[i] < 8 * YEAR && s.thirst[i] > 0.55) {
    let giver = m >= 0 && s.alive[m] && Math.hypot(s.x[m] - s.x[i], s.y[m] - s.y[i]) < 5 ? m : -1;
    if (giver < 0) for (const j of members(s, s.band[i])) if (s.alive[j] && s.band[j] === s.band[i] && s.age[j] >= ADULT && s.thirst[j] < 0.5 && Math.hypot(s.x[j] - s.x[i], s.y[j] - s.y[i]) < 3) { giver = j; break; }
    if (giver >= 0) { s.thirst[i] = 0.25; s.thirst[giver] = Math.min(1, s.thirst[giver] + 0.1); }
  }
  if (s.pregnant[i] > 0) {
    s.pregnant[i] -= DAY;
    if (s.pregnant[i] <= 0) {
      s.pregnant[i] = 0;
      const b = addPerson(s, s.x[i] + 0.3, s.y[i] + 0.2, s.rng() < 0.5 ? 1 : 0, 0);
      if (b >= 0) {
        s.mother[b] = i; s.father[b] = s.partner[i] >= 0 && s.alive[s.partner[i]] ? s.partner[i] : -1;
        // born high: a child of the ruling kin is of it
        if (s.estate[i] === EST.noble || (s.father[b] >= 0 && s.estate[s.father[b]] === EST.noble)) s.estate[b] = EST.noble;
        s.band[b] = s.band[i]; rosterChanged(s);
        { const dad = s.partner[i]; s.temper[b] = Math.max(-1, Math.min(1, (s.temper[i] + (dad >= 0 ? s.temper[dad] : 0)) * 0.3 + (s.rng() + s.rng() - 1) * 0.8)); }
        s.opinion[i * MAX_PEOPLE + b] = 0.8; s.opinion[b * MAX_PEOPLE + i] = 0.8;
        const dad = s.partner[i];
        if (dad >= 0) { s.opinion[dad * MAX_PEOPLE + b] = 0.7; s.opinion[b * MAX_PEOPLE + dad] = 0.7; }
        s.births++;
        log(s, i, day, `Gave birth to ${s.name[b]}.`);
        if (dad >= 0) log(s, dad, day, `Our ${s.sex[b] ? 'son' : 'daughter'} ${s.name[b]} was born.`);
        log(s, b, day, `Born to ${s.name[i]}${dad >= 0 ? ` and ${s.name[dad]}` : ''} in ${s.bands[s.band[i]]?.name ?? 'the band'}.`);
        feel(s, i, EMOTE.Baby, 0.6);
        event(s, day, `${s.name[b]} was born to ${s.name[i]}.`);
        glad(s, i, GLAD.child, 10); if (s.partner[i] >= 0) glad(s, s.partner[i], GLAD.child, 8);
      }
    }
  }
  // death
  const die = (cause: number) => {
    s.alive[i] = 0; rosterChanged(s);
    s.free.push(i);
    s.deaths[cause]++;
    for (const p of unpair(s, i)) log(s, p, day, `${s.name[i]} died; grieving.`);
    // the close kin remember it: parents, and grown children
    for (const k of [s.mother[i], s.father[i]]) if (k >= 0 && s.alive[k]) log(s, k, day, `Our ${s.sex[i] ? 'son' : 'daughter'} ${s.name[i]} died.`);
    for (let k = 0; k < s.n; k++) if (s.alive[k] && (s.mother[k] === i || s.father[k] === i) && s.age[k] >= 10 * YEAR) log(s, k, day, `My ${s.sex[i] ? 'father' : 'mother'} ${s.name[i]} died.`);
    event(s, day, `${s.name[i]} died of ${DEATH_NAMES[cause]}${s.age[i] < ADULT ? ' (a child)' : ''}.`);
    const sb = s.bands[s.band[i]];
    if (cause === DeathCause.Illness && sb?.sick) sb.sick.dead++;
    if (cause === DeathCause.Violence && s.woundedBy[i] >= 0 && s.bands[s.woundedBy[i]] && s.woundedBy[i] !== s.band[i]) {
      const mine = s.bands[s.band[i]], them = s.bands[s.woundedBy[i]];
      addGrudge(s, mine, them.id, 1);
      shiftAffinity(s, mine.id, them.id, -0.25);
      event(s, day, `${mine.name} will not forget that ${them.name} killed ${s.name[i]}.`);
    }
    // those who were close grieve; the band does what its custom says with the body
    let mourners = 0;
    for (let j = 0; j < s.n; j++) {
      if (!s.alive[j] || j === i) continue;
      const close = s.opinion[j * MAX_PEOPLE + i];
      if (close > 0.45) { s.grief[j] = Math.max(s.grief[j], 1 + close * 2); mourners++; }
    }
    if (c && Math.hypot(c.x - s.x[i], c.y - s.y[i]) < 8 && mourners > 0) {
      const how = s.tradition.burial === 1 ? 'buried at the edge of the camp' : s.tradition.burial === 2 ? 'laid in the ground with ochre and their tools' : 'laid out under stones away from the camp';
      event(s, day, `${s.name[i]} was ${how}. ${mourners > 2 ? 'Many mourned.' : 'Their family mourned.'}`);
      // the grave stays on the land: at the camp's edge (or away from it, by custom)
      // one burial ground per camp, on one side, clear of houses and fields
      const side = hash2(c.id, 3, 977) * Math.PI * 2;
      let gx = c.x, gy = c.y;
      for (let k = 0; k < 10; k++) {
        const a = side + (s.rng() - 0.5) * 0.9, rr = (s.tradition.burial === 0 ? 7 : 5) + s.rng() * 1.5;
        gx = c.x + Math.cos(a) * rr; gy = c.y + Math.sin(a) * rr;
        if (!c.structures.some((t) => Math.hypot(t.x - gx, t.y - gy) < (t.kind === 'field' ? 2.6 : 1.6))) break;
      }
      addMark(s, { kind: 'grave', x: gx, y: gy, day, style: s.tradition.burial, name: s.name[i] });
    }
    // knowledge dies with its last holder
    for (let k = 0; k < ALL_KNOWLEDGE.length; k++) {
      if (!hasK(s, i, k)) continue;
      let other = false;
      for (let j = 0; j < s.n; j++) if (s.alive[j] && hasK(s, j, k)) { other = true; break; }
      if (!other) event(s, day, `With ${s.name[i]}, the knowledge of ${ALL_KNOWLEDGE[k].name.toLowerCase()} was lost.`);
    }
  };
  if (s.energy[i] <= 0) return die(DeathCause.Starved);
  if (s.thirst[i] >= 1) return die(DeathCause.Thirst);
  if (s.health[i] <= 0) return die(s.wounded[i] >= 0 && day - s.wounded[i] < 20 ? (s.woundedBy[i] === BURNT ? DeathCause.Fire : DeathCause.Violence) : s.cold[i] > 0.05 ? DeathCause.Cold : DeathCause.Predator);
  if (s.age[i] > s.lifespan[i]) return die(DeathCause.Age);
  // illness and accidents: the everyday deaths of forager life. About a third of children never
  // reach adulthood; hunger, cold and a crowded camp (disease) make it worse (docs/EARLY-LIFE.md)
  {
    const yrs = s.age[i] / YEAR;
    // eased for play: bands grow ~2–3% a year when fed, so over generations they fill the island
    // and come to compete for land (real foragers grew far slower: ~0.01%/yr over the long run)
    let rate = yrs < 1 ? 0.12 : yrs < 5 ? 0.025 : yrs < 50 ? 0.006 : 0.04; // per year
    if (s.energy[i] < 0.3) rate *= 2.5;
    if (bt(s.bands[s.cur], 'science')) rate *= 0.85; // physicians who measure and test
    rate *= 1 + 2 * stress;
    if (crowd > 40) rate *= 1 + (crowd - 40) / (bt(s.bands[s.cur], 'aqueduct') ? 60 : 30); // a crowded village breeds disease (less with clean water and drains)
    const ep = s.bands[s.cur]?.sick;
    // an outbreak: those who have had it before are safe; it kills by age as the sickness does
    // (most: the young and old first; the childhood sicknesses, children) (the monks nurse them)
    if (ep && (ep.ill === undefined || !((s.had[i] >>> ep.ill) & 1))) {
      const a = ep.ill !== undefined ? s.ills[ep.ill].ages : COMMON_AGES;
      rate += (yrs < 5 ? a[0] : yrs < 15 ? a[1] : yrs < 50 ? a[2] : a[3]) * ep.severity * (bt(s.bands[s.cur], 'monastery') ? 0.75 : 1);
    }
    if (bandMask2Now & K2.herbs) rate *= ep ? 0.7 : 0.85;
    if (s.rng() < (rate * DAY) / YEAR) return die(DeathCause.Illness); // (DAY: the time this step covers)
  }
  // a wildfire: whoever is caught in it is burned (most get out of its way; the slow and the sleeping less)
  if (ecoRef && ti >= 0 && ecoRef.fire[ti] > 0.3 && s.rng() < per(0.012 * (s.task[i] === Task.Sleep ? 3 : 1))) {
    s.health[i] -= 0.12 + ecoRef.fire[ti] * 0.2;
    s.wounded[i] = day; s.woundedBy[i] = BURNT;
    log(s, i, day, s.health[i] > 0 ? 'Burned getting out of a grass fire.' : 'Caught by the fire.');
    if (s.health[i] <= 0) return die(DeathCause.Fire);
  }
  // predators: a hungry big hunter may go for someone alone, away from the fire
  if (s.task[i] !== Task.Sleep || !c || c.fire === 0) {
    // picked out: someone on their own away from camp, by a hungry beast near (a man-eater hardly needs to be hungry)
    // after a beast has killed one of them, the children are kept close for a few years
    const wary = s.age[i] < 12 * YEAR && (s.bands[s.cur]?.beastDay ?? -1e9) > day - 3 * DAYS_PER_YEAR;
    if (!wary && (tickNow + i) % DECIDE_EVERY === 0 && (!c || Math.hypot(c.x - s.x[i], c.y - s.y[i]) > 5) && s.task[i] !== Task.Hunt && s.task[i] !== Task.Raid) {
      let cand = -1;
      near(fauna, s.x[i], s.y[i], 10, (j, d2) => {
        const sp = SPECIES[fauna.species[j]], st = fauna.state[j];
        if (sp.prey.length === 0 || sp.mass < 30 || fauna.quarry[j] || st === AnimalState.Sleep || st === AnimalState.Flee || st === AnimalState.Eat) return;
        if (sp.waterside && d2 > 9) return; // a crocodile takes only who comes to the water's edge
        if (fauna.energy[j] < (fauna.maneater[j] ? 0.9 : 0.6)) { cand = j; return true; }
      });
      if (cand >= 0) {
        const eater = fauna.maneater[cand] > 0;
        let company = 0;
        for (const j of members(s, s.cur)) if (j !== i && s.alive[j] && s.age[j] > 12 * YEAR && Math.abs(s.x[j] - s.x[i]) < 4 && Math.abs(s.y[j] - s.y[i]) < 4) company++;
        const chance = 0.1 * (night ? 2 : 1) * (eater ? 5 : 1) * (s.age[i] < 12 * YEAR ? 1.5 : 1) * (bandKnows(s, K.dogs) ? 0.5 : 1);
        if (company < (eater ? 3 : 2) && s.rng() < chance) {
          stalkPerson(fauna, cand, i, s.x[i], s.y[i]);
          log(s, i, day, `${An(SPECIES[fauna.species[cand]].name.toLowerCase())} was following.`);
        }
      }
    }
    let threat = -1;
    near(fauna, s.x[i], s.y[i], 1.2, (j, d2) => { if (fauna.quarry[j] === i + 1 || (isDanger(fauna, j, d2) && fauna.energy[j] < 0.5)) { threat = j; return true; } });
    if (threat >= 0) {
      const stalked = fauna.quarry[threat] === i + 1;
      let company = 0;
      for (const j of members(s, s.cur)) if (j !== i && s.alive[j] && Math.abs(s.x[j] - s.x[i]) < 3 && Math.abs(s.y[j] - s.y[i]) < 3) company++;
      const fireNear = c && c.fire > 0 && Math.hypot(c.x - s.x[i], c.y - s.y[i]) < 6;
      const chance = stalked ? 0.3 : (company >= 2 ? 0.0005 : 0.004) * (fireNear ? 0.2 : 1) * (night ? 2 : 1) * (bandKnows(s, K.dogs) ? 0.5 : 1) * (wary ? 0.3 : 1);
      if (s.rng() < per(chance)) {
        const sp = SPECIES[fauna.species[threat]], beast = sp.name.toLowerCase();
        const harm = Math.min(0.85, 0.22 + sp.mass / 320) * (s.age[i] < 12 * YEAR ? 1.3 : 1);
        // an adult with a spear fights back: drives it off, now and then kills it
        if (s.age[i] >= ADULT && knows(s.knows[i], K.spear) && s.rng() < 0.3 + company * 0.15) {
          s.health[i] -= harm * 0.4;
          if (s.rng() < 0.3) {
            const eater = fauna.maneater[threat] > 0;
            kill(fauna, threat, Cause.Eaten);
            log(s, i, day, `Killed the ${beast} that sprang at them.`);
            event(s, day, eater ? `${s.name[i]} killed the man-eating ${beast} with a spear as it sprang.` : `${s.name[i]} killed ${an(beast)} that sprang at them.`);
            if (eater) beastSlain(s, fauna.uid[threat], day);
            s.standing[i] = Math.min(1, s.standing[i] + 0.08);
          } else {
            scare(fauna, threat, s.x[i], s.y[i]);
            log(s, i, day, `Fought off ${an(beast)}.`);
          }
        } else {
          s.health[i] -= harm;
          fauna.energy[threat] = Math.min(1, fauna.energy[threat] + 0.35);
          log(s, i, day, `Mauled by ${an(beast)}.`);
          if (s.health[i] <= 0) {
            s.cold[i] = 0;
            maneater(s, fauna, threat, i, day);
            return die(DeathCause.Predator);
          }
          scare(fauna, threat, s.x[i], s.y[i]); // it had its bite, and goes
        }
      }
    }
  }
}

/** Someone was killed by a beast: the first time is news, the second makes it a man-eater the band will hunt. */
function maneater(s: Society, fauna: Fauna, j: number, victim: number, day: number) {
  const beast = SPECIES[fauna.species[j]].name.toLowerCase();
  fauna.energy[j] = 1;
  fauna.maneater[j] = Math.min(255, fauna.maneater[j] + 1);
  const b = s.bands[s.band[victim]];
  if (b) b.beastDay = day;
  if (first(s, 'beastKill')) event(s, day, `${An(beast)} killed ${s.name[victim]}${s.age[victim] < ADULT ? ', a child,' : ''} away from the fire. They will not walk alone so far again.`);
  if (fauna.maneater[j] >= 2 && b) {
    b.maneater = fauna.uid[j];
    event(s, day, fauna.maneater[j] === 2 ? `The ${beast} that has taken people of ${b.name} took ${s.name[victim]} too: a man-eater. The hunters will go after it.` : `The man-eating ${beast} has killed again: ${s.name[victim]} of ${b.name}.`);
  }
}

/** The man-eater is dead: no band hunts it any more. */
function beastSlain(s: Society, uid: number, day: number) {
  for (const b of s.bands) if (b.maneater === uid) { b.maneater = undefined; bandEvent(s, b.id, day, 'The man-eater is dead; people walk out to the far gathering grounds again.'); }
}

/** Beasts after a person keep to them; a crowd (or, mostly, a fire) drives them off. Once a tick, after everyone moved. */
function stalkers(s: Society, fauna: Fauna) {
  for (let j = 0; j < fauna.n; j++) {
    const q = fauna.quarry[j];
    if (!q) continue;
    const p = q - 1;
    if (!fauna.alive[j] || !s.alive[p]) { fauna.quarry[j] = 0; continue; }
    fauna.tx[j] = s.x[p]; fauna.ty[j] = s.y[p];
    const eater = fauna.maneater[j] > 0;
    let company = 0, cx = 0, cy = 0;
    for (const k of members(s, s.band[p])) if (s.alive[k] && s.age[k] > 12 * YEAR && Math.abs(s.x[k] - s.x[p]) < 3 && Math.abs(s.y[k] - s.y[p]) < 3) { company++; cx += s.x[k]; cy += s.y[k]; }
    const c = s.camps[s.bands[s.band[p]]?.camp ?? -1];
    const fire = c && c.left < 0 && c.fire > 0 && Math.hypot(c.x - s.x[p], c.y - s.y[p]) < 4.5;
    if (company >= (eater ? 4 : 3) || (fire && (!eater || (p + j) % 2 === 0))) scare(fauna, j, company ? cx / company : s.x[p], company ? cy / company : s.y[p]);
  }
}

// ── deciding ────────────────────────────────────────────────────────────────

function set(s: Society, i: number, task: number, why: string) {
  if (s.task[i] !== task) {
    if (busyBand === s.band[i] && busyTick === tickNow && s.alive[i]) { busyCnt[s.task[i]]--; busyCnt[task]++; }
    s.task[i] = task; s.taskT[i] = 0; s.target[i] = -1;
  }
  s.why[i] = why;
}

/** How many people are already on a task (to spread the work): counted once per band per tick, kept by set(). */
const busyCnt = new Int32Array(32);
let busyBand = -1, busyTick = -1;
const busy = (s: Society, task: number) => {
  if (busyBand !== s.cur || busyTick !== tickNow) {
    busyCnt.fill(0); busyBand = s.cur; busyTick = tickNow;
    for (const j of members(s, s.cur)) if (member(s, j)) busyCnt[s.task[j]]++;
  }
  return busyCnt[task];
};

function decide(s: Society, w: WorldData, eco: Ecology, fauna: Fauna, i: number, night: boolean, day: number, dp: number, phase: number) {
  const c = s.camps[s.camp];
  const t = s.task[i];
  const adult = s.age[i] > ADULT, child = s.age[i] < 6 * YEAR;
  // at camp: by the hearth, or in their own yard (where people at home stand once there are houses;
  // the store is theirs to eat from there too: without this they walked "home" to the yard and back, starving)
  const yard = c && Math.hypot(c.x - s.x[i], c.y - s.y[i]) < 30 ? familyHouse(s, c, i) : null;
  const atCamp = !!c && (Math.hypot(c.x - s.x[i], c.y - s.y[i]) < 3 || (!!yard && Math.hypot(yard.x - s.x[i], yard.y - s.y[i]) < 3));
  s.stalking[i] = 0;

  if (s.move && s.move.started) {
    if (s.visiting[i] >= 0) { s.visiting[i] = -1; s.visitT[i] = 0; }
    // on the march they eat from what they carry
    if (s.energy[i] < 0.4 && c && c.food > 0.05) { const take = Math.min(c.food, 0.3); c.food -= take; s.energy[i] += take; s.foodEaten += take; }
    if (s.thirst[i] > 0.6 && t !== Task.Drink) { set(s, i, Task.Drink, 'Thirsty on the way'); return; }
    if (t === Task.Drink && s.thirst[i] > 0.05) return;
    // a trek of many days: they stop at dusk and sleep on the trail
    if (s.move.long && night && (s.fatigue[i] > 0.2 || t === Task.Sleep)) { set(s, i, Task.Sleep, 'Sleeping on the trail'); return; }
    if (t !== Task.Flee) set(s, i, Task.Travel, s.move.long ? 'On the long walk to new country' : 'The band is moving camp');
    return;
  }
  if (s.age[i] < 2 * YEAR) { set(s, i, Task.Play, 'A baby, carried by its mother'); return; }

  // danger
  let danger = -1;
  // the desperate (parched, starving) only run from what is right on them: they take the risk
  const desperate = s.thirst[i] > 0.7 || s.energy[i] < 0.2;
  near(fauna, s.x[i], s.y[i], desperate ? 2 : 7, (j, d2) => { if (isDanger(fauna, j, d2)) { danger = j; return true; } });
  // three or more together stand their ground (and the animal usually backs off)
  let company = 0;
  if (danger >= 0) for (const j of members(s, s.cur)) if (j !== i && s.alive[j] && s.age[j] > 12 * YEAR && Math.abs(s.x[j] - s.x[i]) < 4 && Math.abs(s.y[j] - s.y[i]) < 4) company++;
  if (danger >= 0 && company < 2 && t !== Task.Flee && t !== Task.Hunt) {
    s.tx[i] = fauna.x[danger]; s.ty[i] = fauna.y[danger];
    set(s, i, Task.Flee, `${An(SPECIES[fauna.species[danger]].name.toLowerCase())} is close`);
    log(s, i, day, `Saw ${an(SPECIES[fauna.species[danger]].name.toLowerCase())} and ran.`);
    return;
  }
  if (t === Task.Flee && s.taskT[i] < 4) return;

  // real thirst can't wait for morning; far from water, turn back sooner (the walk takes a while)
  const wti = tileOf(w, s.x[i], s.y[i]);
  const farWater = wti >= 0 ? Math.min(40, fauna.waterDist[wti]) * 0.012 : 0;
  if (s.thirst[i] > 0.8 - farWater && t !== Task.Drink) { set(s, i, Task.Drink, 'Very thirsty'); return; }
  if (t === Task.Drink && s.thirst[i] > 0.05) return;

  // eat from the store
  if (s.energy[i] < 0.6 && c && edible(c) > 0.05) {
    if (atCamp) { set(s, i, Task.Eat, 'Hungry'); return; }
    if (s.energy[i] < 0.45 && t !== Task.Return) { set(s, i, Task.Return, 'Hungry, going back to eat'); return; }
  }
  if (t === Task.Eat && s.energy[i] < 0.95 && c && edible(c) > 0) return;

  // sleep
  // a visit is a day trip: home by nightfall, otherwise back to it once fed and watered
  // visitors sleep where night finds them (on the trail or at the host fire), then carry on
  if (s.visiting[i] >= 0) {
    if (day - s.visitDay[i] > 8 || s.energy[i] < 0.25) { endVisit(s, i, day); return; }
    if (night && s.fatigue[i] > 0.25) { set(s, i, Task.Sleep, 'Sleeping out, visiting'); return; }
    if (t === Task.Sleep && (night || s.fatigue[i] > 0.1)) return;
    if (t !== Task.Visit && t !== Task.Eat && t !== Task.Drink) { set(s, i, Task.Visit, `Visiting ${s.bands[s.visiting[i]]?.name}`); return; }
  }
  // a war party: out and back together, sleeping rough, striking at first light
  const war = s.bands[s.band[i]]?.war;
  if (war && war.members.includes(i)) {
    if (night && s.fatigue[i] > 0.25 && !war.struck) { set(s, i, Task.Sleep, 'Sleeping out, on a raid'); return; }
    if (t === Task.Sleep && (night || s.fatigue[i] > 0.1)) return;
    if (s.thirst[i] > 0.5 && t !== Task.Drink) { set(s, i, Task.Drink, 'Thirsty, on a raid'); return; }
    if (t === Task.Drink) return;
    if (!war.struck) { set(s, i, Task.Raid, war.kind === 'conquest' ? (war.siege !== undefined ? `Besieging ${s.bands[war.target]?.name}` : `On campaign against ${s.bands[war.target]?.name}`) : `On a raid against ${s.bands[war.target]?.name}`); return; }
  }
  // scouts: far from home, they sleep where night finds them and drink where they can
  if (s.task[i] === Task.Scout || (adult && scouting(s, i))) {
    if (night && s.fatigue[i] > 0.25) { set(s, i, Task.Sleep, 'Sleeping out, scouting'); return; }
    if (t === Task.Sleep && (night || s.fatigue[i] > 0.1)) return;
    if (s.thirst[i] > 0.5 && t !== Task.Drink) { set(s, i, Task.Drink, 'Thirsty, scouting'); return; }
    if (t === Task.Drink) return;
    if (scouting(s, i)) { set(s, i, Task.Scout, `Scouting the country to the ${s.bands[s.band[i]].party!.dir}`); return; }
    set(s, i, Task.Return, 'Home from scouting');
  }
  // foragers out working keep at it into the dusk; idle hands turn in early
  const working = t === Task.Gather || t === Task.Hunt || t === Task.Fish || t === Task.Wood || t === Task.Scavenge;
  if (night && s.fatigue[i] > (working ? 0.45 : 0.25)) {
    if (!atCamp) { set(s, i, Task.Return, 'Night is falling'); return; }
    set(s, i, Task.Sleep, 'Night'); return;
  }
  if (t === Task.Sleep && (night || s.fatigue[i] > 0.1)) return;

  // thirst
  if (s.thirst[i] > 0.6 - farWater * 0.5 && t !== Task.Drink) { set(s, i, Task.Drink, 'Thirsty'); return; }
  if (t === Task.Drink) return;

  // committed tasks run until they finish
  if (s.task[i] !== Task.Idle && s.task[i] !== Task.Socialize && s.task[i] !== Task.Play && s.task[i] !== Task.Knap && s.task[i] !== Task.Eat && s.task[i] !== Task.Sleep) return;

  if (t === Task.Visit) return;
  if (child) { set(s, i, Task.Play, 'Playing near camp'); return; }
  if (s.grief[i] > 0.5 && s.energy[i] > 0.4) { set(s, i, Task.Socialize, 'Mourning'); return; }
  if (!c) return;

  // the band's needs, weighed
  const people = crowd; // the band's head count, taken this tick in stepBand
  const r = s.rng;
  const options: [number, number, string][] = [];
  const cx = campIx(c), hearth = cx.hearth;
  const fireKnown = knows(bandMaskNow, K.fireMaking);
  if (c.fire > 0 && c.fire < 0.45 && c.wood >= 1 && busy(s, Task.Tend) === 0) options.push([Task.Tend, 0.95, 'The fire is low']);
  // once the band knows how, it is one who knows who kneels at the hearth (not a child fumbling at it)
  if (c.fire === 0 && hearth && hearth.progress >= 1 && busy(s, Task.MakeFire) < (fireKnown ? 1 : 2) && (!fireKnown || knows(s.knows[i], K.fireMaking))) {
    options.push([Task.MakeFire, 0.8 + Math.min(0.3, s.cold[i]), fireKnown ? 'The fire is out; I know how to light it' : 'The fire is out and no one knows how to make it']);
  }
  if (c.wood < 4 && busy(s, Task.Wood) < 3) options.push([Task.Wood, 0.55 + (4 - c.wood) * 0.08, 'Firewood is running low']);
  // meat brought home is roasted at the fire, or (if they know how) dried on the rack for later
  if (c.meat > 0.3 && c.fire > 0 && busy(s, Task.Cook) < 2) options.push([Task.Cook, 0.8 + Math.min(0.3, c.meat * 0.05), 'Meat to roast before it spoils']);
  const rack = cx.rack;
  if (c.meat > 1 && rack && rack.progress >= 1 && busy(s, Task.Dry) < 2) options.push([Task.Dry, 0.75 + (phase > 0.45 && phase < 0.8 ? 0.2 : 0), 'Drying meat for the lean months']);
  const unbuilt = cx.unbuilt;
  if (unbuilt && busy(s, Task.Build) < 4) options.push([Task.Build, 0.7, 'The camp is still being made']);
  // four days of food; in autumn they lay in stores for the lean winter
  const autumn = phase > 0.45 && phase < 0.8;
  const need = people * 0.1 * (autumn ? 10 : 4);
  if (adult && c.food < need) {
    const urgency = 0.5 + 0.45 * (1 - c.food / need);
    const carcass = nearestCarcass(fauna, c.x, c.y, 16);
    if (carcass >= 0 && fauna.meat[carcass] > 4 && busy(s, Task.Scavenge) < 2) options.push([Task.Scavenge, urgency + 0.1, 'Meat left by a kill nearby']);
    // when the land is bare (winter, snow, dry season) the band lives on meat
    const bare = clamp01(1 - s.forage / 0.15);
    options.push([Task.Hunt, urgency * (0.5 + s.hunterPref[i] + bare * 0.6), bare > 0.5 ? 'Nothing to gather; hunting' : 'The food store is low']);
    if (knows(s.knows[i], K.fishing)) options.push([Task.Fish, urgency * 0.95, 'The food store is low; there is water with fish']);
    options.push([Task.Gather, urgency * (1.3 - s.hunterPref[i] * 0.6) * (1 - bare * 0.6), 'The food store is low']);
  } else if (!adult) {
    options.push([Task.Gather, 0.45, 'Helping gather near camp']);
  }
  // keen hunters go after game most days whatever the store holds: meat is prized and shared
  if (adult && !night && dp > 0.16 && dp < 0.68 && s.hunterPref[i] > 0.45 && busy(s, Task.Hunt) < 4) options.push([Task.Hunt, 0.3 + s.hunterPref[i] * 0.35, 'Out after game']);
  // summer and autumn: hunters go out for hides as well as meat (tents, winter clothes)
  if (adult && c.hides < 6 && phase > 0.2 && phase < 0.75 && dp > 0.16 && dp < 0.7 && busy(s, Task.Hunt) < 2) options.push([Task.Hunt, 0.25 + s.hunterPref[i] * 0.45, 'Hunting for hides']);
  if (adult && !night && dp < 0.78) options.push([Task.Knap, 0.25 + r() * 0.15, 'Making stone tools']);
  if (s.craft[i] && adult && !night && dp > 0.16 && dp < 0.78) options.push([Task.Knap, 0.85, CRAFT_WHY[s.craft[i]]]); // the specialist's day: at the forge, the kiln, the temple, the market
  if (dp > 0.8 || dp < 0.16) options.push([Task.Socialize, 0.45, 'Evening at the fire']);
  options.push([Task.Idle, 0.2, 'Resting']);
  options.sort((a, b) => b[1] + r() * 0.08 - a[1]);
  const [task, , why] = options[0];
  set(s, i, task, why);
  if (task === Task.Build) s.target[i] = c.structures.findIndex(needsWork);
  if (task === Task.Scavenge) s.target[i] = nearestCarcass(fauna, c.x, c.y, 16);
  if (task === Task.Hunt) {
    // big game is a group effort: ask the free hunters in camp to come along (EARLY-LIFE §1, §3)
    const free: number[] = [];
    for (const k of members(s, s.cur)) {
      if (k === i || !member(s, k) || s.age[k] < ADULT || s.age[k] > 55 * YEAR || s.pregnant[k] > 0) continue;
      const tk = s.task[k];
      if (tk !== Task.Idle && tk !== Task.Knap && tk !== Task.Socialize) continue;
      if (Math.hypot(s.x[k] - s.x[i], s.y[k] - s.y[i]) > 6 || s.energy[k] < 0.4) continue;
      free.push(k);
    }
    free.sort((a, b) => s.hunterPref[b] - s.hunterPref[a]);
    // a man-eater about: the hunters go after it first, with spears, together
    const bm = s.bands[s.cur];
    if (bm.maneater !== undefined) {
      let j = -1;
      for (let k = 0; k < fauna.n; k++) if (fauna.alive[k] && fauna.uid[k] === bm.maneater) { j = k; break; }
      if (j < 0) bm.maneater = undefined; // it died, or left the island's living
      // they can only go for it on ground they can stand on (not a crocodile out in the river)
      else if (Math.hypot(fauna.x[j] - c.x, fauna.y[j] - c.y) < 30 && knows(s.knows[i], K.spear) && personWalkable(w, fauna.x[j], fauna.y[j], s.knows[i])) {
        const party = [i, ...free.filter((k) => knows(s.knows[k], K.spear)).slice(0, 4)];
        if (party.length >= 3) {
          const name = SPECIES[fauna.species[j]].name.toLowerCase();
          for (const k of party) { set(s, k, Task.Hunt, `Hunting the man-eating ${name}`); s.target[k] = j; log(s, k, day, `Went after the man-eating ${name}.`); }
          if (!recentEvent(s, s.cur, day, 20, 'went after the man-eating', name)) event(s, day, `${party.map((k) => s.name[k]).join(', ')} took spears and went after the man-eating ${name}.`);
          return;
        }
      }
    }
    const party = [i, ...free.filter((k) => s.hunterPref[k] > 0.3).slice(0, 3)];
    let prey = party.length > 1 ? findPrey(s, w, fauna, i, party.length) : -1;
    if (prey >= 0 && SPECIES[fauna.species[prey]].mass * (fauna.age[prey] < SPECIES[fauna.species[prey]].maturity ? 0.3 : 1) < 40) prey = -1; // not worth a party
    if (prey >= 0) {
      const name = SPECIES[fauna.species[prey]].name.toLowerCase();
      for (const k of party) { set(s, k, Task.Hunt, `Hunting ${name} with others`); s.target[k] = prey; }
      const names = party.map((k) => s.name[k]);
      // the kill is the news; the setting off only for big game (a day the band waits on)
      if (SPECIES[fauna.species[prey]].mass >= 300 && first(s, `hunt${s.cur}:${fauna.species[prey]}`)) event(s, day, `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} set off after ${an(name)}.`);
      for (const k of party) log(s, k, day, `Went after ${an(name)} with ${names.filter((n) => n !== s.name[k]).join(', ')}.`);
    } else {
      prey = findPrey(s, w, fauna, i);
      if (prey < 0) { set(s, i, Task.Gather, 'No game about; gathering instead'); pickSpot(s, w, eco, i, Task.Gather); }
      else { s.target[i] = prey; log(s, i, day, `Went hunting ${SPECIES[fauna.species[prey]].name.toLowerCase()}.`); }
    }
  }
  if (task === Task.Gather || task === Task.Wood) pickSpot(s, w, eco, i, task);
  if (task === Task.Fish && !pickFishSpot(s, w, eco, i)) { set(s, i, Task.Gather, 'No fishing water near; gathering instead'); pickSpot(s, w, eco, i, Task.Gather); }
}

/** Game a person can take: animals that fear people, small enough (or young). */
function findPrey(s: Society, w: WorldData, fauna: Fauna, i: number, party = 1): number {
  let best = -1, bestScore = 0;
  // a party ranges further and can take bigger game (a lone hunter sticks to what one spear can kill)
  const maxMass = 90 * Math.pow(party, 0.8), range = party > 1 ? 20 : 12;
  const taboo = faithOf(s, s.bands[s.band[i]])?.taboo ?? -1; // the beast their spirits forbid
  near(fauna, s.x[i], s.y[i], range, (j, d2) => {
    if (fauna.species[j] === taboo) return;
    const sp = SPECIES[fauna.species[j]];
    if (sp.prey.length > 0 && sp.mass >= 25) return;
    const young = fauna.age[j] < sp.maturity;
    const mass = sp.mass * (young ? 0.3 : 1);
    if (mass > maxMass || !personWalkable(w, fauna.x[j], fauna.y[j])) return;
    const score = Math.min(mass, 60 * party) / (4 + Math.sqrt(d2)) * (1 - sp.defense * 0.6);
    if (score > bestScore) { bestScore = score; best = j; }
  });
  return best;
}

function pickSpot(s: Society, w: WorldData, eco: Ecology, i: number, task: number, fromHere = false) {
  const c = s.camps[s.camp];
  const r = s.rng;
  let best = -1, bx = c.x, by = c.y;
  // days are short: foragers work close to camp and the band moves on when it's worked out;
  // a picked-clean patch means moving a few steps on, not walking back out from camp
  const range = s.age[i] < ADULT ? 3 : 5;
  const ox = fromHere ? s.x[i] : c.x, oy = fromHere ? s.y[i] : c.y;
  for (let k = 0; k < 10; k++) {
    const a = r() * Math.PI * 2, d = fromHere ? 0.7 + r() * 2.5 : 1.5 + r() * range;
    const x = ox + Math.cos(a) * d, y = oy + Math.sin(a) * d;
    if (fromHere && Math.hypot(x - c.x, y - c.y) > range + 3) continue;
    const ti = tileOf(w, x, y);
    if (ti < 0 || isWater(w.biome[ti]) || !reachable(w, c.x, c.y, x, y, s.knows[i])) continue;
    const v = task === Task.Wood ? eco.trees[ti] + eco.shrub[ti] * 0.5 : eco.berries[ti] * 3 + eco.shrub[ti] * 0.8 + eco.grass[ti] * 0.9;
    const score = v - d * 0.01;
    if (score > best) { best = score; bx = x; by = y; }
  }
  // the near woods cut back: wood is fetched from further off (a long walk with a load)
  if (task === Task.Wood && !fromHere && best < 0.12 && s.age[i] >= ADULT) for (let k = 0; k < 12; k++) {
    const a = r() * Math.PI * 2, d = 5 + r() * 7;
    const x = c.x + Math.cos(a) * d, y = c.y + Math.sin(a) * d;
    const ti = tileOf(w, x, y);
    if (ti < 0 || isWater(w.biome[ti]) || !reachable(w, c.x, c.y, x, y, s.knows[i])) continue;
    const score = eco.trees[ti] + eco.shrub[ti] * 0.5 - d * 0.01;
    if (score > best + 0.15) { best = score; bx = x; by = y; }
  }
  s.tx[i] = bx; s.ty[i] = by;
}

/**
 * A fishing spot near camp: a riverbank, a lake or sea shore, or out on a frozen lake.
 * target = the water tile fished; (tx, ty) = where to stand.
 */
function pickFishSpot(s: Society, w: WorldData, eco: Ecology, i: number): boolean {
  const c = s.camps[s.camp];
  const r = s.rng;
  let best = 0.05, bt = -1, bx = 0, by = 0;
  for (let k = 0; k < 40; k++) {
    const a = r() * Math.PI * 2, d = 1 + r() * 8;
    const x = Math.floor(c.x + Math.cos(a) * d), y = Math.floor(c.y + Math.sin(a) * d);
    if (x < 1 || y < 1 || x >= w.width - 1 || y >= w.height - 1) continue;
    const ti = y * w.width + x;
    const frozen = isFrozen(w, ti, seasonNow);
    // stand here and fish this tile (river under foot), or a neighbouring water tile
    for (const ft of [ti, ti - 1, ti + 1, ti - w.width, ti + w.width]) {
      if (eco.capF[ft] <= 0) continue;
      const fz = isFrozen(w, ft, seasonNow);
      if ((!personWalkable(w, x + 0.5, y + 0.5) && !frozen) || !reachable(w, c.x, c.y, x + 0.5, y + 0.5, s.knows[i])) continue;
      const v = eco.fish[ft] * (fz ? 0.6 : 1) - d * 0.004;
      if (v > best) { best = v; bt = ft; bx = x + 0.5; by = y + 0.5; }
    }
  }
  // with a canoe: out on open water, where the fish have not been taken from the bank
  if (s.knows2[i] & K2.canoe) for (let k = 0; k < 30; k++) {
    const a = r() * Math.PI * 2, d = 2 + r() * 9;
    const x = Math.floor(c.x + Math.cos(a) * d), y = Math.floor(c.y + Math.sin(a) * d);
    if (x < 1 || y < 1 || x >= w.width - 1 || y >= w.height - 1) continue;
    const ft = y * w.width + x;
    if (!boatWater(w, x + 0.5, y + 0.5) || eco.fish[ft] <= best) continue;
    // the way out: over walkable ground, then water
    let ok = true;
    const n = Math.ceil(d / 0.5);
    for (let q = 1; q <= n && ok; q++) { const px = c.x + ((x + 0.5 - c.x) * q) / n, py = c.y + ((y + 0.5 - c.y) * q) / n; ok = personWalkable(w, px, py, s.knows[i]) || boatWater(w, px, py); }
    if (!ok) continue;
    const v = eco.fish[ft] - d * 0.004;
    if (v > best) { best = v; bt = ft; bx = x + 0.5; by = y + 0.5; }
  }
  if (bt < 0) return false;
  s.target[i] = bt; s.tx[i] = bx; s.ty[i] = by;
  return true;
}

// ── settling down ───────────────────────────────────────────────────────────
// The Mesolithic turn, slowly and only where it pays: a band that has learned to dig pit houses
// makes its winter camp a base, comes back to it every winter, and round it the rest follows —
// dogs from the wolves that hang about the midden, pots from the river clay by the hearth, stands
// of roots and seed tended near home. Each step needs the ones before it and some years of luck.

function settlingDown(s: Society, w: WorldData, fauna: Fauna, day: number, phase: number) {
  const c = s.camps[s.camp];
  if (!c || s.move || c.left >= 0) return;
  const stayed = day - c.founded;
  let mask = 0, adults: number[] = [];
  for (const i of members(s, s.cur)) if (member(s, i)) { mask |= s.knows[i]; if (s.age[i] >= ADULT) adults.push(i); }
  if (!adults.length) return;
  const r = s.rng;
  const who = adults[Math.floor(r() * adults.length)];
  const winter = phase > 0.7 || phase < 0.05;
  // pit houses: worked out over a long winter stay by people who dig and build
  // (or, where they have stopped moving, a round hut half sunk in the ground to last: any season)
  const stayingHere = c.base && stayed >= 6;
  if (!knows(mask, K.pitHouse) && (winter || stayingHere) && stayed >= 6 && c.shelter === 0 && knows(mask, K.diggingStick) && knows(mask, K.hideTent) && knows(mask, K.caching) && r() < s.pace / (stayingHere && !winter ? 40 : 120)) {
    learn(s, who, K.pitHouse, day, winter ? 'dug the floor of a hut down into the earth and roofed it with turf: warm all winter' : 'dug the floor of a round hut into the earth and walled it with stones and brush: a house that stays when they do');
    mask |= K.pitHouse;
  }
  // a winter camp of a band that knows pit houses becomes its base (if food is not short)
  if (!c.base && knows(mask, K.pitHouse) && c.shelter === 0 && phase > 0.6 && phase < 0.9 && stayed >= 3 && c.food + c.dried >= adults.length * 0.4 && !oldBase(s, c.x, c.y, 60)) {
    c.base = true;
    event(s, day, 'They chose this place for their winter home and began to dig pit houses.');
  }
  // the other way to stop moving: in rich country no one needs to dig in for the winter, but where
  // the fish run and the nuts and roots never fail, a place they keep coming back to becomes home
  // (the Natufians, the Jomon, the salmon rivers): a remembered place, visited again and again,
  // still rich, with food put by
  if (!c.base && stayed >= 5 && s.forage > 0.45 && c.food + c.dried >= adults.length * 1 && !oldBase(s, c.x, c.y, 60) && !s.camps.some((o) => o !== c && o.base && o.band === s.cur && (o.left < 0 || day - o.left < 2 * DAYS_PER_YEAR))) {
    const p = s.places.find((q) => Math.hypot(q.x - c.x, q.y - c.y) < 5 && q.visits >= 4);
    if (p && r() < s.pace / 30) {
      c.base = true;
      event(s, day, first(s, `home:${s.cur}`) ? 'They kept coming back to this place, where the food never failed; now they stay: their first home.' : 'They kept coming back to this place, where the food never failed, and made it their home.');
    }
  }
  // dogs: wolves scavenge round a camp with a midden; one day a pup is raised by the fire
  if (!knows(mask, K.dogs) && stayed >= 6 && s.marks.some((m) => m.kind === 'midden' && Math.hypot(m.x - c.x, m.y - c.y) < 25)) {
    let wolf = false;
    near(fauna, c.x, c.y, 25, (k) => { if (SPECIES[fauna.species[k]].key === 'wolf') { wolf = true; return true; } });
    if (wolf && r() < s.pace / 120) learn(s, who, K.dogs, day, 'raised a wolf pup found near the midden; it stayed, and others followed');
  }
  // pottery: by the hearth of a base camp with river clay close by
  if (!knows(mask, K.pottery) && c.base && (knows(mask, K.cookingRoots) || knows(mask, K.grinding)) && stayed >= 8 && r() < s.pace / 80) {
    let clay = false;
    for (let dy = -4; dy <= 4 && !clay; dy++) for (let dx = -4; dx <= 4; dx++) { const t = tileOf(w, c.x + dx, c.y + dy); if (t >= 0 && w.river[t]) { clay = true; break; } }
    if (clay) learn(s, who, K.pottery, day, 'shaped river clay into a pot and fired it hard in the hearth');
  }
  // sowing: at a home lived in the year round, with pots for the seed and stands already tended
  if (!knows(mask, K.sowing) && c.base && knows(mask, K.tending) && knows(mask, K.pottery) && stayed >= 12 && r() < s.pace / 60) {
    learn(s, who, K.sowing, day, 'kept back the fattest seed heads and sowed them in worked ground by the camp');
    mask |= K.sowing;
  }
  if (knows(mask, K.sowing) && c.base && ecoRef) fields(s, w, ecoRef, c, adults.length, day, phase);
  // ── the hamlet era ──
  let mask2 = 0;
  for (const i of members(s, s.cur)) if (member(s, i)) mask2 |= s.knows2[i];
  const hasFields = c.structures.some((t) => t.kind === 'field');
  // houses: a home lived in the year round, with fields and pots
  if (!(mask2 & K2.houses) && c.base && hasFields && knows(mask, K.pottery) && stayed >= DAYS_PER_YEAR && r() < s.pace / 80) {
    learn2(s, who, K2.houses, day, 'wove hazel walls between posts and daubed them with clay and dung under a thatched roof: a house to last a lifetime');
    mask2 |= K2.houses;
  }
  // a granary: after a big harvest with nowhere dry to keep it
  if (!(mask2 & K2.granary) && mask2 & K2.houses && c.food + c.dried > adults.length * 3 && phase > 0.55 && phase < 0.9 && r() < 1 / 25) {
    learn2(s, who, K2.granary, day, 'raised a store on posts, out of the damp and out of reach of mice');
    mask2 |= K2.granary;
  }
  if (mask2 & K2.granary && c.base && !c.structures.some((t) => t.kind === 'granary')) {
    const p = siteNear(s, w, c, 2.5, 4.5, 2);
    if (p) c.structures.push({ kind: 'granary', x: p.x, y: p.y, progress: 0, angle: 0 });
  }
  if (c.herd && ecoRef) {
    if (!c.structures.some((t) => t.kind === 'pen') && c.base) {
      const p = siteNear(s, w, c, 4, 7, 2.6);
      if (p) c.structures.push({ kind: 'pen', x: p.x, y: p.y, progress: 0, angle: 0 });
    }
    herdDaily(s, w, ecoRef, fauna, c, adults.length, day, phase, mask, mask2);
  }
  villageLife(s, w, c, s.bands[s.cur], mask2, who, day);
  villageEra(s, w, fauna, c, s.bands[s.cur], mask, mask2, adults.length, who, day, phase, stayed);
  if (!(mask2 & K2.milking) && c.herd && c.herd.n >= 4 && knows(mask, K.pottery) && r() < s.pace / 120) {
    learn2(s, who, K2.milking, day, `drew milk from the penned ${HERD_NAMES[SPECIES[c.herd.species].key] ?? 'beasts'} and kept it in a pot`);
  }
  // tending: people who come back to the same home learn to look after the plants round it
  if (!knows(mask, K.tending) && c.base && knows(mask, K.diggingStick) && knows(mask, K.grinding) && r() < s.pace / 80) {
    learn(s, who, K.tending, day, 'cleared round a good stand of roots and replanted the small ones for next year');
  }
}

/** Fields are sown in spring (the work is a Build job), grow through the summer with the rain,
 *  and are brought in at the end of summer into the camp store. Then they lie as stubble. */
const sowingTime = (phase: number) => phase > 0.02 && phase < 0.3;
function needsWork(st: Structure): boolean {
  if (st.kind === 'knap' || st.progress >= 1) return false;
  return st.kind !== 'field' || (sowingTime(phaseNow) && !st.fallow);
}

function fields(s: Society, w: WorldData, eco: Ecology, c: Camp, adults: number, day: number, phase: number) {
  const mine = c.structures.filter((t) => t.kind === 'field');
  const b = s.bands[s.cur];
  // in spring, clear one more plot if there are hands for it (about one per three adults)
  // more plots when the wild food round a long-lived home has been stripped; fields resting
  // under weeds don't count, so a tired field is replaced by new ground (up to half as many again)
  const ard = bandKnows2(s, K2.ard) && (!!c.herd || !!c.oxen);
  const want = Math.min((s.forage < 0.5 ? 10 : 6) + (ard ? 4 : 0) + (bt(b, 'terraces') ? 4 : 0), Math.ceil(adults / (s.forage < 0.5 || ard ? 2 : 3)));
  const working = mine.filter((t) => !t.fallow).length;
  if (sowingTime(phase) && working < want && mine.length < want * 1.5 && !mine.some((t) => t.progress < 1 && !t.fallow)) {
    const r = s.rng;
    let bx = 0, by = 0, bestF = -1;
    for (let k = 0; k < 30; k++) {
      const a = r() * Math.PI * 2, d = 4.5 + r() * 5;
      const x = c.x + Math.cos(a) * d, y = c.y + Math.sin(a) * d;
      const t = tileOf(w, x, y);
      if (t < 0 || !dryGround(w, x, y, 0) || !dryGround(w, x + 1.4, y + 1, 0) || !dryGround(w, x - 1.4, y - 1, 0) || w.terrain[t] >= 2 || eco.trees[t] > 0.5) continue;
      if (c.structures.some((o) => Math.hypot(o.x - x, o.y - y) < (o.kind === 'field' ? 3.4 : 2.4))) continue;
      if (s.marks.some((m) => m.kind === 'grave' && Math.abs(m.x - x) < 2.2 && Math.abs(m.y - y) < 1.8)) continue;
      if (!reachable(w, c.x, c.y, x, y, START_KNOWLEDGE)) continue;
      // silted flood ground is the best soil there is (and worth the risk); then damp ground
      const score = 1 + eco.silt[t] * 2 + (w.floodplain[t] / 255) * 0.6 + eco.soil[t] * 0.5 - eco.flood[t] * 3 - d * 0.05;
      if (score > bestF) { bestF = score; bx = x; by = y; }
    }
    if (bestF > 0) c.structures.push({ kind: 'field', x: bx, y: by, progress: 0, angle: 0, grow: 0 });
  }
  // the year's weather: a drought (the slow anomaly well below normal) and the cold of the age
  const year = Math.floor(day / DAYS_PER_YEAR), wet = eco.wet ?? 0;
  const dryHarm = (Math.max(0, -0.35 - wet) / 0.55) * (bt(b, 'irrigation') ? 0.2 : 1);
  const coldHarm = Math.max(0, -coldNow - 0.005) * 4;
  // the soil: each crop takes some of it; dung from the herd and oxen, and crops grown in turn
  // (rotation), take less; flood silt gives some back
  const dung = (c.herd?.n ?? 0) >= 4 || !!c.oxen;
  const tire = 0.07 * (bt(b, 'rotation') ? 0.45 : 1) * (dung ? 0.65 : 1);
  // fields cleared together tire together: only a third of them rest in any year (staggered)
  let resting = mine.filter((t) => t.fallow).length;
  for (const f of mine) {
    if (f.fallow) {
      // weeds, grazing beasts and their dung bring a rested field back in a year or two
      f.fert = Math.min(1, (f.fert ?? 1) + (0.45 / DAYS_PER_YEAR) * (dung ? 1.4 : 1));
      if (f.fert >= 0.85 && !sowingTime(phase)) f.fallow = false; // sown again next spring
      continue;
    }
    if (f.progress < 1) continue;
    const t = tileOf(w, f.x, f.y);
    const water = t >= 0 ? eco.soil[t] : 0.4;
    // grows from sowing to late summer; dry soil grows less
    if (phase < 0.6 && (f.grow ?? 0) < 1) f.grow = Math.min(1, (f.grow ?? 0) + (1 / (DAYS_PER_YEAR * 0.38)) * (0.35 + Math.min(1, water * 1.6) * 0.65));
    // the year's weather takes its share through the growing season: a drought (high dry ground
    // worst; water led onto the fields saves them), the short summers of a cold age
    if (phase > 0.1 && phase < 0.55) f.lost = Math.min(1, (f.lost ?? 0) + (dryHarm * (water < 0.5 ? 1 : 0.45) + coldHarm) / (DAYS_PER_YEAR * 0.45));
    // the harvest: late summer into autumn, a few days' work for the camp
    if (phase >= 0.58 && phase < 0.85 && (f.grow ?? 0) > 0.3) {
      const crop = 14 * (f.grow ?? 0) * (1 + (t >= 0 ? eco.silt[t] : 0) * 0.6) * (ard ? 1.4 : 1) * (bt(s.bands[s.cur], 'irrigation') ? 1 + Math.max(0, 0.5 - water) : 1) * (1 + 0.04 * Math.min(bt(s.bands[s.cur], 'manufactory') ? 10 : bt(s.bands[s.cur], 'guild') ? 6 : 3, s.bands[s.cur]?.crafts?.[CRAFT.smith] ?? 0)) * (bt(s.bands[s.cur], 'iron') ? 1.1 : 1) * (bt(s.bands[s.cur], 'mill') || bt(s.bands[s.cur], 'windmill') ? 1.1 : 1) * (bt(s.bands[s.cur], 'heavyPlough') ? 1.15 : 1) * (bt(s.bands[s.cur], 'rotation') ? 1.1 : 1) * (bt(s.bands[s.cur], 'enclosure') ? 1.12 : 1); // metal sickles and hoes; iron ploughshares; flour from the mill; the heavy clay turned; rested fields
      const fert = f.fert ?? 1, salt = f.salt ?? 0;
      const full = crop * (0.5 + 0.6 * fert) * (1 - salt); // fresh ground a little above the old flat yield, worn ground well below
      // what spoiled it this year: frost, blight, a summer that never came, rain at the harvest
      const harm = yearHarm(w, c, year, wet, water);
      if (!c.crop || c.crop.y !== year) c.crop = { y: year, got: 0, full: 0, why: harm.why || (dryHarm > 0.25 ? 'dry' : coldHarm > 0.08 ? 'cold' : '') };
      const lost = 1 - (1 - Math.min(0.9, f.lost ?? 0)) * (1 - harm.loss);
      const got = full * (1 - lost);
      c.crop.got += got; c.crop.full += full;
      c.food += got;
      s.foodIn += got;
      // on a hillside the rain washes the worked soil away, unless it is held up in terraces
      const wash = t >= 0 && w.terrain[t] >= 1 && !bt(b, 'terraces') ? tire * 0.8 : 0;
      if (wash && first(s, `wash:${s.cur}`)) event(s, day, 'The rains wash the soil off the hillside fields; each year they give a little less.');
      f.fert = Math.max(0, Math.min(1, fert - tire - wash + (t >= 0 ? eco.silt[t] : 0) * 0.25));
      // water led onto dry land leaves its salt behind, crop after crop
      if (bt(b, 'irrigation') && water < 0.35) f.salt = salt + 0.006 * (0.35 - water) / 0.35;
      if ((f.salt ?? 0) > 0.6) {
        c.structures.splice(c.structures.indexOf(f), 1);
        event(s, day, 'One of the old irrigated fields has turned white with salt; nothing will grow there now, and it is left bare.');
        continue;
      }
      // a worn field rests a year under weeds, unless the band is too hungry to spare it
      if (f.fert < 0.4 && working > 1 && resting < Math.max(1, Math.floor(mine.length / 3)) && (c.food + c.dried) / Math.max(1, adults) > 2) {
        f.fallow = true; resting++;
        if (first(s, `fallow:${s.cur}`)) event(s, day, 'The oldest field gave a thin crop; they will leave it to rest under the weeds and clear fresh ground.');
      }
      if (first(s, 'harvest')) event(s, day, 'The first harvest is brought in from the fields: seed enough to eat and to sow again.');
      if ((f.grow ?? 0) > 0.75 && lost < 0.3) for (const i of members(s, s.cur)) if (member(s, i) && s.age[i] >= ADULT) glad(s, i, GLAD.harvest, 5); // a full field
      f.grow = 0; f.progress = 0; f.lost = 0; // stubble until spring
    } else if (phase >= 0.85 && f.progress >= 1 && (f.grow ?? 0) <= 0.3) { f.progress = 0; f.grow = 0; f.lost = 0; }
  }
  // the harvest in: a failed one goes into the chronicle, and the band remembers the lean year
  const cr = c.crop;
  if (phase >= 0.85 && cr && cr.y === year && !cr.told && cr.full > 0) {
    cr.told = true;
    const share = cr.got / cr.full;
    if (share < 0.55) {
      b.lean = year;
      event(s, day, `${CROP_WHY[cr.why] ?? 'The harvest was a poor one.'} ${share < 0.3 ? 'Hardly a third of a crop was brought in.' : 'Half a crop or less was brought in.'}`);
    }
  }
  // in the hungry months after a failed harvest, the seed grain is eaten: it saves lives now, and
  // half the fields lie unsown next spring
  const n = Math.max(1, bandSize(s, s.cur));
  if ((phase > 0.88 || phase < 0.06) && b.lean !== undefined && year - b.lean <= 1 && (b.seedEaten ?? -1) < b.lean && (c.food + c.dried + c.meat) / n < 0.25 && working >= 2) {
    b.seedEaten = b.lean;
    const idle = mine.filter((t) => !t.fallow).slice(0, Math.floor(working / 2));
    for (const f of idle) { f.fallow = true; f.fert = Math.min(f.fert ?? 1, 0.45); f.progress = 0; f.grow = 0; }
    c.food += working * 2.5;
    event(s, day, 'With nothing left in the store, they ate the seed grain. It will see them to spring, but half the fields will lie unsown.');
  }
}

/** What spoiled a harvest, for the chronicle. */
const CROP_WHY: Record<string, string> = {
  dim: 'A haze dimmed the sun all year and the summer never came; the grain stood green and never ripened.',
  frost: 'A late frost blackened the young grain.',
  blight: 'A blight ran through the grain, black and stinking; little of it was worth bringing in.',
  wet: 'It rained through the harvest; the grain sprouted and rotted in the sheaves.',
  dry: 'The rains failed and the grain withered in the fields.',
  cold: 'Another cold summer: the grain was thin and late.',
};
/** The harm a year does a home's harvest beyond drought and cold through the summer: a year
 *  without a summer, a late frost (far likelier in a cold age), blight (likelier in a wet year),
 *  rain at the harvest. The same for every field of a home in a year (hashed, no rng drawn). */
function yearHarm(w: WorldData, c: Camp, year: number, wet: number, water: number): { loss: number; why: string } {
  const seed = hashSeed(w.seed);
  if (dimYear(w.seed, year)) return { loss: 0.8, why: 'dim' };
  if (hash2(c.id, year, seed ^ 0xf205) < 0.02 + Math.max(0, -coldNow - 0.01) * 6) return { loss: 0.5, why: 'frost' };
  if (hash2(c.id, year, seed ^ 0xb119) < 0.015 + (wet > 0.3 ? 0.035 : 0)) return { loss: 0.55, why: 'blight' };
  if (wet > 0.45 && water > 0.85) return { loss: 0.3, why: 'wet' };
  return { loss: 0, why: '' };
}

/** The river over its banks: a flooded camp loses what it can't lift clear; flooded fields lose crop. */
function floodCheck(s: Society, w: WorldData, day: number) {
  const c = s.camps[s.camp], eco = ecoRef;
  if (!c || !eco || c.left >= 0) return;
  const here = tileOf(w, c.x, c.y);
  const fl = here >= 0 ? eco.flood[here] : 0;
  if (fl > 0.3 && c.food + c.dried + c.meat > 0 && !s.move) {
    c.food *= 0.5; c.dried *= 0.6; c.meat = 0;
    if (fl > 0.6) { c.fire *= 0.5; for (const t of c.structures) if ((t.kind === 'pithouse' || t.kind === 'house') && t.progress >= 1) t.progress = t.kind === 'house' ? 0.85 : 0.7; }
    event(s, day, fl > 0.6 ? 'The river burst its banks in the night and the camp stood in water: food spoiled, roofs slumped.' : 'The river came up into the camp: the stores got wet and half of them spoiled.');
    if (first(s, `flood:${s.cur}`)) for (const i of members(s, s.cur)) if (member(s, i)) log(s, i, day, 'The river flooded our camp. We will not sleep on low ground by it again.');
    s.floodWary.add(s.cur);
  }
  for (const f of c.structures) {
    if (f.kind !== 'field' || f.progress < 1 || (f.grow ?? 0) < 0.05) continue;
    const t = tileOf(w, f.x, f.y);
    if (t >= 0 && eco.flood[t] > 0.5) {
      f.grow = (f.grow ?? 0) * 0.5;
      if (first(s, `fieldflood:${s.cur}:${Math.floor(day / DAYS_PER_YEAR)}`)) event(s, day, 'Flood water lay over the fields; much of the young crop was lost, though the silt will feed next year\'s.');
    }
  }
}

// ── the hamlet era: houses, granaries, herds (docs/SETTLEMENTS.md era 2) ───────

/** Species whose young can be raised by people and kept: goats, pigs, herded reindeer, cattle. */
const TAMEABLE = new Set(['goat', 'boar', 'reindeer', 'bison']);
export const HERD_NAMES: Record<string, string> = { goat: 'goats', boar: 'pigs', reindeer: 'reindeer', bison: 'cattle' };

/** A free spot round the camp for a building (r tiles out, clear of others by `gap`), or null. */
function siteNear(s: Society, w: WorldData, c: Camp, r0: number, r1: number, gap: number, ok?: (t: number) => boolean, pref?: (x: number, y: number, t: number) => number): { x: number; y: number } | null {
  const r = s.rng;
  let best: { x: number; y: number } | null = null, bv = -Infinity;
  for (let k = 0; k < 40; k++) {
    const a = r() * Math.PI * 2, d = r0 + r() * (r1 - r0);
    const x = c.x + Math.cos(a) * d, y = c.y + Math.sin(a) * d;
    const t = tileOf(w, x, y);
    if (t < 0 || !dryGround(w, x, y, ok ? 0 : 1) || w.terrain[t] >= 2 || (ok && !ok(t))) continue; // a building's footprint on dry ground (not astride a stream), unless it is meant to be by the water (a mill, a harbour)
    if (c.structures.some((o) => Math.hypot(o.x - x, o.y - y) < (o.kind === 'field' ? 3.2 : gap))) continue;
    if (s.marks.some((m) => m.kind === 'grave' && Math.hypot(m.x - x, m.y - y) < 2)) continue;
    if (!reachable(w, c.x, c.y, x, y, START_KNOWLEDGE)) continue;
    if (!pref) return { x, y };
    const v = pref(x, y, t);
    if (v > bv) { bv = v; best = { x, y }; }
  }
  return best;
}

/**
 * Where each kind of building would rather stand (docs/PROGRESSION.md §7, track 2): quarters grow out
 * of these. Kilns and forges downwind of the houses (the smoke); the market where the most-walked
 * paths meet; the temple on the old shrine; the castle on the highest ground near; the monastery
 * away from the market's noise; the shrine by the ancestors' stone. Others take the first good spot.
 */
function quarter(s: Society, w: WorldData, c: Camp, k: StructureKind): ((x: number, y: number, t: number) => number) | undefined {
  const near = (kinds: StructureKind[]) => c.structures.find((o) => kinds.includes(o.kind) && o.progress >= 1);
  switch (k) {
    case 'kiln': case 'smithy': {
      const wx = Math.cos(w.windAngle), wy = Math.sin(w.windAngle);
      return (x, y) => { const d = Math.hypot(x - c.x, y - c.y) || 1; return ((x - c.x) * wx + (y - c.y) * wy) / d; };
    }
    case 'market':
      return (x, y) => {
        let v = 0;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const t = tileOf(w, x + dx, y + dy); if (t >= 0) v += s.path[t]; }
        return v - Math.hypot(x - c.x, y - c.y) * 0.05;
      };
    case 'temple': {
      const sh = near(['shrine']);
      return sh ? (x, y) => -Math.hypot(x - sh.x, y - sh.y) : undefined;
    }
    case 'castle': return (_x, _y, t) => w.elevation[t];
    case 'monastery': {
      const m = near(['market']);
      return m ? (x, y) => Math.hypot(x - m.x, y - m.y) : undefined;
    }
    case 'shrine': {
      const st = s.marks.find((m) => m.kind === 'stone' && Math.hypot(m.x - c.x, m.y - c.y) < 20);
      return st ? (x, y) => -Math.hypot(x - st.x, y - st.y) : undefined;
    }
    default: return undefined;
  }
}

/** A hunter has killed a beast whose young are near: at a settled home they may bring one back. */
function tameYoung(s: Society, i: number, species: number, day: number) {
  const c = s.camps[s.camp];
  const sp = SPECIES[species];
  if (!c || !c.base || !TAMEABLE.has(sp.key)) return;
  const herding = (bandMask2Now & K2.herding) !== 0;
  if (c.herd && c.herd.species !== species) {
    // one kind of herd per home, but a bison calf can be raised to pull the plough beside it
    if (sp.key === 'bison' && herding && !c.oxen && c.structures.some((t) => t.kind === 'field') && s.rng() < 0.3) { c.oxen = true; log(s, i, day, 'Brought home a bison calf to raise as an ox for the plough.'); event(s, day, `${s.name[i]} brought home a bison calf; it will grow into an ox to pull the plough.`); }
    return;
  }
  if (c.herd && c.herd.n >= 8) return; // enough to breed from: they need no more from the wild
  if (!herding && !c.structures.some((t) => t.kind === 'field')) return; // only people who stay put can keep beasts
  if (s.rng() > (herding ? 0.45 : 0.15)) return;
  c.herd = c.herd ?? { species, n: 0 };
  c.herd.n++;
  if (!herding) learn2(s, i, K2.herding, day, `brought home a young ${sp.name.toLowerCase()} whose mother was killed; it grew up by the fire, tame`);
  else log(s, i, day, `Brought home a young ${sp.name.toLowerCase()} for the herd.`);
}

/**
 * The herd, once a day: it grazes the pasture round the home (eating the real grass), breeds in
 * spring if well fed, gives milk once people know how, is culled in autumn down to what the
 * pasture and the people need, and loses beasts to wolves and big cats (less with dogs and a pen).
 */
function herdDaily(s: Society, w: WorldData, eco: Ecology, fauna: Fauna, c: Camp, adults: number, day: number, phase: number, mask: number, mask2: number) {
  const h = c.herd!;
  const sp = SPECIES[h.species];
  const r = s.rng;
  const name = HERD_NAMES[sp.key] ?? sp.name.toLowerCase();
  // grazing: each beast eats about 0.03 grass a day from tiles within a short walk
  const need = h.n * 0.03;
  let got = 0;
  for (let k = 0; k < h.n * 3; k++) {
    const a = r() * Math.PI * 2, d = 2 + r() * 9;
    const t = tileOf(w, c.x + Math.cos(a) * d, c.y + Math.sin(a) * d);
    if (t < 0 || isWater(w.biome[t])) continue;
    got += grazeEco(eco, t, 'grass', 0.01) + grazeEco(eco, t, 'shrub', sp.key === 'goat' ? 0.006 : 0.002);
  }
  const fed = Math.min(1, got / Math.max(0.001, need));
  h.fed = (h.fed ?? 1) * 0.8 + fed * 0.2;
  // spring young (they need at least a pair)
  if (phase > 0.05 && phase < 0.3 && h.n >= 2 && h.fed > 0.6) {
    let born = 0;
    for (let k = 0; k < Math.floor(h.n / 2); k++) if (r() < 0.06) born++;
    if (born) { h.n += born; if (first(s, `herdyoung:${c.id}:${Math.floor(day / DAYS_PER_YEAR)}`)) event(s, day, `Young were born in the pen: the ${name} number ${h.n} now.`); }
  }
  if (h.fed < 0.35 && r() < 0.08) { h.n--; c.meat += Math.min(sp.mass * 0.4, 60) * MEAT; }
  // milk, morning and evening
  if (mask2 & K2.milking) { const milk = h.n * 0.045 * Math.min(1, h.fed + 0.2); c.food += milk; s.foodIn += milk; }
  // autumn cull: keep breeding stock (about two head a grown person), slaughter the rest
  const keep = Math.max(4, adults * 2);
  if (phase > 0.62 && phase < 0.8 && h.n > keep && r() < 0.25) {
    const k = Math.min(h.n - keep, 1 + Math.floor((h.n - keep) / 3));
    h.n -= k;
    c.meat += k * Math.min(sp.mass * 0.4, 60) * MEAT;
    c.hides += k * (sp.mass >= 15 ? 1 : 0.35);
    s.foodIn += k * Math.min(sp.mass * 0.4, 60) * MEAT;
    if (first(s, `cull:${c.id}:${Math.floor(day / DAYS_PER_YEAR)}`)) event(s, day, `Before winter they slaughtered ${k} of the ${name} and kept the best to breed.`);
  }
  // a hungry home eats into its herd rather than starve
  if (c.food + c.dried + c.meat < adults * 0.4 && h.n > 2 && r() < 0.3) { h.n--; c.meat += Math.min(sp.mass * 0.4, 60) * MEAT; }
  // raiders: wolves and big cats come for penned beasts at night
  let raider = -1;
  near(fauna, c.x, c.y, 18, (k) => { const pk = SPECIES[fauna.species[k]]; if (pk.diet === 'carnivore' && pk.mass >= 20) { raider = k; return true; } });
  if (raider >= 0) {
    const pen = c.structures.some((t) => t.kind === 'pen' && t.progress >= 1);
    if (r() < 0.07 * (knows(mask, K.dogs) ? 0.35 : 1) * (pen ? 0.4 : 1) * (c.structures.some((t) => t.kind === 'palisade' && t.progress >= 1) ? 0.3 : 1)) {
      h.n--;
      event(s, day, `${SPECIES[fauna.species[raider]].name}s took one of the ${name} in the night.`);
      // heavy losses to wolves teach the same lesson as raiders
      const b = s.bands[s.cur];
      if (b) { b.losses = (b.losses ?? 0) + 1; if (b.losses >= 4) { b.raided = day; b.losses = 0; } }
    }
  }
  if (h.n <= 0) { c.herd = undefined; event(s, day, `The last of the ${name} is gone.`); }
}

/** What era a band is in (docs/SETTLEMENTS.md §1): 0 Band, 1 Camp (a base it comes back to), 2 Hamlet (houses or herds at a home). */
export function bandEra(s: Society, b: Band): number {
  const c = s.camps[b.camp];
  const town = c && c.left < 0 && c.structures.some((t) => (t.kind === 'temple' || t.kind === 'market' || t.kind === 'wall') && t.progress >= 1) && (bt(b, 'bronze') || bt(b, 'arsenic') || bt(b, 'iron') || bt(b, 'writing'));
  // a city: a town with iron and the institutions of a state (letters, law or money)
  const city = town && bt(b, 'iron') && (bt(b, 'alphabet') || bt(b, 'law') || bt(b, 'coinage')) && bandSize(s, b.id) >= 60;
  // a borough: a city fed by the new farming, with a castle, a monastery or guilds
  const borough = city && (bt(b, 'heavyPlough') || bt(b, 'rotation') || bt(b, 'windmill')) && (bt(b, 'castle') || bt(b, 'monastery') || bt(b, 'guild')) && bandSize(s, b.id) >= 80;
  // a capital: printing or science, and an army, a bank or manufactories, 100+ people
  if (borough && (bt(b, 'printing') || bt(b, 'science')) && (bt(b, 'army') || bt(b, 'banking') || bt(b, 'manufactory')) && bandSize(s, b.id) >= 100) return 8;
  if (borough) return 7;
  if (city) return 6;
  if (town) return 5;
  if (b.chief && c && c.left < 0) return 4;
  if (c && c.left < 0 && c.structures.some((t) => (t.kind === 'longhouse' || t.kind === 'shrine' || t.kind === 'smithy') && t.progress >= 1)) return 3;
  if (c && c.left < 0 && c.structures.some((t) => (t.kind === 'house' || t.kind === 'pen') && t.progress >= 1)) return 2;
  if ((c && c.base) || s.camps.some((o) => o.band === b.id && o.base)) return 1;
  return 0;
}

/**
 * What a band still lacks for its next era (docs/PROGRESSION.md §7, track 8): each part of the
 * bandEra test with whether it holds now. null at the last era.
 */
export function eraNext(s: Society, b: Band): { era: number; parts: [string, boolean][] } | null {
  const e = bandEra(s, b), c = s.camps[b.camp], home = !!c && c.left < 0, size = bandSize(s, b.id);
  const built = (...kinds: StructureKind[]): boolean => home && c.structures.some((t) => kinds.includes(t.kind) && t.progress >= 1);
  const any = (...keys: string[]): [string, boolean] => [keys.map((k) => ALL_KNOWLEDGE[T[k]].name.toLowerCase()).join(' or '), keys.some((k) => bt(b, k))];
  const people = (n: number): [string, boolean] => [`${n} people${size < n ? ` (now ${size})` : ''}`, size >= n];
  const L = b.leader ?? -1;
  switch (e) {
    case 0: return { era: 1, parts: [['a base they come back to: pit houses at a winter camp, or a rich place', false]] };
    case 1: return { era: 2, parts: [['houses or a penned herd at home', false]] };
    case 2: return { era: 3, parts: [['a longhouse, a shrine or a smithy', false]] };
    case 3: return { era: 4, parts: [people(40), ['a longhouse or a shrine', built('longhouse', 'shrine')], ['a leader far above the rest', L >= 0 && s.alive[L] === 1 && s.standing[L] > 0.6]] };
    case 4: return { era: 5, parts: [['a temple, a market or a wall', built('temple', 'market', 'wall')], any('bronze', 'arsenic', 'iron', 'writing')] };
    case 5: return { era: 6, parts: [any('iron'), any('alphabet', 'law', 'coinage'), people(60)] };
    case 6: return { era: 7, parts: [any('heavyPlough', 'rotation', 'windmill'), any('castle', 'monastery', 'guild'), people(80)] };
    case 7: return { era: 8, parts: [any('printing', 'science'), any('army', 'banking', 'manufactory'), people(100)] };
    default: return null;
  }
}

// ── goods: flint, shells, ochre, and exchange between bands ───────────────────
//
// Good stone, shells and red earth are found only in some places, but they travelled far:
// Stone Age flint and shell beads turn up hundreds of km from their source, passed hand to hand
// between bands on good terms. Here: bands pick up what is near their camp; good flint wears out
// in use (without it the hunting is worse); shells and ochre are gifts that bind bands together.

//
// Later, settled peoples make wares (docs/PROGRESSION.md §7, track 4): salt from brine or a lick,
// metal from the smithy where there is ore, pots from the kiln, cloth from the loom. Salt keeps the
// store and metal arms the fighters, so a band without them sends for them; pots and cloth are
// wealth to trade. What a good is worth at a camp is how short of it they are (`scarcity`), and
// traders carry whatever is dearest at the other end.

export type Goods = { stone: number; shells: number; ochre: number; salt: number; metal: number; pots: number; cloth: number };
export const GOOD_NAMES: Record<keyof Goods, string> = { stone: 'flint', shells: 'shells', ochre: 'ochre', salt: 'salt', metal: 'metal', pots: 'pots', cloth: 'cloth' };
const SRC_STONE = 1, SRC_SHELLS = 2, SRC_OCHRE = 4;
const GOOD_CAP: Goods = { stone: 30, shells: 30, ochre: 15, salt: 30, metal: 20, pots: 30, cloth: 30 };
export const noGoods = (): Goods => ({ stone: 0, shells: 0, ochre: 0, salt: 0, metal: 0, pots: 0, cloth: 0 });

/** Which sources lie within reach of a camp (worked out once, when it is made). */
function campSources(w: WorldData, x: number, y: number): number {
  let src = 0;
  for (let dy = -8; dy <= 8; dy++) for (let dx = -8; dx <= 8; dx++) {
    const ti = tileOf(w, x + dx, y + dy);
    if (ti < 0) continue;
    const b = w.biome[ti], d2 = dx * dx + dy * dy;
    if (d2 <= 64 && (b === Biome.Mountain || b === Biome.Cliffs || b === Biome.Badlands || w.terrain[ti] === 2)) src |= SRC_STONE;
    if (d2 <= 25 && (b === Biome.Beach || b === Biome.Reef || b === Biome.Mangrove || b === Biome.Shallows)) src |= SRC_SHELLS;
    if (d2 <= 64 && (b === Biome.Badlands || b === Biome.Desert || b === Biome.Cliffs)) src |= SRC_OCHRE;
  }
  return src;
}

const goodsOf = (c: Camp): Goods => {
  const g = (c.goods ??= { ...noGoods(), stone: 4 });
  if (g.salt === undefined) { g.salt = 0; g.metal = 0; g.pots = 0; g.cloth = 0; } // stocks made before wares existed
  return g;
};

/** Once a day per band: pick up what is to hand, wear out flint, lose a little of the rest. */
/** Timber a building takes from the woods round home (tree cover, summed over tiles). */
const TIMBER: Partial<Record<StructureKind, number>> = {
  pithouse: 0.6, house: 1.2, longhouse: 2.5, granary: 0.6, pen: 0.8, palisade: 4, kiln: 0.3, smithy: 0.4, shrine: 0.3,
  temple: 2, market: 1, wall: 1, mill: 1.5, windmill: 2, castle: 4, monastery: 3, harbour: 3,
};
/** Tiles round a point, nearest first (for felling the closest woods). */
const WOODLOT_R = 16;
const WOODLOT = (() => {
  const o: [number, number][] = [];
  for (let dy = -WOODLOT_R; dy <= WOODLOT_R; dy++) for (let dx = -WOODLOT_R; dx <= WOODLOT_R; dx++) if (dx * dx + dy * dy <= WOODLOT_R * WOODLOT_R) o.push([dx, dy]);
  return o.sort((a, b) => a[0] * a[0] + a[1] * a[1] - b[0] * b[0] - b[1] * b[1] || a[1] - b[1] || a[0] - b[0]);
})();
/** Cut `amount` of tree cover from the woods nearest (x, y), a tile at a time. Returns what was found. */
function fell(w: WorldData, eco: Ecology, x: number, y: number, amount: number): number {
  const cx = Math.floor(x), cy = Math.floor(y);
  let left = amount;
  for (const [dx, dy] of WOODLOT) {
    const tx = cx + dx, ty = cy + dy;
    if (tx < 0 || ty < 0 || tx >= w.width || ty >= w.height) continue;
    const t = ty * w.width + tx, T = eco.trees[t];
    if (T < 0.15) continue;
    const take = Math.min(left, T - 0.03, 0.35);
    eco.trees[t] = T - take; left -= take;
    if (left <= 1e-6) break;
  }
  return amount - left;
}

/**
 * Once a day per settled band: the hearths of a village, and kilns and forges (charcoal), burn the
 * woods round home, nearest first. Trees grow back over decades, so a big old town ends up
 * ringed by open country and fetches its wood from far off (docs/PROGRESSION.md §7, track 1).
 */
function woodDaily(s: Society, w: WorldData, eco: Ecology, day: number) {
  const c = s.camps[s.camp];
  if (!c || !c.base || c.left >= 0 || s.move) return;
  let houses = 0, fires = 0;
  for (const t of c.structures) {
    if (t.progress < 1) continue;
    if (t.kind === 'house' || t.kind === 'longhouse' || t.kind === 'pithouse') houses++;
    else if (t.kind === 'kiln') fires += 0.05;
    else if (t.kind === 'smithy') fires += 0.08;
  }
  const burn = houses * 0.012 + fires * 0.4;
  if (burn <= 0) return;
  fell(w, eco, c.x, c.y, burn);
  // once, when the near woods are mostly gone
  if (day % DAYS_PER_YEAR === 11 && houses >= 8) {
    let T = 0, K = 0;
    for (const [dx, dy] of WOODLOT) {
      if (dx * dx + dy * dy > 64) break;
      const t = tileOf(w, c.x + dx, c.y + dy);
      if (t >= 0) { T += eco.trees[t]; K += eco.capT[t]; }
    }
    if (K > 20 && T / K < 0.25 && first(s, `woods:${s.cur}`)) event(s, day, 'The woods round the village are cut back to stumps and scrub; firewood and timber are fetched from far off now.');
  }
}

function goodsDaily(s: Society, w: WorldData) {
  const c = s.camps[s.camp];
  if (!c || c.left >= 0) return;
  c.src ??= campSources(w, c.x, c.y);
  const g = goodsOf(c);
  let adults = 0;
  for (const i of members(s, s.cur)) if (member(s, i) && s.age[i] >= ADULT) adults++;
  if (c.src & SRC_STONE) g.stone = Math.min(GOOD_CAP.stone, g.stone + 0.05 * adults);
  if (c.src & SRC_SHELLS) g.shells = Math.min(GOOD_CAP.shells, g.shells + 0.04 * adults);
  if (c.src & SRC_OCHRE && bandKnows(s, K.ochre)) g.ochre = Math.min(GOOD_CAP.ochre, g.ochre + 0.03 * adults);
  g.stone = Math.max(0, g.stone - 0.01 * adults);
  g.shells *= 0.997; g.ochre *= 0.997;
  // wares, in a settled home with the means
  if (!c.base) return;
  const b = s.bands[s.cur];
  c.ore ??= oreNear(w.ore, w.width, w.height, c.x, c.y, 10);
  if (bt(b, 'salt') && c.ore & ORE.Salt) g.salt = Math.min(GOOD_CAP.salt, g.salt + 0.02 * adults);
  const smiths = b.crafts?.[CRAFT.smith] ?? 0, metalKnown = bt(b, 'iron') || bt(b, 'bronze') || bt(b, 'arsenic') || bandKnows2(s, K2.copper);
  c.oreFar ??= oreNear(w.ore, w.width, w.height, c.x, c.y, 30);
  if (metalKnown && (c.ore | c.oreFar) & (ORE.Copper | ORE.Iron)) g.metal = Math.min(GOOD_CAP.metal, g.metal + 0.12 * smiths + 0.004 * adults);
  if (c.structures.some((t) => t.kind === 'kiln' && t.progress >= 1)) g.pots = Math.min(GOOD_CAP.pots, g.pots + 0.08 + 0.12 * (b.crafts?.[CRAFT.potter] ?? 0));
  if (bandKnows2(s, K2.weaving)) g.cloth = Math.min(GOOD_CAP.cloth, g.cloth + 0.006 * adults);
  // salt goes into the store, blades and tools wear, pots break, cloth wears out
  g.salt = Math.max(0, g.salt - 0.003 * adults);
  g.metal = Math.max(0, g.metal - 0.0015 * adults);
  g.pots *= 0.996; g.cloth *= 0.996;
}

/** How much a camp wants more of a good (0 = has plenty, 1 = has none and needs it). */
function scarcity(s: Society, b: Band, c: Camp, k: keyof Goods): number {
  const g = goodsOf(c);
  let want = 0;
  switch (k) {
    case 'stone': want = bt(b, 'iron') || bt(b, 'bronze') ? 0.2 : 0.4; break;
    case 'shells': case 'ochre': want = 0.25; break;
    case 'salt': want = bt(b, 'salt') ? 0.5 : 0; break;
    case 'metal': want = bt(b, 'iron') || bt(b, 'bronze') || bt(b, 'arsenic') ? 0.6 : copperIn(s, b) ? 0.3 : 0; break;
    case 'pots': case 'cloth': want = bandEra(s, b) >= 3 ? 0.3 : 0; break;
  }
  const target = GOOD_CAP[k] * want;
  return target > 0 ? Math.max(0, 1 - g[k] / target) : 0;
}

/** The good the `from` camp can spare that `to` is shortest of (and how short), or -1. */
function bestGood(s: Society, from: Band, cf: Camp, to: Band, ct: Camp, but = -1): number {
  const gf = goodsOf(cf);
  let best = -1, bv = 0.4;
  for (let k = 0; k < GOOD_KEYS.length; k++) {
    const g = GOOD_KEYS[k];
    if (k === but || gf[g] < 6 || scarcity(s, from, cf, g) > 0.2) continue;
    const v = scarcity(s, to, ct, g) - scarcity(s, from, cf, g);
    if (v > bv) { bv = v; best = k; }
  }
  return best;
}

/** A trade (or gift) between two bands: worn into a route between their camps. */
function noteRoute(s: Society, a: number, b: number, n: number) {
  const key = a < b ? `${a}-${b}` : `${b}-${a}`;
  const r = s.routes.get(key);
  if (r) r.n += n; else s.routes.set(key, { a: Math.min(a, b), b: Math.max(a, b), n });
}
/** Once a year: routes no one walks fade. */
function routesYearly(s: Society) {
  for (const [k, r] of s.routes) { r.n *= 0.6; if (r.n < 1 || !bandSize(s, r.a) || !bandSize(s, r.b)) s.routes.delete(k); }
}
/** A band's goods for the Bands view: what it holds, and what it is short of. */
export function goodsLine(s: Society, b: Band): string {
  const c = campOf(s, b);
  if (!c?.goods) return '';
  const g = goodsOf(c);
  const have = GOOD_KEYS.filter((k) => g[k] >= 0.5).map((k) => `${GOOD_NAMES[k]} ${Math.round(g[k])}`);
  const short = GOOD_KEYS.filter((k) => scarcity(s, b, c, k) > 0.7).map((k) => GOOD_NAMES[k]);
  return [have.join(' • '), short.length ? `short of ${short.join(', ')}` : ''].filter(Boolean).join('; ');
}

/** Busy routes between living camps, for the map: endpoints in tiles and how much went along them. */
export function routeList(s: Society): { ax: number; ay: number; bx: number; by: number; n: number }[] {
  const out: { ax: number; ay: number; bx: number; by: number; n: number }[] = [];
  for (const r of s.routes.values()) {
    if (r.n < 2) continue;
    const ca = campOf(s, s.bands[r.a]), cb = campOf(s, s.bands[r.b]);
    if (ca && cb) out.push({ ax: ca.x, ay: ca.y, bx: cb.x, by: cb.y, n: r.n });
  }
  return out;
}

/** How many trading partners a band has (busy routes only). */
export function tradePartners(s: Society, b: number): number {
  let n = 0;
  for (const r of s.routes.values()) if ((r.a === b || r.b === b) && r.n >= 4) n++;
  return n;
}

/** Good flint to hand: hunting is a little surer with fine points than with whatever stone is near. */
const flintFactor = (s: Society) => { const c = s.camps[s.camp]; return !c?.goods || c.goods.stone >= 0.5 ? 1 : 0.85; };

const GOOD_KEYS: (keyof Goods)[] = ['stone', 'shells', 'ochre', 'salt', 'metal', 'pots', 'cloth'];
const GIFT_NAME: Record<keyof Goods, string> = { stone: 'good flint', shells: 'strings of shells', ochre: 'red ochre', salt: 'salt', metal: 'metal ingots', pots: 'fine pots', cloth: 'bolts of cloth' };

/**
 * A trader: one adult of a band with plenty of a good walks it over to a friendly band that has
 * little (a visit with a pack on the back), and carries home what the hosts can spare in return.
 * Goods only change hands when the trader gets there, so they can be lost on the way.
 */
/** A band shut in by an army, or the army's own band while it lies round a town: no traders or visitors. */
const inSiege = (s: Society, b: Band) => (!!b.war && b.war.siege !== undefined && !b.war.struck) || s.bands.some((o) => o.war?.target === b.id && o.war.siege !== undefined && !o.war.struck);

function sendTrader(s: Society, from: Band, to: Band, cf: Camp, ct: Camp, day: number): boolean {
  if (inSiege(s, from) || inSiege(s, to)) return false;
  const gf = goodsOf(cf);
  const k = bestGood(s, from, cf, to, ct);
  if (k < 0) return false;
  for (const i of members(s, from.id)) if (s.alive[i] && s.band[i] === from.id && s.pack[i] >= 0) return false; // one trader out at a time
  let who = -1, best = -1;
  for (let i = 0; i < s.n; i++) {
    if (!s.alive[i] || s.band[i] !== from.id || s.age[i] < ADULT || s.age[i] > 50 * YEAR || s.pregnant[i] > 0 || s.visiting[i] >= 0) continue;
    const t = s.task[i];
    if (t === Task.Hunt || t === Task.Travel || t === Task.Flee || t === Task.Build || t === Task.Scout || s.energy[i] < 0.5 || s.health[i] < 0.6) continue;
    const v = s.standing[i] + s.rng() * 0.3 + (s.craft[i] === CRAFT.trader ? 1 : 0); // the trader, or a known face
    if (v > best) { best = v; who = i; }
  }
  if (who < 0) return false;
  const g = GOOD_KEYS[k], n = Math.min(5, gf[g] - 4);
  gf[g] -= n;
  s.pack[who] = k; s.packAmt[who] = n;
  s.visiting[who] = to.id; s.visitT[who] = 0; s.visitDay[who] = day;
  set(s, who, Task.Visit, `Taking ${GOOD_NAMES[g]} to ${to.name}`);
  markWay(from.culture, 'trade', 0.04);
  log(s, who, day, `Set off to ${to.name} with ${GIFT_NAME[g]} to trade.`);
  return true;
}

/** The trader reaches the host fire: hand over the pack, take back what the hosts can spare. */
function tradeArrive(s: Society, i: number, host: Band, day: number) {
  const mine = s.bands[s.band[i]], hc = campOf(s, host), mc = mine && campOf(s, mine);
  if (s.pack[i] < 0 || !hc || !mine) return;
  const g = GOOD_KEYS[s.pack[i]], hg = goodsOf(hc);
  hg[g] += s.packAmt[i];
  noteRoute(s, mine.id, host.id, s.packAmt[i]);
  const k0 = s.pack[i];
  s.pack[i] = -1; s.packAmt[i] = 0;
  const back = mc ? bestGood(s, host, hc, mine, mc, k0) : -1;
  if (back >= 0) {
    const o = GOOD_KEYS[back], m = Math.min(5, hg[o] - 4);
    hg[o] -= m; s.pack[i] = back; s.packAmt[i] = m; noteRoute(s, mine.id, host.id, m);
    shiftAffinity(s, mine.id, host.id, 0.03);
    event(s, day, `${s.name[i]} of ${mine.name} traded ${GOOD_NAMES[g]} with ${host.name} for ${GOOD_NAMES[o]}.`);
    log(s, i, day, `Traded our ${GOOD_NAMES[g]} with ${host.name} for ${GOOD_NAMES[o]}.`);
  } else {
    shiftAffinity(s, mine.id, host.id, g === 'stone' ? 0.04 : 0.06);
    s.standing[i] += 0.02;
    if (mine.leader !== undefined && mine.leader >= 0 && s.alive[mine.leader]) s.standing[mine.leader] += 0.01;
    event(s, day, `${s.name[i]} of ${mine.name} brought ${host.name} ${GIFT_NAME[g]} as a gift.`);
    log(s, i, day, `Gave ${host.name} ${GIFT_NAME[g]}.`);
  }
  feel(s, i, EMOTE.Share);
}

/** Home with a pack: what was traded for goes into the band's stock. */
function unpack(s: Society, i: number, day: number) {
  if (s.pack[i] < 0) return;
  const c = campOf(s, s.bands[s.band[i]]);
  if (c) { const g = GOOD_KEYS[s.pack[i]]; goodsOf(c)[g] += s.packAmt[i]; log(s, i, day, `Brought home ${GOOD_NAMES[g]}.`); }
  s.pack[i] = -1; s.packAmt[i] = 0;
}

/**
 * Between two friendly bands within reach (called from bandDynamics): one with plenty of a good
 * gives it to one with little, and gets what it lacks in return if the other has any to spare;
 * a gift with nothing back is remembered (affinity) and does the giver's leader credit.
 */
function exchange(s: Society, a: Band, b: Band, ca: Camp, cb: Camp, day: number) {
  markWay(a.culture, 'trade', 0.01); markWay(b.culture, 'trade', 0.01);
  const ga = goodsOf(ca), gb = goodsOf(cb);
  for (const [giver, gc, taker, tc] of [[a, ca, b, cb], [b, cb, a, ca]] as const) {
    const kk = bestGood(s, giver, gc, taker, tc);
    if (kk < 0) continue;
    const k = GOOD_KEYS[kk], gg = giver === a ? ga : gb, tg = giver === a ? gb : ga;
    const n = Math.min(5, gg[k] - 4);
    gg[k] -= n; tg[k] += n;
    noteRoute(s, a.id, b.id, n);
    // something back: whatever the taker can spare that the giver is shortest of
    const bk = bestGood(s, taker, tc, giver, gc, kk);
    const back = bk >= 0 ? GOOD_KEYS[bk] : undefined;
    if (back) {
      const m = Math.min(5, tg[back] - 4);
      tg[back] -= m; gg[back] += m;
      shiftAffinity(s, a.id, b.id, 0.03);
      if (s.rng() < 0.4) event(s, day, `${giver.name} and ${taker.name} traded: ${GOOD_NAMES[k]} for ${GOOD_NAMES[back]}.`);
    } else {
      shiftAffinity(s, a.id, b.id, k === 'stone' ? 0.04 : 0.06);
      if (giver.leader !== undefined && giver.leader >= 0 && s.alive[giver.leader]) s.standing[giver.leader] += 0.02;
      if (s.rng() < 0.4) event(s, day, `${giver.name} gave ${taker.name} ${GIFT_NAME[k]} as a gift.`);
    }
    return;
  }
}

// ── feuds, raids, captives and peace ─────────────────────────────────────────
//
// Most killing between forager bands was revenge: a death owed a death, and feuds ran for years
// until someone paid a blood price or a marriage tied the families. With stored food and herds
// (the hamlet era) raids for plunder became common, and farmers took captives (mostly women and
// children) who were worked hard but, within a few years, usually became members. The rates here
// aim for that: rare among foragers, more frequent between hungry, hostile hamlets, and always
// costly for the raiders too.

function addGrudge(s: Society, b: Band | undefined, other: number, d: number) {
  if (!b || b.id === other || !s.bands[other]) return;
  b.grudge ??= [];
  b.grudge[other] = Math.min(4, (b.grudge[other] ?? 0) + d);
}
const grudgeOf = (a: Band, b: number) => a.grudge?.[b] ?? 0;

/** Able men for a war party: up to half the band's men, 2 to 6. */
function warriors(s: Society, b: Band): number[] {
  const xs: number[] = [];
  for (const i of members(s, b.id)) if (s.alive[i] && s.band[i] === b.id && s.sex[i] === 1 && s.age[i] >= 16 * YEAR && s.age[i] < ELDER && s.health[i] > 0.6 && s.captive[i] < 0 && s.visiting[i] < 0 && s.pack[i] < 0) xs.push(i);
  xs.sort((x, y) => s.standing[y] - s.standing[x]);
  return xs.slice(0, Math.min(6, Math.ceil(xs.length / 2)));
}

function launchRaid(s: Society, a: Band, b: Band, kind: War['kind'], day: number): boolean {
  markWay(a.culture, 'war', 0.12);
  if (a.war || a.move || (a.party && a.party.members.length)) return false;
  const men = warriors(s, a);
  if (men.length < 2) return false;
  a.war = { members: men, target: b.id, kind, start: day, struck: false, loot: { food: 0, goods: noGoods(), beasts: 0, species: -1 } };
  a.lastRaid = day;
  const lead = men[0];
  for (const i of men) { s.visiting[i] = -1; set(s, i, Task.Raid, `On a raid against ${b.name}`); log(s, i, day, kind === 'revenge' ? `Went with ${s.name[lead]} to take revenge on ${b.name}.` : `Went with ${s.name[lead]} to raid ${b.name} for food.`); }
  event(s, day, kind === 'revenge' ? `${men.length} men of ${a.name}, led by ${s.name[lead]}, set out to avenge their dead on ${b.name}.` : a.outlaw !== undefined ? `${s.name[lead]}'s outlaws crept out of the woods to fall on the stores of ${b.name}.` : `${a.name} were hungry; ${men.length} men led by ${s.name[lead]} set out to raid the stores of ${b.name}.`);
  return true;
}

/** The raiders reach the camp at first light: a fight, and on success plunder and perhaps captives. */
function resolveRaid(s: Society, a: Band, b: Band, day: number) {
  const W = a.war, bc = campOf(s, b), ac = campOf(s, a);
  if (!W || W.struck || !bc) return;
  W.struck = true;
  const r = s.rng;
  const here = W.members.filter((i) => s.alive[i] && s.band[i] === a.id && Math.hypot(s.x[i] - bc.x, s.y[i] - bc.y) < 8);
  let bow = false;
  for (const i of here) if (s.knows[i] & K.bow) bow = true;
  const att = here.length * (bow ? 1.3 : 1);
  const def = strength(s, b) * 0.55; // caught at dawn, half asleep (a palisade still counts in full)
  const won = r() < att / Math.max(0.1, att + def);
  const hurt = (who: number, by: number, hard: number) => { s.health[who] -= hard; s.wounded[who] = day; s.woundedBy[who] = by; feel(s, who, EMOTE.Hurt, 1); };
  const names: string[] = [];
  if (won) {
    // one or two of the defenders struck down; a raider may be hurt
    const n = 1 + (r() < 0.35 ? 1 : 0);
    for (let k = 0; k < n; k++) { const v = fighter(s, b.id, r); if (v >= 0) { hurt(v, a.id, 0.45 + r() * 0.6); names.push(s.name[v]); } }
    if (here.length && r() < 0.35) hurt(here[Math.floor(r() * here.length)], b.id, 0.2 + r() * 0.4);
    // plunder: stores, goods, beasts
    const take = 0.25 + r() * 0.25;
    const food = (bc.food + bc.dried) * take;
    W.loot.food += food; bc.food *= 1 - take; bc.dried *= 1 - take;
    const gb = goodsOf(bc);
    for (const k of GOOD_KEYS) { const m = gb[k] * 0.3; gb[k] -= m; W.loot.goods[k] += m; }
    if (bc.herd && bc.herd.n > 2) { const m = Math.min(bc.herd.n - 1, 1 + Math.floor(r() * 3)); bc.herd.n -= m; W.loot.beasts += m; W.loot.species = bc.herd.species; }
    // captives: farmers take them, foragers seldom
    const settled = bandEra(s, a) >= 1;
    const chance = (settled ? 0.4 : 0.08) * (W.kind === 'pillage' ? 1 : 0.6);
    let taken = '';
    if (r() < chance) {
      const pool: number[] = [];
      const nursing = (m: number) => { for (let j = 0; j < s.n; j++) if (s.alive[j] && s.mother[j] === m && s.age[j] < 3 * YEAR) return true; return false; };
      for (let i = 0; i < s.n; i++) {
        if (!s.alive[i] || s.band[i] !== b.id || s.health[i] < 0.3 || s.captive[i] >= 0 || s.age[i] < 6 * YEAR) continue;
        const child = s.age[i] < 13 * YEAR, woman = s.sex[i] === 0 && s.age[i] < 30 * YEAR;
        if ((child || woman) && !nursing(i)) pool.push(i);
      }
      if (pool.length) {
        const c = pool[Math.floor(r() * pool.length)];
        for (const q of unpair(s, c)) { log(s, q, day, `${s.name[c]} was carried off by ${a.name}.`); feel(s, q, EMOTE.Grief, 1); }
        s.band[c] = a.id; rosterChanged(s); s.captive[c] = b.id; s.captiveDay[c] = day; s.visiting[c] = -1;
        s.standing[c] = Math.min(s.standing[c], -0.2);
        for (const j of here) bump(s, c, j, -0.6);
        set(s, c, Task.Return, `Taken captive by ${a.name}`);
        log(s, c, day, `Taken captive in a raid by ${a.name}.`);
        feel(s, c, EMOTE.Grief, 1);
        taken = s.name[c];
        addGrudge(s, b, a.id, 1);
      }
    }
    b.raided = day;
    addGrudge(s, b, a.id, W.kind === 'pillage' ? 0.6 : 0.4);
    for (const al of alliesOf(s, b)) if (al.id !== a.id) { addGrudge(s, al, a.id, 0.3); shiftAffinity(s, al.id, a.id, -0.1); }
    if (a.grudge?.[b.id]) a.grudge[b.id] *= 0.35; // blood for blood: the debt is felt paid
    shiftAffinity(s, a.id, b.id, -0.3);
    event(s, day, `At first light ${a.name} fell on the camp of ${b.name}${names.length ? `; ${names.join(' and ')} ${names.length > 1 ? 'were' : 'was'} struck down` : ''}. They carried off ${Math.round(food)} loads of food${W.loot.beasts ? ` and ${W.loot.beasts} beasts` : ''}${taken ? `, and took ${taken} captive` : ''}.`);
    for (const i of here) { s.standing[i] += 0.05; feel(s, i, EMOTE.Anger, 0.5); }
    for (const i of members(s, b.id)) if (s.alive[i] && s.band[i] === b.id && s.age[i] >= ADULT) { feel(s, i, EMOTE.Anger, 0.8); for (const j of here) bump(s, i, j, -0.5); }
  } else {
    // seen coming: driven off, and it may cost them
    if (here.length && r() < 0.6) { const v = here[Math.floor(r() * here.length)]; hurt(v, b.id, 0.3 + r() * 0.6); names.push(s.name[v]); }
    addGrudge(s, b, a.id, 0.4);
    shiftAffinity(s, a.id, b.id, -0.2);
    event(s, day, `${a.name} came to raid ${b.name} but were seen and driven off${names.length ? `; ${names[0]} was wounded` : ''}.`);
    for (const i of here) s.standing[i] -= 0.02;
  }
  for (const i of W.members) if (s.alive[i] && s.band[i] === a.id) set(s, i, Task.Return, 'Home from the raid');
  if (!ac) W.loot.food = 0;
}

// ── the later discoveries (tech.ts rules) and their buildings ─────────────────

/** Every band, once a day: build the situation each rule looks at, roll each rule, raise what it unlocks. */
function techDaily(s: Society, w: WorldData, fauna: Fauna, day: number) {
  if (!ecoRef) return;
  const r = s.rng;
  // wild horses on the island (checked once a year: herds can die out)
  if (s.horsesWild === undefined || day % DAYS_PER_YEAR === 0) { const h = SPECIES.findIndex((x) => x.key === 'horse'); let n = 0; for (let j = 0; j < fauna.n; j++) if (fauna.alive[j] && fauna.species[j] === h) n++; s.horsesWild = n > 0; }
  const wildHorses = s.horsesWild;
  for (const b of s.bands) {
    const c = campOf(s, b);
    const size = bandSize(s, b.id);
    if (!c || !c.base || c.left >= 0 || size < 12 || !b.tech) continue;
    // the people of the band, what they know between them
    let m1 = 0, m2 = 0, who = -1;
    for (const i of members(s, b.id)) if (s.alive[i] && s.band[i] === b.id) { m1 |= s.knows[i]; m2 |= s.knows2[i]; if (s.age[i] >= ADULT && (who < 0 || s.standing[i] > s.standing[who])) who = i; }
    if (who < 0) continue;
    const knowsKey = (key: string) => (key in K ? knows(m1, K[key]) : key in K2 ? (m2 & K2[key]) !== 0 : bt(b, key));
    // only rules whose first requirement could possibly hold are worth building a context for
    if (!(m2 & (K2.houses | K2.copper | K2.herding | K2.canoe | K2.milking | K2.palisade | K2.granary | K2.shrine)) && !knows(m1, K.pottery | K.sowing)) continue;
    c.ore ??= oreNear(w.ore, w.width, w.height, c.x, c.y, 10);
    let friendsOre = 0, friends = 0, tinFrom = '';
    for (const o of s.bands) {
      if (o.id === b.id || (b.affinity[o.id] ?? 0) < 0.2 || !bandSize(s, o.id)) continue;
      const oc = campOf(s, o);
      if (!oc || Math.hypot(oc.x - c.x, oc.y - c.y) > 60 * (bt(b, 'sail') ? 1.5 : 1) * (bt(b, 'compass') ? 1.3 : 1) * (bt(b, 'oceanShips') ? 1.5 : 1)) continue;
      friends++;
      oc.ore ??= oreNear(w.ore, w.width, w.height, oc.x, oc.y, 10);
      friendsOre |= oc.ore;
      if (oc.ore & ORE.Tin && !tinFrom) tinFrom = o.name;
    }
    const land = landAround(w, ecoRef.trees, c.x, c.y);
    const ti = tileOf(w, c.x, c.y);
    const x: TechCtx = {
      size, ways: (b.culture ??= newCulture()).ways, land, ore: c.ore, friendsOre, tinFrom, friends,
      houses: c.structures.filter((t) => (t.kind === 'house' || t.kind === 'longhouse') && t.progress >= 1).length,
      fields: c.structures.filter((t) => t.kind === 'field').length,
      herdKey: c.herd && c.herd.n > 0 ? SPECIES[c.herd.species].key : null, herdN: c.herd?.n ?? 0,
      oxen: (!!c.herd && c.herd.n > 0 && SPECIES[c.herd.species].key === 'bison') || !!c.oxen,
      chief: !!b.chief, store: (c.food + c.dried) / size, raided: (b.raided ?? -999) > day - 3 * DAYS_PER_YEAR || (b.grudge ?? []).some((g) => g >= 0.5),
      wildHorses, coast: ti >= 0 && w.coast[ti] <= 6, river: land.water > 0.04,
      has: (k) => c.structures.some((t) => t.kind === k && t.progress >= 1),
      knows: knowsKey,
      years: (k) => yearsKnown(s, b, k, day),
      peace: (b.raided ?? -999) < day - 10 * DAYS_PER_YEAR && (b.lastRaid ?? -999) < day - 10 * DAYS_PER_YEAR && !(b.grudge ?? []).some((g) => g >= 0.5),
      polity: b.polity ?? '',
      crafts: (b.crafts ?? []).reduce((a, n) => a + n, 0),
      partners: tradePartners(s, b.id),
      holy: (() => { const f = faithOf(s, b); return !!f && Math.hypot(f.x - c.x, f.y - c.y) < 15; })(),
    };
    for (const rule of TECH_RULES) {
      const p = rule.rate(x);
      if (p > 0 && r() < p * s.pace * (bt(b, 'school') ? 1.3 : 1) * (bt(b, 'printing') ? 1.25 : 1) * (bt(b, 'science') ? 1.4 : 1) * (1 + 0.12 * (b.crafts?.[CRAFT.scholar] ?? 0))) learnT(s, who, rule.key, day, rule.how(x));
    }
    // living in another people's ruins: in a decade or so, what their walls show is learned again
    if (c.oldLore) {
      for (const [key, how] of RUIN_LORE) {
        if (!c.oldLore.keys.includes(key) || bt(b, key)) continue;
        if ((key === 'writing' && !knowsKey('tally')) || (key === 'aqueduct' && !bt(b, 'streets'))) continue;
        if (r() < s.pace / (12 * DAYS_PER_YEAR)) learnT(s, who, key, day, how(c.oldLore.of));
      }
      c.oldLore.keys = c.oldLore.keys.filter((k) => !bt(b, k));
      if (!c.oldLore.keys.length) c.oldLore = undefined;
    }
    // what the knowledge raises
    const place = (k: StructureKind, r0: number, r1: number, gap: number, ok?: (t: number) => boolean) => {
      if (c.structures.some((t) => t.kind === k)) return;
      const p = siteNear(s, w, c, r0, r1, gap, ok, quarter(s, w, c, k));
      if (p) c.structures.push({ kind: k, x: p.x, y: p.y, progress: 0, angle: 0 });
    };
    if (bt(b, 'temple') && size >= 40) place('temple', 2.5, 5, 2.5);
    if (bt(b, 'market') && size >= 30) place('market', 3, 6, 2.2);
    // the later buildings: a mill on the bank, a windmill out on the fields, the castle and the
    // monastery a little apart, the quay at the shore
    if (bt(b, 'mill') && size >= 30) place('mill', 3, 10, 2.5, (t) => fauna.waterDist[t] <= 1);
    if (bt(b, 'windmill') && size >= 30 && !c.structures.some((t) => t.kind === 'mill')) place('windmill', 6, 11, 3);
    if (bt(b, 'castle') && size >= 50) place('castle', 5, 9, 4);
    if (bt(b, 'monastery') && size >= 50) place('monastery', 6, 11, 4);
    if (bt(b, 'harbour') && size >= 40) place('harbour', 3, 14, 3, (t) => w.coast[t] <= 1);
    // houses spill out past the wall (suburbs); once many live outside, a new, wider wall takes them in
    const wall = c.structures.find((t) => t.kind === 'wall' && t.progress >= 1);
    if (wall && (wall.radius ?? 6) < 18 && day % DAYS_PER_YEAR === 13) {
      const homes = c.structures.filter((t) => (t.kind === 'house' || t.kind === 'longhouse') && t.progress >= 1);
      const out = homes.filter((t) => Math.hypot(t.x - wall.x, t.y - wall.y) > (wall.radius ?? 6) - 0.5);
      if (out.length >= 6 && out.length > homes.length * 0.35 && size >= 50) {
        let rad = wall.radius ?? 6;
        for (const t of homes) rad = Math.max(rad, Math.hypot(t.x - wall.x, t.y - wall.y) + 1.5);
        wall.radius = Math.min(18, rad); wall.progress = 0.4;
        const prev = s.cur; s.cur = b.id;
        event(s, day, `${b.name} have outgrown their walls: ${out.length} households live outside them, and a new, wider wall is going up.`);
        s.cur = prev;
      }
    }
    if (bt(b, 'walls') && !c.structures.some((t) => t.kind === 'wall')) {
      const pal = c.structures.find((t) => t.kind === 'palisade');
      let rad = 4;
      for (const t of c.structures) if (t.kind !== 'field' && t.kind !== 'palisade') rad = Math.max(rad, Math.hypot(t.x - c.x, t.y - c.y) + 2);
      if (pal) { pal.kind = 'wall'; pal.progress = 0; pal.radius = Math.min(12, Math.max(pal.radius ?? 6, rad)); }
      else if (x.raided || x.ways[WAY.war] > 0.3) c.structures.push({ kind: 'wall', x: c.x, y: c.y, progress: 0, angle: w.windAngle, radius: Math.min(12, rad) });
    }
    if (bt(b, 'streets') && b.culture && b.culture.layout !== Layout.Street) {
      b.culture.layout = Layout.Street;
      const prev = s.cur; s.cur = b.id;
      event(s, day, `From now on ${b.name} build along lanes, not round the old fire.`);
      s.cur = prev;
    }
  }
}

/**
 * Past the chiefdom, who rules depends on what the people live by (docs/PROGRESSION.md §4, era 5):
 * - a war people with metal blades: the chief keeps a band of fighters at the hall and becomes a
 *   **king** (stronger raids, tribute from further off and from bigger neighbours, plunder for its own sake);
 * - a temple people: the keepers of the temple hold the store and settle quarrels (**temple state**:
 *   food keeps better, fewer splits, slower to take revenge);
 * - a trading people with a market: friendly market neighbours swear the market peace (**league**:
 *   no raids among members, more trade, warmer feelings).
 * Otherwise a village is led by its elders or its chief, as before. A league breaks when its members
 * fall out; a kingship lasts as long as the chief's line.
 */
const copperIn = (s: Society, b: Band) => { for (const j of members(s, b.id)) if (s.alive[j] && s.band[j] === b.id && s.knows2[j] & K2.copper) return true; return false; };
function polityDaily(s: Society, day: number) {
  const r = s.rng;
  for (const b of s.bands) {
    if (day % DAYS_PER_SEASON !== b.id % DAYS_PER_SEASON) continue;
    const size = bandSize(s, b.id);
    if (!size) continue;
    const c = campOf(s, b);
    const ways = b.culture?.ways;
    const say = (text: string) => { const prev = s.cur; s.cur = b.id; event(s, day, text); s.cur = prev; };
    // a member that has fallen out with the league's founder goes its own way; a league of one is none
    if (b.league !== undefined && b.league !== b.id) {
      const f = s.bands[b.league];
      if (!f || !bandSize(s, f.id) || f.league !== f.id || (b.affinity[f.id] ?? 0) < 0.05) { say(`${b.name} no longer keep the market peace with ${f?.name ?? 'their old partners'}.`); b.league = undefined; if (b.polity === 'league') b.polity = undefined; }
    }
    if (b.league === b.id && !s.bands.some((o) => o.id !== b.id && o.league === b.id && bandSize(s, o.id))) { b.league = undefined; if (b.polity === 'league') b.polity = undefined; }
    if (!c || !c.base || c.left >= 0 || !ways || size < 25) continue;
    const has = (k: StructureKind) => c.structures.some((t) => t.kind === k && t.progress >= 1);
    const lead = b.leaderName ?? 'the chief';
    if (!royal(b) && b.polity !== 'republic' && b.chief && size >= 40 && ways[WAY.war] >= 0.3 && (bt(b, 'bronze') || bt(b, 'arsenic') || copperIn(s, b)) && r() < 0.08) {
      if (b.league === b.id) for (const o of s.bands) if (o.league === b.id) { o.league = undefined; if (o.polity === 'league') o.polity = undefined; }
      b.polity = 'king'; b.league = undefined;
      say(`${lead} of ${b.name} keeps a band of fighters fed at the hall and is called king; the elders no longer sit in council.`);
    } else if (!b.polity && has('temple') && ways[WAY.faith] >= 0.3 && r() < 0.08) {
      b.polity = 'temple';
      say(b.chief ? `The keepers of the temple of ${b.name} hold the store and speak for the gods; ${lead} rules as they say.` : `The keepers of the temple of ${b.name} now hold the store and settle quarrels.`);
    } else if (!b.polity && b.league === undefined && has('market') && ways[WAY.trade] >= 0.3 && r() < 0.08) {
      const reach = 80 * (bt(b, 'sail') ? 1.5 : 1);
      const partners = s.bands.filter((o) => {
        const oc = campOf(s, o);
        return o.id !== b.id && bandSize(s, o.id) >= 8 && !!oc && o.league === undefined && !royal(o) && (b.affinity[o.id] ?? 0) >= 0.4 && (o.affinity[b.id] ?? 0) >= 0.3 && Math.hypot(oc.x - c.x, oc.y - c.y) < reach;
      });
      if (!partners.length) continue;
      b.polity = 'league'; b.league = b.id;
      for (const o of partners) { o.league = b.id; if (!o.polity) o.polity = 'league'; }
      say(`${b.name} and ${partners.map((o) => o.name).join(', ')} swore to keep the peace of the market: a league, no raids among them and an open road for traders.`);
    }
    // era 6: a kingdom that takes tribute from many becomes an empire (iron or horses carry its reach);
    // a town of written law with no war king can be ruled by an assembly; herders on horseback, a horde
    if (b.polity === 'king' && (b.tributaries ?? 0) >= 2 && size >= 60 && (bt(b, 'iron') || bt(b, 'riding')) && r() < 0.05) {
      b.polity = 'empire';
      say(`${lead} of ${b.name} takes tribute from ${b.tributaries} peoples and sends governors to them: an empire.`);
    } else if ((!b.polity || b.polity === 'league') && bt(b, 'law') && bandEra(s, b) >= 5 && leadTemper(s, b) < 0.3 && (ways[WAY.trade] >= 0.3 || ways[WAY.field] >= 0.4) && r() < 0.05) {
      b.polity = 'republic';
      say(`The households of ${b.name} meet in assembly to make the law and choose who leads for a year: no one rules for life.`);
    } else if (!b.polity && bt(b, 'riding') && ways[WAY.herd] >= 0.35 && ways[WAY.war] >= 0.2 && c.structures.filter((t) => t.kind === 'field').length < 3 && r() < 0.06) {
      b.polity = 'riders';
      say(`${b.name} live from their herds and their horses now; ${lead} leads the riders, and the farming villages fear them.`);
    }
    // era 7: a king with a castle grants land to his fighters for service (feudal); one with law, money
    // and writing rules through paid officials instead (a crown)
    if ((b.polity === 'king' || b.polity === 'empire') && bt(b, 'castle') && (b.tributaries ?? 0) >= 1 && !bt(b, 'coinage') && r() < 0.05) {
      b.polity = 'feudal';
      say(`${lead} of ${b.name} grants land to the fighters for their service; the villages round about owe their lord a share and are kept safe.`);
    } else if ((b.polity === 'king' || b.polity === 'empire' || b.polity === 'feudal') && bt(b, 'law') && bt(b, 'coinage') && (bt(b, 'writing') || bt(b, 'alphabet')) && size >= 80 && r() < 0.04) {
      b.polity = 'crown';
      say(`${lead} of ${b.name} rules through paid officials who keep the accounts and the law: the crown, not the lords, holds the land.`);
    }
    // era 8: a crown with a standing army no longer needs the lords or the assembly
    if ((b.polity === 'crown' || b.polity === 'empire') && bt(b, 'army') && r() < 0.05) {
      b.polity = 'absolute';
      say(`${lead} of ${b.name} rules alone with a standing army behind the throne; the lords come to court and the old councils no longer meet.`);
    }
    // league members warm to each other
    if (b.league !== undefined) for (const o of s.bands) if (o.id < b.id && o.league === b.league && bandSize(s, o.id)) shiftAffinity(s, b.id, o.id, 0.02);
  }
}

// ── alliances (docs/PROGRESSION.md §7, track 4) ──────────────────────────────
//
// Settled neighbours who like each other and fear the same enemy swear to stand together, and the
// leading families seal it with a marriage when they have a son and a daughter to give. Allies do
// not raid each other, take a raid on one as a wrong to both, and a raider counts the strength of
// allies camped nearby before falling on a band. An alliance lasts while the two still trust each
// other: when feeling cools or a grudge grows between them, it is over.

/** The living bands a band is allied with. */
function alliesOf(s: Society, b: Band): Band[] {
  if (!b.allies?.length) return [];
  return b.allies.map((k) => s.bands[k]).filter((o) => o && bandSize(s, o.id) > 0);
}

function unally(a: Band, b: Band) {
  a.allies = a.allies?.filter((k) => k !== b.id); b.allies = b.allies?.filter((k) => k !== a.id);
  if (!a.allies?.length) a.allies = undefined;
  if (!b.allies?.length) b.allies = undefined;
}

/** Unmarried young adults of the leader's family (the leader's children and siblings, or the leader). */
function leaderKin(s: Society, b: Band): number[] {
  const L = b.leader ?? -1;
  if (L < 0 || !s.alive[L] || s.band[L] !== b.id) return [];
  const out: number[] = [];
  for (const j of members(s, b.id)) {
    if (s.partner[j] >= 0 || s.captive[j] >= 0 || s.age[j] < ADULT || s.age[j] > 35 * YEAR) continue;
    if (j === L || s.mother[j] === L || (s.partner[L] >= 0 && s.mother[j] === s.partner[L]) || (s.mother[L] >= 0 && s.mother[j] === s.mother[L])) out.push(j);
  }
  return out;
}

/** A marriage between the leading families: the bride goes to the groom's people. Returns '' if none. */
function sealMarriage(s: Society, a: Band, b: Band, day: number): string {
  const ka = leaderKin(s, a), kb = leaderKin(s, b);
  for (const i of ka) for (const j of kb) {
    if (s.sex[i] === s.sex[j] || Math.abs(s.age[i] - s.age[j]) > 12 * YEAR) continue;
    const wife = s.sex[i] === 0 ? i : j, husband = wife === i ? j : i;
    const from = s.band[wife], to = s.band[husband];
    for (const k of members(s, from)) if (k === wife || (s.mother[k] === wife && s.age[k] < ADULT)) { s.band[k] = to; s.visiting[k] = -1; set(s, k, Task.Return, `Going to live with ${s.bands[to].name}`); }
    rosterChanged(s);
    s.partner[wife] = husband; s.partner[husband] = wife;
    log(s, wife, day, `Married ${s.name[husband]} of ${s.bands[to].name} to seal the alliance, and went to live with his people.`);
    log(s, husband, day, `Married ${s.name[wife]} of ${s.bands[from].name} to seal the alliance.`);
    feel(s, wife, EMOTE.Love, 1); feel(s, husband, EMOTE.Love, 1);
    return `${s.name[wife]} of ${s.bands[from].name} married ${s.name[husband]} of ${s.bands[to].name} to seal it`;
  }
  return '';
}

/**
 * Once a season per band: vassals rebel or stay, rulers send armies, alliances are sworn against a
 * common enemy and end when trust fails.
 */
function diplomacyDaily(s: Society, w: WorldData, day: number) {
  const r = s.rng;
  for (const a of s.bands) {
    if (day % DAYS_PER_SEASON !== (a.id * 3 + 5) % DAYS_PER_SEASON) continue;
    const na = bandSize(s, a.id);
    const say = (text: string) => { const prev = s.cur; s.cur = a.id; event(s, day, text); s.cur = prev; };
    if (na) { rebellion(s, a, day); campaign(s, w, a, day); }
    // trust fails: the alliance is over (or the ally is gone)
    for (const k of [...(a.allies ?? [])]) {
      const b = s.bands[k];
      if (!b || !bandSize(s, k) || !na) { if (b) unally(a, b); else a.allies = a.allies?.filter((x) => x !== k); continue; }
      if (Math.min(a.affinity[k] ?? 0, b.affinity[a.id] ?? 0) < 0.05 || grudgeOf(a, k) >= 0.5 || grudgeOf(b, a.id) >= 0.5) {
        unally(a, b);
        say(`The alliance between ${a.name} and ${b.name} is over: they no longer trust each other.`);
      } else shiftAffinity(s, a.id, k, 0.015);
    }
    const ca = campOf(s, a);
    if (!ca || !ca.base || na < 8 || bandEra(s, a) < 2 || (a.allies?.length ?? 0) >= 3 || r() > 0.25) continue;
    // whom a band fears: one it holds a grudge against or hates, or a strong king nearby
    const sa = strength(s, a);
    const fears = (x: Band, o: Band, cx: Camp) => grudgeOf(x, o.id) >= 0.4 || (x.affinity[o.id] ?? 0) < -0.3 || (royal(o) && !!cx && strength(s, o) > strength(s, x));
    let best: Band | null = null, enemy: Band | null = null, bestScore = 0;
    for (const b of s.bands) {
      if (b.id === a.id || a.allies?.includes(b.id)) continue;
      const cb = campOf(s, b), nb = bandSize(s, b.id);
      if (!cb || !cb.base || nb < 8 || bandEra(s, b) < 2 || (b.allies?.length ?? 0) >= 3) continue;
      if ((a.affinity[b.id] ?? 0) < 0.45 || (b.affinity[a.id] ?? 0) < 0.45) continue;
      const d = Math.hypot(ca.x - cb.x, ca.y - cb.y);
      if (d > 100 * (bt(a, 'sail') ? 1.5 : 1)) continue;
      for (const x of s.bands) {
        if (x.id === a.id || x.id === b.id || !bandSize(s, x.id)) continue;
        const cx = campOf(s, x);
        if (!cx || Math.hypot(cx.x - ca.x, cx.y - ca.y) > 120) continue;
        // a shared enemy: feared by one, distrusted by the other
        if (!fears(a, x, cx) || !(fears(b, x, cx) || (b.affinity[x.id] ?? 0) < 0 || grudgeOf(b, x.id) > 0.2)) continue;
        const score = (a.affinity[b.id] ?? 0) * (1 - d / 160) * (1 + strength(s, x) / Math.max(1, sa));
        if (score > bestScore) { bestScore = score; best = b; enemy = x; }
      }
    }
    if (!best || !enemy) continue;
    (a.allies ??= []).push(best.id); (best.allies ??= []).push(a.id);
    shiftAffinity(s, a.id, best.id, 0.05);
    const wed = sealMarriage(s, a, best, day);
    say(`${a.name} and ${best.name} swore to stand together against ${enemy.name}${wed ? `; ${wed}` : ', and exchanged gifts'}.`);
  }
}

// ── campaigns, sieges and vassals (docs/PROGRESSION.md §7, track 4) ──────────
//
// A ruler with a war band (a king and what grows from one, or horse lords) can do more than raid: an
// army of half the able men marches on a neighbour with food for three weeks. An open village fights
// at once; a walled one is besieged: no one gets out to the fields, so its store runs down while the
// army eats through what it carried, and it either starves into surrender, is stormed, or outlasts
// them. A beaten people becomes a vassal (tiny ones are taken into the town) and sends tribute every
// harvest. Vassals throw off their overlord when it weakens, when a new ruler has just come to the
// throne, or when its army is away; old grudges make them readier.

const walledCamp = (c: Camp) => c.structures.some((t) => (t.kind === 'wall' || t.kind === 'palisade' || t.kind === 'castle') && t.progress >= 1);
const CAMPAIGN_DAYS = 30;

/** Allies of b camped near enough to come to its aid, and what they would add. */
function backing(s: Society, b: Band, cb: Camp): { help: number; names: string[] } {
  let help = 0;
  const names: string[] = [];
  for (const al of alliesOf(s, b)) { const c2 = campOf(s, al); if (c2 && Math.hypot(c2.x - cb.x, c2.y - cb.y) < 50) { help += 0.5 * strength(s, al); names.push(al.name); } }
  return { help, names };
}

/** Men others send to a's war on b: vassals owe their overlord a levy; allies who hate b too send theirs. */
function levies(s: Society, a: Band, b: Band): { help: number; names: string[] } {
  const ca = campOf(s, a);
  let help = 0;
  const names: string[] = [];
  if (!ca) return { help, names };
  for (const o of s.bands) {
    if (o.id === a.id || o.id === b.id) continue;
    const vassal = o.overlord === a.id;
    const ally = !!a.allies?.includes(o.id) && (grudgeOf(o, b.id) >= 0.3 || (o.affinity[b.id] ?? 0) < -0.2);
    if (!vassal && !ally) continue;
    const co = campOf(s, o);
    if (!co || !bandSize(s, o.id) || inSiege(s, o) || Math.hypot(co.x - ca.x, co.y - ca.y) > 90) continue;
    help += (vassal ? (grudgeOf(o, a.id) >= 0.5 ? 0.12 : 0.25) : 0.35) * strength(s, o); // a resentful vassal sends few
    names.push(o.name);
  }
  return { help, names };
}

function launchCampaign(s: Society, a: Band, b: Band, day: number, why: string): boolean {
  const ac = campOf(s, a);
  if (!ac || a.war || a.move || (a.party && a.party.members.length)) return false;
  const able: number[] = [];
  for (const i of members(s, a.id)) if (s.sex[i] === 1 && s.age[i] >= 16 * YEAR && s.age[i] < ELDER && s.health[i] > 0.6 && s.captive[i] < 0 && s.visiting[i] < 0 && s.pack[i] < 0) able.push(i);
  able.sort((x, y) => s.standing[y] + (s.estate[y] === EST.landless ? 0.3 : 0) - s.standing[x] - (s.estate[x] === EST.landless ? 0.3 : 0)); // younger sons with nothing to lose march first
  const men = able.slice(0, Math.min(40, Math.ceil(able.length * (bt(a, 'army') ? 0.66 : 0.5))));
  const need = men.length * 0.4 * CAMPAIGN_DAYS;
  if (men.length < 6 || ac.food + ac.dried < need + bandSize(s, a.id) * 2) return false;
  const fromFood = Math.min(ac.food, need);
  ac.food -= fromFood; ac.dried -= need - fromFood;
  a.war = { members: men, target: b.id, kind: 'conquest', start: day, struck: false, loot: { food: 0, goods: noGoods(), beasts: 0, species: -1 }, supply: CAMPAIGN_DAYS };
  a.lastRaid = day;
  markWay(a.culture, 'war', 0.2);
  const lead = men[0];
  for (const i of men) { s.visiting[i] = -1; set(s, i, Task.Raid, `On campaign against ${b.name}`); log(s, i, day, `Marched with the army of ${a.name} against ${b.name}.`); }
  const prev = s.cur; s.cur = a.id;
  event(s, day, `${a.leaderName ?? s.name[lead]} of ${a.name} sent an army of ${men.length} against ${b.name}${why}.`);
  s.cur = prev;
  return true;
}

/** Where a soldier stands round the camp under attack (outside the walls). */
function armyPost(W: War, i: number, tc: Camp): [number, number] {
  const k = Math.max(0, W.members.indexOf(i)), ang = (k / Math.max(1, W.members.length)) * Math.PI * 2;
  return [tc.x + Math.cos(ang) * 5, tc.y + Math.sin(ang) * 5];
}

/** The army is before the camp: an open village fights at once; behind walls, a siege. */
function armyArrives(s: Society, a: Band, b: Band, day: number) {
  const W = a.war, bc = campOf(s, b);
  if (!W || W.struck || W.siege !== undefined || !bc) return;
  const alive = W.members.filter((i) => s.alive[i] && s.band[i] === a.id);
  const here = alive.filter((i) => Math.hypot(s.x[i] - bc.x, s.y[i] - bc.y) < 9);
  if (here.length < alive.length * 0.6 && day - W.start < 8) return; // wait for the stragglers
  const prev = s.cur; s.cur = a.id;
  if (walledCamp(bc)) { W.siege = day; event(s, day, `The army of ${a.name} laid siege to ${b.name}; the gates were shut.`); }
  else battle(s, a, b, day, false);
  s.cur = prev;
}

/** A pitched fight (or the storming of the walls): bigger, better armed armies usually win; both bleed. */
function battle(s: Society, a: Band, b: Band, day: number, storm: boolean) {
  const W = a.war, bc = campOf(s, b);
  if (!W || !bc) return;
  const r = s.rng;
  const here = W.members.filter((i) => s.alive[i] && s.band[i] === a.id && Math.hypot(s.x[i] - bc.x, s.y[i] - bc.y) < 12);
  let m1 = 0, m2 = 0;
  for (const i of here) { m1 |= s.knows[i]; m2 |= s.knows2[i]; }
  const lev = levies(s, a, b);
  const att = here.length * arms(a, m1, m2, campOf(s, a)) + lev.help;
  const { help, names } = backing(s, b, bc);
  const def = strength(s, b) + help;
  const won = r() < att ** 1.5 / Math.max(0.1, att ** 1.5 + def ** 1.5);
  const hurt = (who: number, by: number) => { s.health[who] -= 0.45 + r() * 0.75; s.wounded[who] = day; s.woundedBy[who] = by; feel(s, who, EMOTE.Hurt, 1); };
  const theirs = Math.max(1, Math.round(def * (won ? 0.18 : 0.06)));
  for (let k = 0; k < theirs; k++) { const v = fighter(s, b.id, r); if (v >= 0) hurt(v, a.id); }
  const ours = Math.max(1, Math.round(here.length * (won ? 0.06 : 0.2)));
  for (let k = 0; k < ours && here.length; k++) hurt(here[Math.floor(r() * here.length)], b.id);
  W.struck = true;
  for (const i of W.members) if (s.alive[i] && s.band[i] === a.id) set(s, i, Task.Return, 'Home from the war');
  const aid = names.length ? `, though ${names.join(' and ')} came to their aid` : '';
  if (won) {
    for (const i of here) { s.standing[i] += 0.05; glad(s, i, GLAD.feast, 2); }
    const wit = lev.names.length ? ` with men from ${lev.names.slice(0, 3).join(' and ')}` : '';
    event(s, day, storm ? `${a.name}${wit} stormed the walls of ${b.name}${aid}.` : `${a.name}${wit} beat ${b.name} in battle before their homes${aid}.`);
    sack(s, a, b, bc, day, storm);
    submit(s, a, b, day);
  } else {
    event(s, day, storm ? `${a.name} tried to storm the walls of ${b.name} and were thrown back${aid}.` : `${b.name} met the army of ${a.name} and drove it off${aid}.`);
    shiftAffinity(s, a.id, b.id, -0.2);
    for (const i of members(s, b.id)) if (s.age[i] >= ADULT) s.standing[i] += 0.01;
  }
}

/** A beaten town is put to the torch: houses burn (more when the walls had to be stormed), and the records with them. */
function sack(s: Society, a: Band, b: Band, bc: Camp, day: number, storm: boolean) {
  const r = s.rng;
  if (r() > (storm ? 0.8 : 0.45)) return;
  const homes = bc.structures.filter((t) => t.progress >= 1 && BURNS.has(t.kind));
  if (homes.length < 2) return;
  const at = homes[Math.floor(r() * homes.length)];
  const { burnt, dead } = burn(s, b, bc, at.x, at.y, storm ? 0.6 : 0.4, day, 0.04);
  if (!burnt) return;
  const lost = b.records?.length ? Math.floor(b.records.length * (0.3 + r() * 0.4)) : 0;
  for (let k = 0; k < lost; k++) b.records!.splice(Math.floor(r() * b.records!.length), 1);
  event(s, day, `${a.name} set fire to ${b.name}: ${burnt} ${burnt > 1 ? 'buildings' : 'building'} burned${dead.length ? `, and ${dead.join(' and ')} with them` : ''}${lost ? `; ${lost} of their written records were lost in the flames` : ''}.`);
  addGrudge(s, b, a.id, 0.5);
}

/** What fire takes: houses (by their roof), granaries, tents, lean-tos, beds of boughs. */
const BURNS = new Set<StructureKind>(['house', 'longhouse', 'granary', 'tent', 'leanto', 'bed', 'windbreak', 'rack', 'pithouse', 'temple', 'market', 'smithy']);
/** How readily a structure catches: thatch and reed go up at once, shingles less, turf and flat clay roofs hardly. */
function catches(t: Structure): number {
  if (!BURNS.has(t.kind) || t.progress < 0.3) return 0;
  if (t.kind === 'pithouse') return 0.15;
  if (t.style === undefined) return t.kind === 'temple' || t.kind === 'market' || t.kind === 'smithy' ? 0.4 : 1;
  const roof = (t.style >> 5) & 7, wall = (t.style >> 2) & 7;
  const r = roof === 0 || roof === 2 ? 1 : roof === 4 ? 0.6 : 0.12; // thatch, reed / shingles / turf, flat
  return r * (wall === 2 || wall === 4 ? 0.6 : 1); // stone and brick walls stop it spreading inside
}

/**
 * Fire among a camp's structures, from (x, y): it takes what catches there and leaps roof to roof
 * (2.8 tiles at most) with chance `spread`. Burnt houses stand as blackened frames until rebuilt; a
 * granary takes the store with it. Someone may die in each burning home (`deadly`). Returns how many burned and who died.
 */
function burn(s: Society, b: Band, c: Camp, x: number, y: number, spread: number, day: number, deadly: number): { burnt: number; dead: string[] } {
  const r = s.rng;
  const lit = new Set<Structure>();
  const q: Structure[] = [];
  for (const t of c.structures) if (Math.hypot(t.x - x, t.y - y) < 1.6 && r() < catches(t)) { lit.add(t); q.push(t); }
  while (q.length) {
    const f = q.pop()!;
    for (const t of c.structures) if (!lit.has(t) && Math.hypot(t.x - f.x, t.y - f.y) < 2.8 && r() < spread * catches(t)) { lit.add(t); q.push(t); }
  }
  const dead: string[] = [];
  for (const t of lit) {
    if (t.kind === 'granary') { c.food *= 0.4; c.dried *= 0.4; }
    if (t.kind === 'tent') c.hides = Math.max(0, c.hides - 1);
    t.progress = t.kind === 'house' || t.kind === 'longhouse' || t.kind === 'granary' || t.kind === 'temple' || t.kind === 'market' || t.kind === 'smithy' ? 0.15 : 0;
    if ((t.kind === 'house' || t.kind === 'longhouse' || t.kind === 'pithouse' || t.kind === 'tent') && r() < deadly) {
      // the old and the small are slowest out
      let v = -1, worst = -1;
      for (const i of members(s, b.id)) if (s.alive[i] && s.health[i] > 0 && Math.hypot(s.x[i] - t.x, s.y[i] - t.y) < 4) { const w = (s.age[i] < 6 * YEAR || s.age[i] > 60 * YEAR ? 2 : 1) + r(); if (w > worst) { worst = w; v = i; } }
      if (v >= 0) { s.health[v] = -1; s.wounded[v] = day; s.woundedBy[v] = BURNT; dead.push(s.name[v]); }
    }
  }
  return { burnt: lit.size, dead };
}

/**
 * Once a day in a settled place: a spark from a hearth catches a roof. Crowded thatch in the dry
 * season burns; a well nearby helps put it out. After a great fire the town rebuilds in stone or
 * brick where it can (and roofs in turf or clay), which is how fire rules begin.
 */
function townFire(s: Society, w: WorldData, b: Band, day: number) {
  const c = s.camps[b.camp];
  if (!c || c.left >= 0 || !c.base) return;
  let homes = 0;
  for (const t of c.structures) if ((t.kind === 'house' || t.kind === 'longhouse') && t.progress >= 1) homes++;
  if (homes < 6) return;
  const ti = tileOf(w, c.x, c.y);
  const dry = ecoRef && ti >= 0 ? Math.max(0, 1 - ecoRef.soil[ti] * 2.2) : 0.5;
  const chance = 0.0008 * Math.min(4, homes / 8) * (0.3 + dry) * (c.structures.some((t) => t.kind === 'well' && t.progress >= 1) ? 0.6 : 1);
  if (s.rng() >= chance) return;
  const lit = c.structures.filter((t) => (t.kind === 'house' || t.kind === 'longhouse' || t.kind === 'granary') && t.progress >= 1 && catches(t) > 0.5);
  if (!lit.length) return;
  const at = lit[Math.floor(s.rng() * lit.length)];
  const { burnt, dead } = burn(s, b, c, at.x, at.y, 0.55 * (0.5 + dry), day, 0.025);
  if (!burnt) return;
  const great = burnt >= Math.max(4, homes * 0.3);
  if (great) {
    // rebuilt in what does not burn, where the land gives it
    c.land ??= landAround(w, ecoRef!.trees, c.x, c.y);
    const era = Math.max(5, bandEra(s, b));
    for (const t of c.structures) if (t.kind === 'house' && t.progress < 1 && t.style !== undefined) {
      let st = townForm(t.style, era, c.land);
      if (((st >> 5) & 7) === 0 && ((st >> 2) & 7) === 2) st = (st & ~(7 << 5)) | (1 << 5); // stone walls under turf, not thatch
      t.style = st;
    }
    b.fire = day;
  }
  event(s, day, great ? `A great fire swept through ${b.name}: ${burnt} buildings burned${dead.length ? `, and ${dead.join(' and ')} died in it` : ''}. They will rebuild in ${WALL_NAMES[(((c.structures.find((t) => t.kind === 'house' && t.progress < 1)?.style ?? 0) >> 2) & 7)]}.`
    : `Fire caught a roof in ${b.name}${burnt > 1 ? ` and spread: ${burnt} buildings burned` : ''}${dead.length ? `; ${dead.join(' and ')} died in it` : ''}.`);
}

/**
 * Once a day: in dry, windy weather a spark from the camp fire can catch the grass round it and run
 * off downwind as a wildfire (wildfire.ts). Rare; likelier in a drought and on dry grassland.
 */
function fireGetsAway(s: Society, w: WorldData, eco: Ecology, b: Band, day: number) {
  const c = s.camps[b.camp];
  if (!c || c.left >= 0 || c.fire <= 0) return;
  const ti = tileOf(w, c.x, c.y);
  if (ti < 0) return;
  const dry = dryness(eco, ti);
  if (dry < 0.3) return;
  if (s.rng() >= 0.004 * dry * dry * (c.base ? 0.5 : 1)) return; // a settled home keeps its fires in hearths and ovens
  const a = s.rng() * Math.PI * 2;
  const j = tileOf(w, c.x + Math.cos(a) * 2, c.y + Math.sin(a) * 2);
  if (j < 0 || !ignite(eco, j, 0.35)) return;
  event(s, day, first(s, 'wildfireCamp') ? `A spark from the fire of ${b.name} caught the dry grass, and the fire ran off on the wind. Fire is a tool, and a danger.` : `A fire got away from the camp of ${b.name} and ran off through the dry grass.`);
}

/**
 * A wildfire at the edge of a camp: it takes what catches (lean-tos, tents, thatch; see burn) and
 * the crops standing in the fields; people get out of its way, the slowest not always.
 */
function wildfireAtCamp(s: Society, w: WorldData, eco: Ecology, b: Band, day: number) {
  const c = s.camps[b.camp];
  if (!c || c.left >= 0) return;
  const R = c.base ? 4 : 2;
  let hit = -1;
  const cx = Math.floor(c.x), cy = Math.floor(c.y);
  for (let dy = -R; dy <= R && hit < 0; dy++) for (let dx = -R; dx <= R; dx++) {
    const x = cx + dx, y = cy + dy;
    if (x < 0 || y < 0 || x >= w.width || y >= w.height) continue;
    if (eco.fire[y * w.width + x] > 0.2) { hit = y * w.width + x; break; }
  }
  if (hit < 0) return;
  if (b.wildfire === day) return; // once a day is enough news
  b.wildfire = day;
  const hx = (hit % w.width) + 0.5, hy = Math.floor(hit / w.width) + 0.5;
  // crops in the fields burn where the fire runs
  let crops = 0;
  for (const t of c.structures) if (t.kind === 'field' && (t.grow ?? 0) > 0.3) {
    const fi = tileOf(w, t.x, t.y);
    if (fi >= 0 && (eco.fire[fi] > 0.1 || Math.hypot(t.x - hx, t.y - hy) < 2.5)) { t.grow = 0; crops++; }
  }
  const { burnt, dead } = burn(s, b, c, hx, hy, 0.5, day, 0.015);
  if (!burnt && !crops) {
    bandEvent(s, b.id, day, 'A grass fire came up to the camp; they beat it back with green branches.');
    return;
  }
  event(s, day, `A wildfire swept into the camp of ${b.name}${burnt ? `: ${burnt} ${burnt > 1 ? 'shelters and buildings' : 'shelter'} burned` : ''}${crops ? `${burnt ? ', and' : ':'} the crops in ${crops} ${crops > 1 ? 'fields' : 'field'} went up` : ''}${dead.length ? `; ${dead.join(' and ')} died in it` : ''}.`);
}

/** The beaten people submit: plunder for the army, then tribute every year (a tiny one is taken in). */
function submit(s: Society, a: Band, b: Band, day: number) {
  const W = a.war, bc = campOf(s, b);
  if (!W || !bc) return;
  W.struck = true;
  const take = 0.3;
  W.loot.food += (bc.food + bc.dried) * take; bc.food *= 1 - take; bc.dried *= 1 - take;
  const gb = goodsOf(bc);
  for (const k of GOOD_KEYS) { const m = gb[k] * 0.3; gb[k] -= m; W.loot.goods[k] += m; }
  for (const i of W.members) if (s.alive[i] && s.band[i] === a.id) set(s, i, Task.Return, 'Home from the war');
  addGrudge(s, b, a.id, 0.5);
  shiftAffinity(s, a.id, b.id, -0.15);
  // blood to avenge, or a holy war: a hard ruler may burn the place instead of taking tribute
  const grudge = Math.min(3, a.grudge?.[b.id] ?? 0);
  if (s.rng() < (0.02 + 0.08 * grudge + (holyWar(s, a, b) ? 0.25 : 0)) * Math.max(0, 0.8 * (1 + leadTemper(s, a))) && raze(s, a, b, bc, day)) return;
  const nb = bandSize(s, b.id), na = bandSize(s, a.id);
  if (nb <= 30 && nb <= na * 0.35 && bandEra(s, b) < 4) {
    event(s, day, `${a.name} took the land of ${b.name}; its ${nb} people were brought to live under ${a.leaderName ?? 'their rulers'}.`);
    joinBand(s, b, a, day, `Conquered by ${a.name}; we were brought to live in their town.`);
    return;
  }
  b.overlord = a.id; b.vassalSince = day;
  unally(a, b);
  // its own vassals now answer to the conqueror
  for (const o of s.bands) if (o.overlord === b.id) o.overlord = a.id;
  event(s, day, `${b.name} submitted to ${a.name} and will send tribute every harvest.`);
  crisis(s, b, 'conquest', day);
}

/**
 * Razed: the beaten town is burned from end to end and plundered; the young women and children the
 * army can drive off are taken as captives, and everyone else flees to the friendliest people within
 * reach, who take up their grudge. The home is left to fall into ruin (the stone stands roofless).
 * Returns false (no razing) when there is nowhere for the survivors to go.
 */
function raze(s: Society, a: Band, b: Band, bc: Camp, day: number): boolean {
  const W = a.war;
  if (!W) return false;
  const r = s.rng;
  // where the survivors can go: a people not under the conqueror, that does not hate them
  let to: Band | null = null, best = -Infinity;
  for (const o of s.bands) {
    if (o.id === a.id || o.id === b.id || o.outlaw || o.overlord === a.id || !bandSize(s, o.id)) continue;
    const oc = campOf(s, o);
    if (!oc) continue;
    const d = Math.hypot(oc.x - bc.x, oc.y - bc.y), aff = b.affinity[o.id] ?? 0;
    if (d > 90 || aff < -0.1 || (a.allies ?? []).includes(o.id)) continue;
    const sc = aff - d / 200;
    if (sc > best) { best = sc; to = o; }
  }
  if (!to) return false;
  // fire from end to end
  const lit = bc.structures.filter((t) => catches(t) > 0 && t.progress >= 0.3);
  let burnt = 0;
  const dead: string[] = [];
  for (let k = 0; k < 4 && lit.length; k++) {
    const at = lit[Math.floor(r() * lit.length)];
    const f = burn(s, b, bc, at.x, at.y, 0.9, day, 0.06);
    burnt += f.burnt; dead.push(...f.dead);
  }
  for (const t of bc.structures) if (durable(t) > 0 && t.progress < 0.45) t.progress = 0.45; // the roofs went; the stone stands
  if (b.records?.length) b.records.splice(0, Math.ceil(b.records.length * 0.7));
  // the store and the goods carried off
  W.loot.food += (bc.food + bc.dried) * 0.6; bc.food *= 0.4; bc.dried *= 0.4;
  const gb = goodsOf(bc);
  for (const k of GOOD_KEYS) { const m = gb[k] * 0.6; gb[k] -= m; W.loot.goods[k] += m; }
  // captives: young women and children not at the breast
  const pool = members(s, b.id).filter((i) => s.alive[i] && s.health[i] > 0.3 && s.captive[i] < 0 && s.age[i] >= 4 * YEAR && (s.age[i] < 13 * YEAR || (s.sex[i] === 0 && s.age[i] < 30 * YEAR)));
  const nTake = Math.min(pool.length, Math.round(bandSize(s, b.id) * 0.15));
  for (let k = 0; k < nTake; k++) {
    const c = pool.splice(Math.floor(r() * pool.length), 1)[0];
    for (const q of unpair(s, c)) { log(s, q, day, `${s.name[c]} was carried off by ${a.name}.`); feel(s, q, EMOTE.Grief, 1); }
    s.band[c] = a.id; rosterChanged(s); s.captive[c] = b.id; s.captiveDay[c] = day; s.visiting[c] = -1;
    s.standing[c] = Math.min(s.standing[c], -0.2);
    set(s, c, Task.Return, `Taken captive by ${a.name}`);
    log(s, c, day, `Taken captive when ${a.name} burned our town.`);
    feel(s, c, EMOTE.Grief, 1);
  }
  const fled = bandSize(s, b.id);
  bc.razed = a.name;
  for (const o of s.bands) if (o.overlord === b.id) o.overlord = a.id;
  event(s, day, `${a.name} razed ${b.name}: ${burnt} ${burnt === 1 ? 'building' : 'buildings'} burned${dead.length ? `, and ${dead.join(' and ')} with them` : ''}${nTake ? `, ${nTake} ${nTake === 1 ? 'was' : 'were'} carried off` : ''}, and the ${fled} left alive fled to ${to.name}.`);
  joinBand(s, b, to, day, `Our town was burned by ${a.name}; we fled to ${to.name}.`);
  // those who took them in remember who did it
  addGrudge(s, to, a.id, 1.2);
  shiftAffinity(s, a.id, to.id, -0.3);
  crisis(s, to, 'conquest', day);
  return true;
}

/** A siege day: the walls hold, the store runs down, the army eats what it carried. */
function siegeDay(s: Society, a: Band, day: number) {
  const W = a.war;
  if (!W || W.kind !== 'conquest' || W.siege === undefined || W.struck) return;
  const b = s.bands[W.target], bc = b && campOf(s, b);
  const prev = s.cur; s.cur = a.id;
  const done = (text: string) => { W.struck = true; for (const i of W.members) if (s.alive[i] && s.band[i] === a.id) set(s, i, Task.Return, 'Home from the war'); event(s, day, text); };
  if (!b || !bc || !bandSize(s, b.id)) { done(`The army of ${a.name} came home: there was no one left to besiege.`); s.cur = prev; return; }
  // no one gets out to the fields or the woods: the store is what they have
  bc.food *= 0.9; bc.dried *= 0.95;
  const nb = bandSize(s, b.id), left = bc.food + bc.dried + bc.meat;
  const r = s.rng;
  if (left < nb * 0.6 && r() < 0.35) { event(s, day, `${b.name} were starving behind their walls and opened the gates to ${a.name}.`); submit(s, a, b, day); }
  else if (r() < 0.06) battle(s, a, b, day, true);
  else if ((W.supply ?? 0) <= 0 || day - W.siege > 30) done(`${a.name} lifted the siege of ${b.name}: their food was gone and the walls still stood.`);
  s.cur = prev;
}

/** A ruler with a war band looks for a neighbour to bring under: a grudge, an enemy, or ore it lacks. */
function campaign(s: Society, w: WorldData, a: Band, day: number) {
  const ca = campOf(s, a), na = bandSize(s, a.id);
  if (!ca || !ca.base || ca.left >= 0 || a.war || a.overlord !== undefined || na < 30 || (!royal(a) && a.polity !== 'riders' && !(a.chief && bandEra(s, a) >= 5))) return; // kings, horse lords, and the war chiefs of towns
  if (day - (a.lastRaid ?? -999) < 3 * DAYS_PER_YEAR || hunger(s, a) > 0.3) return;
  const r = s.rng;
  const reach = 90 * (bt(a, 'riding') ? 1.3 : 1) * (bt(a, 'wheel') ? 1.15 : 1);
  ca.ore ??= oreNear(w.ore, w.width, w.height, ca.x, ca.y, 10);
  // the army that would march: about half the able men (two thirds with a standing army), armed as they are
  let men = 0, m1 = 0, m2 = 0;
  for (const i of members(s, a.id)) { if (s.sex[i] === 1 && s.age[i] >= 16 * YEAR && s.age[i] < ELDER && s.health[i] > 0.6) men++; m1 |= s.knows[i]; m2 |= s.knows2[i]; }
  const sa = Math.min(40, Math.ceil(men * (bt(a, 'army') ? 0.66 : 0.5))) * arms(a, m1, m2, ca);
  let best: Band | null = null, bestScore = 0, why = '';
  for (const b of s.bands) {
    if (b.id === a.id || b.overlord === a.id || a.allies?.includes(b.id) || (a.league !== undefined && a.league === b.league)) continue;
    const cb = campOf(s, b), nb = bandSize(s, b.id);
    if (!cb || nb < 8 || !cb.base) continue;
    const d = Math.hypot(ca.x - cb.x, ca.y - cb.y);
    if (d > reach) continue;
    const aff = a.affinity[b.id] ?? 0, g = grudgeOf(a, b.id);
    if (aff > 0.3) continue;
    cb.ore ??= oreNear(w.ore, w.width, w.height, cb.x, cb.y, 10);
    const ore = (cb.ore & ORE.Tin && !(ca.ore & ORE.Tin)) ? 'tin' : (cb.ore & ORE.Copper && !(ca.ore & ORE.Copper)) ? 'copper' : (cb.ore & ORE.Iron && !(ca.ore & ORE.Iron) && bt(a, 'iron')) ? 'iron' : '';
    const holy = holyWar(s, a, b);
    const motive = Math.min(1.5, g) + Math.max(0, -aff) + (ore ? 0.5 : 0) + (b.overlord !== undefined ? 0 : 0.1) + (holy ? 0.5 : 0);
    if (motive < 0.4) continue;
    // a walled town is not stormed but starved: what matters is holding the field round it
    const odds = (sa + levies(s, a, b).help) / Math.max(0.5, strength(s, b) * (walledCamp(cb) ? 0.55 : 1) + backing(s, b, cb).help);
    if (odds < (leadTemper(s, a) > 0.3 ? 1 : 1.25)) continue;
    const score = motive * Math.min(3, odds) * (1 - d / (reach * 1.2));
    if (score > bestScore) { bestScore = score; best = b; why = holy ? ` against the unbelievers, for ${faithOf(s, a)!.name}` : g >= 0.5 ? ' to settle an old score' : ore ? ` for the ${ore} in their hills` : aff < -0.2 ? ', an old enemy' : ''; }
  }
  if (!best) return;
  const fierce = Math.max(0.15, 1 + 0.9 * leadTemper(s, a));
  if (r() < 0.25 * fierce) launchCampaign(s, a, best, day, why);
}

/** A band's place among the others, for the Bands view: allies, overlord, vassals, a war on. */
export function bandTies(s: Society, b: Band): string {
  const name = (k: number) => s.bands[k]?.name ?? '?';
  const out: string[] = [];
  const allies = (b.allies ?? []).filter((k) => bandSize(s, k) > 0);
  if (allies.length) out.push(`Allied with ${allies.map(name).join(', ')}`);
  if (b.overlord !== undefined) out.push(`Vassal of ${name(b.overlord)}`);
  const vassals = s.bands.filter((o) => o.overlord === b.id && bandSize(s, o.id) > 0);
  if (vassals.length) out.push(`Overlord of ${vassals.map((o) => o.name).join(', ')}`);
  const W = b.war;
  if (W && W.kind === 'conquest' && !W.struck) out.push(W.siege !== undefined ? `Besieging ${name(W.target)}` : `Army marching on ${name(W.target)}`);
  for (const o of s.bands) if (o.war && o.war.kind === 'conquest' && !o.war.struck && o.war.target === b.id) out.push(o.war.siege !== undefined ? `Besieged by ${o.name}` : `${o.name} march on them`);
  return out.join(' • ');
}

/** A vassal weighs throwing off its overlord: readier when it is angry, strong, and the overlord is not. */
function rebellion(s: Society, b: Band, day: number) {
  if (b.overlord === undefined) return;
  const o = s.bands[b.overlord];
  const say = (text: string) => { const prev = s.cur; s.cur = b.id; event(s, day, text); s.cur = prev; };
  if (!o || !bandSize(s, o.id)) { b.overlord = undefined; say(`${b.name} owe tribute to no one now: ${o?.name ?? 'their overlord'} are no more.`); return; }
  const cb = campOf(s, b);
  if (!cb) return;
  const sb = strength(s, b) + backing(s, b, cb).help, so = strength(s, o) * (o.war ? 0.6 : 1);
  const angry = grudgeOf(b, o.id) + Math.max(0, -(b.affinity[o.id] ?? 0));
  const newRuler = (o.reignFrom ?? -999) > day - 2 * DAYS_PER_YEAR || !!o.regency;
  const fierce = Math.max(0.15, 1 + 0.9 * leadTemper(s, b));
  const p = 0.15 * (angry > 0.3 ? 1 : 0.25) * Math.min(2, sb / Math.max(0.5, so)) * (newRuler ? 2.5 : 1) * fierce * (holyWar(s, b, o) ? 1.8 : 1);
  if (sb < so * 0.5 || s.rng() > p) {
    // long loyalty softens the yoke
    if (day - (b.vassalSince ?? day) > 20 * DAYS_PER_YEAR) shiftAffinity(s, b.id, o.id, 0.01);
    return;
  }
  b.overlord = undefined; b.vassalSince = undefined;
  addGrudge(s, o, b.id, 0.6);
  shiftAffinity(s, b.id, o.id, -0.2);
  say(`${b.name} threw off the rule of ${o.name}${newRuler ? `, with a new ruler hardly on the throne there` : o.war ? ' while its army was away' : ''}, and send no more tribute.`);
}

/**
 * Writing keeps what is known: once a band writes, every discovery any member holds goes into its
 * records, and whoever lacks one can learn it there (slowly, from the few who read). Without
 * writing, knowledge lives only in people and dies with the last who knew it.
 */
function records(s: Society, day: number) {
  for (const b of s.bands) {
    if (!bt(b, 'writing')) continue;
    const rec = (b.records ??= []);
    const kept = new Set(rec);
    for (let k = 0; k < ALL_KNOWLEDGE.length; k++) if ((b.known[k] ?? -1) >= 0 && !kept.has(k)) {
      for (const i of members(s, b.id)) if (s.alive[i] && s.band[i] === b.id && hasK(s, i, k)) { rec.push(k); kept.add(k); break; }
    }
    if (!rec.length) continue;
    // few read the old signs; with an alphabet many can, and a school teaches every child
    const read = (bt(b, 'printing') ? 0.15 : bt(b, 'school') ? 0.08 : bt(b, 'alphabet') ? 0.05 : 0.02) + (bt(b, 'monastery') ? 0.03 : 0) + 0.02 * (b.crafts?.[CRAFT.scholar] ?? 0);
    for (let i = 0; i < s.n; i++) {
      if (!s.alive[i] || s.band[i] !== b.id || s.age[i] < 12 * YEAR || s.rng() > read) continue;
      const k = rec[Math.floor(s.rng() * rec.length)];
      if (!hasK(s, i, k)) { giveK(s, i, k); log(s, i, day, `Learned ${ALL_KNOWLEDGE[k].name.toLowerCase()} from the records.`); }
    }
  }
}

// ── culture: ways, house form, layout (docs/PROGRESSION.md §2–3) ─────────────

/** samples of what adults are doing since the last daily update: [adults, fish, hunt, knap, tend] */
function tallyWays(s: Society) {
  const b = s.bands[s.cur];
  if (!b) return;
  const t = (b.tally ??= [0, 0, 0, 0, 0]);
  for (let i = 0; i < s.n; i++) {
    if (!member(s, i) || s.age[i] < ADULT || s.task[i] === Task.Sleep) continue;
    t[0]++;
    const k = s.task[i];
    if (k === Task.Fish) t[1]++; else if (k === Task.Hunt || k === Task.Scavenge || k === Task.Dry) t[2]++; else if (k === Task.Knap && s.craft[i] !== CRAFT.priest && s.craft[i] !== CRAFT.trader) t[3]++; else if (k === Task.Tend) t[4]++; // priests and traders show in faith and trade, not craft
  }
}

/** Once a day: each band's ways drift toward what it did today (and what it has built and keeps). */
function cultureDaily(s: Society) {
  for (const b of s.bands) {
    b.culture ??= newCulture();
    const t = b.tally;
    const c = campOf(s, b);
    if (!t || !t[0] || !c) { b.tally = undefined; continue; }
    const share = (k: number) => t[k] / t[0];
    const has = (k: StructureKind) => c.structures.some((x) => x.kind === k && x.progress >= 1);
    const fields = c.structures.filter((x) => x.kind === 'field').length;
    const now = new Array(8).fill(0);
    now[WAY.sea] = share(1) * 3;
    now[WAY.hunt] = share(2) * 3;
    now[WAY.field] = Math.min(1, fields / 5);
    now[WAY.herd] = Math.min(1, (c.herd?.n ?? 0) / 10);
    now[WAY.craft] = share(3) * 2 + (has('kiln') ? 0.25 : 0) + (has('smithy') ? 0.4 : 0);
    now[WAY.faith] = (has('shrine') ? 0.5 : 0) + (stoneNear(s, c.x, c.y, 20) ? 0.3 : 0);
    // war and trade are deeds (markWay), and fade toward nothing between them
    now[WAY.war] = 0; now[WAY.trade] = 0;
    driftWays(b.culture, now, DAYS_PER_YEAR);
    b.tally = undefined;
  }
}

/** The form this band's houses take: chosen the first time it builds them, from the land round its home. */
function houseForm(s: Society, w: WorldData, b: Band, c: Camp, day: number) {
  const k = (b.culture ??= newCulture());
  if (k.house) return k.house;
  const land = landAround(w, ecoRef!.trees, c.x, c.y);
  k.house = chooseHouse(land, s.rng, k.planPref);
  if (k.layout === undefined) {
    k.layout = chooseLayout(land, k, s.rng);
    k.rowAngle = land.waterAngle + Math.PI / 2;
  }
  const f = k.house;
  const prev = s.cur; s.cur = b.id;
  event(s, day, `${b.name} built their first house: ${PLAN_NAMES[f.plan]}, of ${WALL_NAMES[f.wall]} under ${ROOF_NAMES[f.roof]}, set ${['round an open space', 'in a row along the water', 'in family yards', 'spread among the fields'][k.layout]}.`);
  s.cur = prev;
  return f;
}

/** The style a new house is built in: the band's form, as its era builds it. */
function houseStyle(s: Society, w: WorldData, b: Band, c: Camp): number {
  const st = encodeForm(houseForm(s, w, b, c, dayNow)), era = bandEra(s, b);
  if (era < 5 || !ecoRef) return st;
  c.land ??= landAround(w, ecoRef.trees, c.x, c.y);
  return townForm(st, era, c.land);
}

/** Where a new house goes, by the band's layout (null: where the old shelter stood). */
function houseSlot(s: Society, w: WorldData, b: Band, c: Camp, owner: number): { x: number; y: number } | null {
  const k = b.culture;
  if (!k || k.layout === undefined || k.layout === Layout.Ring) return null;
  const homes = c.structures.filter((t) => t.kind === 'house' || t.kind === 'longhouse').length;
  const free = (x: number, y: number, gap: number) => {
    const t = tileOf(w, x, y);
    if (t < 0 || !dryGround(w, x, y, 1) || w.terrain[t] >= 2) return false; // the whole footprint on dry ground, not astride a stream
    if (c.structures.some((o) => o.kind !== 'bed' && o.kind !== 'windbreak' && o.kind !== 'leanto' && o.kind !== 'tent' && o.kind !== 'pithouse' && Math.hypot(o.x - x, o.y - y) < (o.kind === 'field' ? 2.8 : gap))) return false;
    if (s.marks.some((m) => m.kind === 'grave' && Math.hypot(m.x - x, m.y - y) < 2)) return false;
    return reachable(w, c.x, c.y, x, y, START_KNOWLEDGE);
  };
  if (k.layout === Layout.Row) {
    // houses side by side along the shore or bank, facing the water; a second row behind the first
    const a = k.rowAngle ?? 0, inward = a + Math.PI / 2; // away from the water side is the row's back
    for (let n = homes; n < homes + 16; n++) {
      const row = Math.floor(n / 10), m = n % 10;
      const along = (m % 2 ? 1 : -1) * (1.3 + 2.4 * Math.floor(m / 2));
      const back = 1.2 + row * 3;
      const x = c.x + Math.cos(a) * along + Math.cos(inward) * back, y = c.y + Math.sin(a) * along + Math.sin(inward) * back;
      if (free(x, y, 2)) return { x, y };
      const x2 = c.x + Math.cos(a) * along - Math.cos(inward) * back, y2 = c.y + Math.sin(a) * along - Math.sin(inward) * back;
      if (free(x2, y2, 2)) return { x: x2, y: y2 };
    }
    return null;
  }
  if (k.layout === Layout.Cluster) {
    // family yards: kin build round a shared yard; each line has its own
    const line = owner >= 0 ? (s.mother[owner] >= 0 ? s.mother[owner] : owner) : 0;
    const yard = Math.floor(hash2(line, b.id, 41) * 5);
    const ya = (yard / 5) * Math.PI * 2 + hash2(b.id, 2, 42), yx = c.x + Math.cos(ya) * 5.5, yy = c.y + Math.sin(ya) * 5.5;
    for (let q = 0; q < 12; q++) {
      const aa = s.rng() * Math.PI * 2, d = 1.4 + s.rng() * 0.8;
      const x = yx + Math.cos(aa) * d, y = yy + Math.sin(aa) * d;
      if (free(x, y, 1.9)) return { x, y };
    }
    return null;
  }
  if (k.layout === Layout.Street) {
    // a planned street: houses in rows on both sides of two lanes that cross at the centre
    const a = k.rowAngle ?? 0;
    for (let n = 0; n < 48; n++) {
      const lane = n % 2, side = (n >> 1) % 2 ? 1 : -1, step = 1 + (n >> 2);
      const along = (step % 2 ? 1 : -1) * (2 + 2.4 * Math.floor(step / 2));
      const la = a + lane * Math.PI / 2;
      const x = c.x + Math.cos(la) * along + Math.cos(la + Math.PI / 2) * side * 1.8, y = c.y + Math.sin(la) * along + Math.sin(la + Math.PI / 2) * side * 1.8;
      if (free(x, y, 2)) return { x, y };
    }
    return null;
  }
  // spread among the fields: farmsteads a field's width apart
  for (let q = 0; q < 30; q++) {
    const aa = s.rng() * Math.PI * 2, d = 4.5 + s.rng() * 6;
    const x = c.x + Math.cos(aa) * d, y = c.y + Math.sin(aa) * d;
    if (free(x, y, 3)) return { x, y };
  }
  return null;
}

// ── outbreaks ──────────────────────────────────────────────────────────────
//
// Most illness is the everyday kind (per person, above). Now and then a sickness runs through a
// whole band for a month or so: rare among small bands that move often, common in big villages living
// beside their beasts and their own waste, and carried between bands by visitors, traders and
// gatherings. Those who live through one are safe from the next for some years.

const COMMON_AGES: Ill['ages'] = [0.12, 0.06, 0.06, 0.2];
/** New sicknesses as they appear: the everyday kind and the childhood kind (names not yet used are taken first). */
const NEW_ILLS: { name: string; kind: 'common' | 'child'; ages: Ill['ages']; sev: [number, number] }[] = [
  { name: 'the shaking fever', kind: 'common', ages: COMMON_AGES, sev: [0.6, 1.4] },
  { name: 'the coughing sickness', kind: 'common', ages: [0.12, 0.04, 0.05, 0.25], sev: [0.6, 1.3] },
  { name: 'the bloody flux', kind: 'common', ages: [0.16, 0.06, 0.06, 0.2], sev: [0.7, 1.5] },
  { name: 'the spotted sickness', kind: 'child', ages: [0.3, 0.12, 0.03, 0.08], sev: [0.8, 1.5] },
  { name: 'the wasting sickness', kind: 'common', ages: [0.08, 0.05, 0.07, 0.2], sev: [0.6, 1.2] },
  { name: 'the red rash', kind: 'child', ages: [0.25, 0.1, 0.02, 0.05], sev: [0.7, 1.3] },
  { name: 'the sweating sickness', kind: 'common', ages: [0.06, 0.05, 0.1, 0.15], sev: [0.8, 1.6] },
  { name: 'the whooping cough', kind: 'child', ages: [0.35, 0.06, 0.01, 0.04], sev: [0.7, 1.2] },
  { name: 'the throat sickness', kind: 'child', ages: [0.2, 0.15, 0.03, 0.05], sev: [0.7, 1.3] },
  { name: 'the swelling sickness', kind: 'common', ages: [0.1, 0.06, 0.06, 0.18], sev: [0.6, 1.2] },
];
const MAX_ILLS = 32;

function newIll(s: Society, b: Band, day: number, ill: Omit<Ill, 'first' | 'origin' | 'outbreaks' | 'dead'>): number {
  s.ills.push({ ...ill, first: day, origin: b.name, outbreaks: 0, dead: 0 });
  return s.ills.length - 1;
}

/** What breaks out in a band of itself: a city's plague, a pox from its beasts, the marsh fever,
 *  one of the sicknesses already going round the island, or (now and then) a new one. */
function whichIll(s: Society, b: Band, day: number, marsh: boolean): number {
  const r = s.rng, c = campOf(s, b);
  const find = (f: (x: Ill) => boolean) => s.ills.findIndex(f);
  const full = s.ills.length >= MAX_ILLS;
  if (marsh) {
    const k = find((x) => x.kind === 'marsh');
    return k >= 0 || full ? k : newIll(s, b, day, { name: 'the marsh fever', kind: 'marsh', severity: 0.7, ages: [0.2, 0.05, 0.015, 0.06] });
  }
  if (bandEra(s, b) >= 6 && bandSize(s, b.id) >= 100 && r() < 0.2) {
    // a city's rats, fleas and crowding: the great dying, which then travels the roads
    const k = find((x) => x.kind === 'plague');
    if (k >= 0 || full) return k;
    return newIll(s, b, day, { name: 'the plague', kind: 'plague', severity: 2.2 + r() * 0.8, ages: COMMON_AGES });
  }
  // beasts penned beside the houses pass their sicknesses on: once per kind of beast
  if (c?.herd && c.herd.n >= 4 && !full && r() < 0.35) {
    const beasts = HERD_NAMES[SPECIES[c.herd.species].key] ?? 'beasts';
    const name = `the ${beasts === 'cattle' ? 'cow' : beasts === 'pigs' ? 'swine' : beasts === 'goats' ? 'goat' : beasts} pox`;
    const k = find((x) => x.name === name);
    if (k < 0) return newIll(s, b, day, { name, kind: 'pox', severity: 1.2 + r() * 0.6, ages: [0.18, 0.1, 0.08, 0.25] });
  }
  const going = s.ills.map((x, k) => (x.kind === 'common' || x.kind === 'child' || x.kind === 'pox' ? k : -1)).filter((k) => k >= 0);
  if (going.length && (full || r() < 0.75)) return going[Math.floor(r() * going.length)];
  const fresh = NEW_ILLS.filter((t) => find((x) => x.name === t.name) < 0);
  if (!fresh.length) return going.length ? going[Math.floor(r() * going.length)] : -1;
  const t = fresh[Math.floor(r() * Math.min(3, fresh.length))]; // roughly in order
  return newIll(s, b, day, { name: t.name, kind: t.kind, severity: t.sev[0] + r() * (t.sev[1] - t.sev[0]), ages: t.ages });
}

function catchSickness(s: Society, b: Band, from: Band | null, day: number, marsh = false) {
  if (b.sick || day < (b.immune ?? 0) || bandSize(s, b.id) === 0) return;
  const r = s.rng;
  if (from && faithOf(s, b)?.tenet === 'purity' && r() < 0.4) return; // washing, and keeping the sick apart
  const known = s.ills.length;
  const k = from?.sick ? from.sick.ill ?? -1 : whichIll(s, b, day, marsh);
  const ill = k >= 0 ? s.ills[k] : undefined;
  // only those who have not had it can catch it: where nearly everyone has, it hardly takes hold
  if (ill) {
    let n = 0, open = 0;
    for (const i of members(s, b.id)) if (member(s, i)) { n++; if (!((s.had[i] >>> k) & 1)) open++; }
    if (n && open / n < 0.2) { b.immune = day + DAYS_PER_YEAR / 2; return; }
    ill.outbreaks++;
  }
  const name = ill?.name ?? from?.sick?.name ?? 'a fever';
  const sev = ill?.severity ?? from?.sick?.severity ?? 1;
  b.sick = { name, ill: k >= 0 ? k : undefined, start: day, until: day + (ill?.kind === 'plague' ? 30 : ill?.kind === 'marsh' ? 15 : 20) + Math.floor(r() * 20), dead: 0, severity: sev * (from ? 0.8 + r() * 0.3 : 0.85 + r() * 0.3) };
  const prev = s.cur; s.cur = b.id; // only to name the band in the chronicle (the context stays)
  const Name = `${name[0].toUpperCase()}${name.slice(1)}`;
  event(s, day, from ? `${Name} came to ${b.name} from ${from.name}.`
    : s.ills.length > known ? (ill?.kind === 'pox' ? `A sickness never seen before came from the penned beasts of ${b.name}: ${name}.` : ill?.kind === 'marsh' ? `A fever came up from the marshes in the summer heat: ${name}.` : `A sickness never seen before broke out among ${b.name}: ${name}.`)
    : `${Name} broke out among ${b.name}.`);
  for (const i of members(s, s.cur)) if (member(s, i) && r() < 0.2) feel(s, i, EMOTE.Hurt);
  s.cur = prev;
}

/** The summer fever of warm marshes: a camp within a few tiles of marsh, bog or mangrove in warm country. */
function marshy(w: WorldData, c: Camp): boolean {
  const t0 = tileOf(w, c.x, c.y);
  if (t0 < 0 || w.temperature[t0] < 0.55) return false;
  for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) {
    const t = tileOf(w, c.x + dx, c.y + dy);
    if (t >= 0 && (w.biome[t] === Biome.Marsh || w.biome[t] === Biome.Bog || w.biome[t] === Biome.Mangrove)) return true;
  }
  return false;
}

function epidemics(s: Society, w: WorldData, day: number) {
  const r = s.rng;
  for (const b of s.bands) {
    const size = bandSize(s, b.id);
    if (!size) { b.sick = null; continue; }
    if (b.sick) {
      if (day >= b.sick.until) {
        const prev = s.cur; s.cur = b.id; // only to name the band in the chronicle (the context stays)
        event(s, day, `${b.sick.name.startsWith('the ') ? `The ${b.sick.name.slice(4)}` : `The ${b.sick.name.replace(/^an? /, '')}`} has passed from ${b.name}${b.sick.dead ? `; ${b.sick.dead} died of it` : ', and no one died of it'}.`);
        s.cur = prev;
        const dead = b.sick.dead, k = b.sick.ill;
        // those who lived through it are safe from it for life
        if (k !== undefined && s.ills[k]) { s.ills[k].dead += dead; for (const i of members(s, b.id)) if (member(s, i)) s.had[i] |= 1 << k; }
        b.sick = null; b.immune = day + 6 * DAYS_PER_YEAR + Math.floor(r() * 4 * DAYS_PER_YEAR); // a respite: a band that has just been through one is left alone for years (any more and they do not grow)
        if (dead >= 3) crisis(s, b, 'plague', day);
      }
      continue;
    }
    // crowding, beasts and settled filth breed it: a village of 40 sees one every ten years or so, a band of 15 hardly ever
    const c = campOf(s, b);
    const herd = c?.herd && c.herd.n > 0 ? 1.5 : 1;
    const settled = c?.structures.some((t) => t.kind === 'house' || t.kind === 'longhouse') ? 1 : 0.6;
    const water = bt(b, 'aqueduct') ? 0.5 : 1; // clean water and drains
    const p = Math.min(3, (size / 40) ** 2) * herd * settled * water / (10 * DAYS_PER_YEAR);
    if (r() < p) catchSickness(s, b, null, day);
    // the marsh fever rises in the summer heat round warm marshes, most years (the children who
    // have not had it yet keep it going)
    else if (c && phaseNow > 0.35 && phaseNow < 0.7 && day % 5 === b.id % 5 && marshy(w, c) && r() < 0.06) catchSickness(s, b, null, day, true);
  }
  // healing herbs: found by those who nurse the sick, or by long-practised gatherers
  for (const b of s.bands) {
    const size = bandSize(s, b.id);
    if (!size) continue;
    const prev = s.cur; s.cur = b.id; // only to name the band in the chronicle (the context stays)
    let mask = 0, mask2 = 0;
    for (const j of members(s, s.cur)) if (member(s, j)) { mask |= s.knows[j]; mask2 |= s.knows2[j]; }
    if (!(mask2 & K2.herbs) && knows(mask, K.tending) && r() < (b.sick ? 1 / 40 : 1 / (12 * DAYS_PER_YEAR))) {
      let who = -1;
      for (const j of members(s, s.cur)) if (member(s, j) && s.age[j] >= 25 * YEAR && (who < 0 || s.age[j] > s.age[who])) who = j;
      if (who >= 0) learn2(s, who, K2.herbs, day, b.sick ? 'nursed the sick with willow bark and bitter roots, and found which of them eased the fever' : 'learned which barks, roots and leaves ease a fever or close a wound');
    }
    s.cur = prev;
  }
}


/**
 * Once a day: war parties come home (plunder into the stores) or give up; captives settle in,
 * escape or are freed; wrongs fade; new raids are planned; and some feuds end with a blood price.
 */
function feuds(s: Society, day: number) {
  const r = s.rng;
  const live = s.bands.filter((b) => bandSize(s, b.id) > 0);
  for (const a of live) {
    // old wrongs fade: a feud outlives its first quarrel by about a generation (half in ~12 years)
    if (a.grudge) for (let k = 0; k < a.grudge.length; k++) if (a.grudge[k]) { a.grudge[k] *= 0.9985; if (a.grudge[k] < 0.05) a.grudge[k] = 0; }
    const W = a.war, ac = campOf(s, a);
    if (!W) continue;
    const alive = W.members.filter((i) => s.alive[i] && s.band[i] === a.id);
    if (!alive.length || !ac) { a.war = null; continue; }
    if (W.kind === 'conquest' && !W.struck) {
      W.supply = (W.supply ?? 0) - 1;
      if (W.supply > 0) for (const i of alive) s.energy[i] = Math.max(s.energy[i], 0.55);
      if (W.siege !== undefined) { siegeDay(s, a, day); continue; }
    }
    if (!W.struck && (day - W.start > (W.kind === 'conquest' ? 20 : 10) || !campOf(s, s.bands[W.target]))) {
      for (const i of alive) set(s, i, Task.Return, 'The raid came to nothing');
      event(s, day, `The war party of ${a.name} came home without a fight.`);
      a.war = null; continue;
    }
    if (W.struck && (alive.some((i) => Math.hypot(s.x[i] - ac.x, s.y[i] - ac.y) < 4) || day - W.start > (W.kind === 'conquest' ? 50 : 14))) {
      // the sickness of the beaten home comes back with the warriors
      const tb = s.bands[W.target];
      if (tb?.sick && s.rng() < 0.6) catchSickness(s, a, tb, day);
      ac.food += W.loot.food;
      const g = goodsOf(ac);
      for (const k of GOOD_KEYS) g[k] = Math.min(GOOD_CAP[k] * 1.5, g[k] + W.loot.goods[k]);
      if (W.loot.beasts && W.loot.species >= 0) {
        const herds = members(s, a.id).some((i) => s.alive[i] && s.band[i] === a.id && s.knows2[i] & K2.herding);
        if (herds && ac.base && (!ac.herd || ac.herd.species === W.loot.species)) { ac.herd ??= { species: W.loot.species, n: 0 }; ac.herd.n += W.loot.beasts; }
        else ac.meat += W.loot.beasts * Math.min(SPECIES[W.loot.species].mass * 0.4, 60) * MEAT;
      }
      a.war = null;
    }
  }
  // captives
  for (let i = 0; i < s.n; i++) {
    if (!s.alive[i] || s.captive[i] < 0) continue;
    const from = s.bands[s.captive[i]], held = day - s.captiveDay[i];
    const young = s.age[i] - held < 12 * YEAR;
    // children grow up as members; adults are let be after a few years, or once they have a partner here
    const thrall = !young && s.bands[s.band[i]]?.chief; // a chief's household keeps its captives as thralls
    if ((!thrall && held > (young ? 2 : 5) * DAYS_PER_YEAR) || (young && held > 2 * DAYS_PER_YEAR) || (s.partner[i] >= 0 && s.band[s.partner[i]] === s.band[i] && held > DAYS_PER_YEAR)) {
      s.captive[i] = -1;
      log(s, i, day, `No longer a captive: one of ${s.bands[s.band[i]].name} now.`);
      continue;
    }
    // an adult may slip away home, if home is near enough to find
    const fc = from && bandSize(s, from.id) > 0 ? campOf(s, from) : undefined;
    if (fc && !young && s.partner[i] < 0 && Math.hypot(fc.x - s.x[i], fc.y - s.y[i]) < 90 && r() < 0.006) {
      const held2 = s.bands[s.band[i]];
      s.band[i] = from.id; rosterChanged(s); s.captive[i] = -1; s.defected[i] = day;
      set(s, i, Task.Return, `Escaped from ${held2.name}`);
      log(s, i, day, `Escaped from ${held2.name} and found the way home.`);
      event(s, day, `${s.name[i]} escaped from ${held2.name} and came home to ${from.name}.`);
      glad(s, i, GLAD.free, 10);
    }
  }
  // tribute: once a year after harvest, small neighbours bring a chief gifts (friends willingly, the weak out of fear)
  if (day % DAYS_PER_YEAR === 26) for (const a of live) {
    const ac = campOf(s, a);
    if ((!a.chief && !live.some((b) => b.overlord === a.id)) || !ac) continue;
    const na = bandSize(s, a.id), king = royal(a), empire = a.polity === 'empire' || a.polity === 'crown' || a.polity === 'absolute' || bt(a, 'army'), lord = a.polity === 'feudal';
    if (a.polity === 'republic') continue; // the assembly takes no tribute
    a.tributaries = 0;
    for (const b of live) {
      const bc = campOf(s, b);
      if (b.id === a.id || !bc) continue;
      // a vassal whose harvest has failed: a hard lord takes the tribute anyway (and is hated for
      // it), a mild or friendly one lets it go this year
      const failed = bc.crop?.y === Math.floor(day / DAYS_PER_YEAR) && bc.crop.full > 0 && bc.crop.got < bc.crop.full * 0.55;
      if (b.overlord === a.id && failed && (leadTemper(s, a) < 0.3 || (a.affinity[b.id] ?? 0) > 0.3)) {
        a.tributaries++;
        shiftAffinity(s, a.id, b.id, 0.08);
        event(s, day, `${a.name} let ${b.name} off their tribute this year: their fields had failed.`);
        continue;
      }
      if (b.overlord === a.id) {
        a.tributaries++;
        const food = Math.min(bc.food * 0.15, bandSize(s, b.id) * 1.5);
        bc.food -= food; ac.food += food;
        const gb = goodsOf(bc), ga = goodsOf(ac);
        for (const k of GOOD_KEYS) { const m = gb[k] * 0.15; gb[k] -= m; ga[k] += m; }
        addGrudge(s, b, a.id, failed ? 0.3 : 0.05);
        event(s, day, failed ? `${a.name} took their tribute from ${b.name} though the fields there had failed; the hungry will remember it.` : `${b.name} sent their tribute to ${a.name}, as vassals must.`);
        continue;
      }
      if (b.overlord !== undefined || b.chief || failed || Math.hypot(ac.x - bc.x, ac.y - bc.y) > (empire ? 150 : king ? 100 : 60)) continue;
      const nb = bandSize(s, b.id), aff = b.affinity[a.id] ?? 0;
      if (nb > na * (empire ? 0.95 : king ? 0.8 : 0.6) || (aff < 0.2 && nb > na * (empire ? 0.75 : king ? 0.6 : 0.4))) continue;
      a.tributaries++;
      const food = Math.min(bc.food * 0.12, nb * 1.2);
      bc.food -= food; ac.food += food;
      const gb = goodsOf(bc), ga = goodsOf(ac);
      for (const k of GOOD_KEYS) { const m = gb[k] * 0.15; gb[k] -= m; ga[k] += m; }
      if (lord) { shiftAffinity(s, a.id, b.id, 0.01); event(s, day, `${b.name} sent their due to their lord at ${a.name}, and he keeps them safe.`); }
      else if (aff < 0.2) { addGrudge(s, b, a.id, 0.15); event(s, day, `${b.name} brought tribute to the ${empire ? 'emperor' : king ? 'king' : 'chief'} of ${a.name}, not daring to refuse.`); }
      else { shiftAffinity(s, a.id, b.id, 0.03); event(s, day, `${b.name} brought gifts of food to the ${empire ? 'emperor' : king ? 'king' : 'chief'} of ${a.name}, and were feasted.`); }
    }
  }
  if (day % DAYS_PER_YEAR === 27) drawIntoTowns(s, live, day);
  // war and peace between pairs; allies camped near a band would come to its aid
  const backed = new Float32Array(s.bands.length);
  for (const b of live) { const cb = campOf(s, b); if (cb && b.allies?.length) backed[b.id] = backing(s, b, cb).help; }
  for (const a of live) for (const b of live) {
    if (a.id === b.id) continue;
    const ca = campOf(s, a), cb = campOf(s, b);
    if (!ca || !cb) continue;
    const d = Math.hypot(ca.x - cb.x, ca.y - cb.y);
    const g = grudgeOf(a, b.id);
    const fierce = Math.max(0.15, 1 + 0.9 * leadTemper(s, a));
    const odds = strength(s, a) / Math.max(0.5, strength(s, b) + backed[b.id]);
    const rested = day - (a.lastRaid ?? -999) > 2 * DAYS_PER_YEAR;
    if (a.league !== undefined && a.league === b.league) continue; // sworn to the market peace
    if (a.allies?.includes(b.id) || a.overlord === b.id || b.overlord === a.id) continue; // sworn allies; a vassal and its lord (a vassal rebels instead)
    const king = royal(a), priests = a.polity === 'temple' ? 0.6 : a.polity === 'republic' ? 0.8 : 1;
    // horse lords strike from far off
    const far = a.polity === 'riders' ? 1.6 : 1;
    // revenge: a death owed (they will not take on a much stronger band lightly)
    if (g >= 0.9 && d < (bt(a, 'riding') ? 120 : 80) * far && rested && !a.move && r() < 0.008 * priests * Math.min(2, g) * fierce * Math.min(1.2, odds) * (0.7 + 0.6 * (a.culture?.ways[WAY.war] ?? 0))) { if (launchRaid(s, a, b, 'revenge', day)) continue; }
    // plunder: a hungry settled band, a hostile neighbour with full stores or a herd
    const aff = a.affinity[b.id] ?? 0;
    // outlaws take from anyone weak enough, hungry or not, and come back for more within the year
    if (a.outlaw !== undefined && aff < -0.2 && d < 50 && day - (a.lastRaid ?? -999) > DAYS_PER_YEAR * 0.75 && !a.move && (cb.food + cb.dried > bandSize(s, b.id) * 1.5 || (cb.herd?.n ?? 0) > 2) && odds > 0.35 && r() < 0.012 * fierce) { launchRaid(s, a, b, 'pillage', day); continue; }
    if (aff < -0.3 && d < 60 * far && rested && bandEra(s, a) >= 1 && bandEra(s, b) >= 1 && (hunger(s, a) > 0.2 || (king && aff < -0.4)) && (cb.food + cb.dried > bandSize(s, b.id) * 2 || (cb.herd?.n ?? 0) > 3) && odds > 0.7 && r() < 0.004 * (king ? 1.5 : 1) * fierce * (0.7 + 0.6 * (a.culture?.ways[WAY.war] ?? 0))) { launchRaid(s, a, b, 'pillage', day); continue; }
    // peace: the side that did more harm (or the weaker one) pays a blood price and hands back captives
    if (a.id < b.id && (g > 0.5 || grudgeOf(b, a.id) > 0.5) && d < 90 && !a.war && !b.war) {
      const calm = Math.max(0.1, 1 - 0.8 * (leadTemper(s, a) + leadTemper(s, b)) / 2);
      if (r() < 0.006 * calm * (bt(a, 'law') || bt(b, 'law') ? 2 : 1)) makePeace(s, a, b, ca, cb, day);
    }
  }
}

/**
 * Outlaws in the woods (bands with `outlaw`), once a day: they waylay traders on the paths near
 * their camp (the pack taken, the trader sent home or killed); outcasts with nowhere else to go join
 * them; and after half a generation, a band of them with women among them settles down as a people
 * like any other. The raids themselves are in feuds (plunder at worse odds), the hunt for them is
 * the usual revenge.
 */
function outlawLife(s: Society, day: number) {
  const r = s.rng;
  for (const a of s.bands) {
    if (a.outlaw === undefined || bandSize(s, a.id) === 0) continue;
    const ac = campOf(s, a);
    if (!ac || a.move) continue;
    // waylaying: a trader on the road near the outlaws' camp
    for (let i = 0; i < s.n; i++) {
      if (!s.alive[i] || s.pack[i] < 0 || s.visiting[i] < 0 || s.band[i] === a.id) continue;
      if (Math.hypot(s.x[i] - ac.x, s.y[i] - ac.y) > 14 || r() > 0.3) continue;
      const home = s.bands[s.band[i]], g = GOOD_KEYS[s.pack[i]];
      goodsOf(ac)[g] += s.packAmt[i];
      s.pack[i] = -1; s.packAmt[i] = 0;
      const killed = r() < 0.25;
      if (killed) { s.health[i] = 0; s.wounded[i] = day; s.woundedBy[i] = a.id; }
      else { s.visiting[i] = -1; set(s, i, Task.Return, 'Robbed on the road, going home'); feel(s, i, EMOTE.Hurt, 1); log(s, i, day, `Outlaws took my pack of ${GOOD_NAMES[g]} on the road.`); }
      if (home) addGrudge(s, home, a.id, killed ? 1 : 0.4);
      event(s, day, `${a.name} waylaid ${s.name[i]} of ${home?.name ?? 'another band'} on the road and took the ${GOOD_NAMES[g]} they carried${killed ? `; ${s.name[i]} was killed` : ''}.`);
      break; // one a day
    }
    // settling down: half a generation on, with women and children among them
    if (day - a.outlaw > 15 * DAYS_PER_YEAR && day % DAYS_PER_YEAR === 11) {
      let women = 0;
      for (const i of members(s, a.id)) if (s.alive[i] && s.band[i] === a.id && s.sex[i] === 0 && s.age[i] >= ADULT) women++;
      if (women >= 2 && bandSize(s, a.id) >= 8) {
        a.outlaw = undefined;
        a.name = a.name.replace(/'s outlaws$/, "'s people");
        for (const o of s.bands) if (o.id !== a.id) { a.affinity[o.id] = Math.max(a.affinity[o.id] ?? 0, -0.15); o.affinity[a.id] = Math.max(o.affinity[a.id] ?? 0, -0.15); }
        event(s, day, `The outlaws in the woods have wives and children now, and have settled down: ${a.name}, a people like any other.`);
      }
    }
  }
}

/** Someone no one will have goes to the outlaws, if there are any within reach. Returns whether they did. */
function toTheWoods(s: Society, i: number, own: Band, day: number): boolean {
  let best: Band | null = null, bd = 60;
  for (const o of s.bands) {
    if (o.outlaw === undefined || o.id === own.id || o.move || bandSize(s, o.id) === 0) continue;
    const oc = campOf(s, o);
    if (!oc) continue;
    const d = Math.hypot(oc.x - s.x[i], oc.y - s.y[i]);
    if (d < bd) { bd = d; best = o; }
  }
  if (!best) return false;
  for (const q of unpair(s, i)) if (s.alive[q]) log(s, q, day, `${s.name[i]} left me and went to the outlaws.`);
  s.band[i] = best.id; rosterChanged(s); s.visiting[i] = -1; s.visitT[i] = 0; s.defected[i] = day;
  set(s, i, Task.Return, `Going to the outlaws, ${best.name}`);
  log(s, i, day, `No one in ${own.name} would have me; I went to the woods, to ${best.name}.`);
  event(s, day, `${s.name[i]}, whom no one in ${own.name} would stand by, went to the woods and joined ${best.name}.`);
  return true;
}

/** A blood price: the band owing more pays in goods or food and returns the captives it holds. */
function makePeace(s: Society, a: Band, b: Band, ca: Camp, cb: Camp, day: number) {
  const [payer, pc, payee, rc] = grudgeOf(b, a.id) >= grudgeOf(a, b.id) ? [a, ca, b, cb] : [b, cb, a, ca];
  const pg = goodsOf(pc), rg = goodsOf(rc);
  let paid = '';
  const k = (['shells', 'ochre', 'stone'] as const).find((g) => pg[g] >= 3);
  if (k) { const m = Math.min(pg[k], 6); pg[k] -= m; rg[k] += m; paid = GIFT_NAME[k]; }
  else if (pc.food + pc.dried > bandSize(s, payer.id) * 1.5) { const m = Math.min(pc.food, bandSize(s, payee.id) * 1.2); pc.food -= m; rc.food += m; paid = 'food'; }
  else return; // nothing to offer: the feud goes on
  const back: string[] = [];
  for (const i of members(s, payer.id)) if (s.alive[i] && s.band[i] === payer.id && s.captive[i] === payee.id) {
    s.band[i] = payee.id; rosterChanged(s); s.captive[i] = -1; set(s, i, Task.Return, `Sent home to ${payee.name}`); log(s, i, day, `Sent home to ${payee.name} when the feud was settled.`); back.push(s.name[i]);
  }
  if (payee.grudge) payee.grudge[payer.id] = (payee.grudge[payer.id] ?? 0) * 0.25;
  if (payer.grudge) payer.grudge[payee.id] = (payer.grudge[payee.id] ?? 0) * 0.5;
  a.affinity[b.id] = Math.max(a.affinity[b.id] ?? 0, -0.1); b.affinity[a.id] = Math.max(b.affinity[a.id] ?? 0, -0.1);
  shiftAffinity(s, a.id, b.id, 0.15);
  const lead = payer.leader !== undefined && payer.leader >= 0 && s.alive[payer.leader] ? payer.leader : -1;
  if (lead >= 0) s.standing[lead] += 0.03;
  event(s, day, `${payer.name} paid ${payee.name} a blood price of ${paid}${back.length ? ` and sent home ${back.join(', ')}` : ''}; the feud between them was laid to rest.`);
}

// ── leaders and factions ─────────────────────────────────────────────────────
//
// Forager bands had no chiefs, but they did have people others listened to: a good hunter, a
// steady talker, an elder. Their temper showed in how the band dealt with its neighbours. When two
// such people fell out, the band often split along that line, families following the one they
// trusted. Hamlets keep the same: a headman who is first among equals.

/** How a leader is spoken of. */
export function temperWord(s: Society, i: number): string {
  return s.temper[i] > 0.4 ? 'fierce' : s.temper[i] < -0.4 ? 'peaceable' : s.generosity[i] > 0.75 ? 'generous' : 'steady';
}

/** The temper (−1 peaceable … 1 fierce) of the one a band listens to (0 if none). */
const leadTemper = (s: Society, b: Band) => (b.leader !== undefined && b.leader >= 0 && s.alive[b.leader] ? s.temper[b.leader] : 0);
const leadGenerosity = (s: Society, b: Band) => (b.leader !== undefined && b.leader >= 0 && s.alive[b.leader] ? s.generosity[b.leader] : 0.6);

/** How much the band would listen to i: respect, years, and the trust of the others. */
function voice(s: Society, i: number): number {
  const yrs = s.age[i] / YEAR;
  let liked = 0, n = 0;
  for (const j of members(s, s.band[i])) if (j !== i && s.age[j] >= ADULT) { liked += op(s, j, i); n++; }
  return s.standing[i] + Math.min(25, yrs - 20) * 0.01 + (n ? liked / n : 0) * 0.5 - (yrs > 62 ? 0.3 : 0) - (s.health[i] < 0.4 ? 0.3 : 0);
}

const rulerWord = (b: Band) => (b.polity === 'empire' ? 'emperor' : royal(b) ? 'king' : 'chief');
/**
 * A ruling house whose chief dies with no grown heir keeps the seat for a child (the eldest, 4 or
 * older): the child's mother rules for them if she can, else the band's most respected adult.
 * Returns false if there is no such child.
 */
function childHeir(s: Society, b: Band, dead: number, best: number, day: number): boolean {
  let ward = -1;
  for (const i of members(s, b.id)) if (s.alive[i] && s.band[i] === b.id && s.age[i] >= 4 * YEAR && s.captive[i] < 0 && (s.mother[i] === dead || s.father[i] === dead) && (ward < 0 || s.age[i] > s.age[ward])) ward = i;
  if (ward < 0) return false;
  const mum = s.mother[ward];
  const regent = mum >= 0 && mum !== dead && s.alive[mum] && s.band[mum] === b.id && s.age[mum] >= 22 * YEAR && s.health[mum] > 0.4 ? mum : best;
  if (regent === ward) return false;
  const old = b.leaderName ?? 'the old chief';
  b.regency = { ward, uid: s.uid[ward], name: s.name[ward], from: day };
  b.leader = regent; b.leaderName = s.name[regent]; b.reignFrom = day;
  reign(s, b, s.name[ward], day, true);
  const yrs = Math.floor(s.age[ward] / YEAR);
  event(s, day, `${s.name[ward]}, a child of ${yrs}, is ${rulerWord(b)} of ${b.name} now that ${old} is dead; ${s.name[regent]}${regent === mum ? ', the mother,' : ''} rules for them until they come of age.`);
  log(s, ward, day, `Became ${rulerWord(b)} of ${b.name} as a child; ${s.name[regent]} rules for me.`);
  log(s, regent, day, `Became regent of ${b.name} for the young ${s.name[ward]}.`);
  s.standing[regent] = Math.max(s.standing[regent], 0.4);
  return true;
}
/**
 * A regency, every few days: the ward comes of age and takes the seat; the ward dies or is lost and
 * the regent rules in their own right; the regent dies and another rules for the child; or a hard
 * regent with no love for the child sets them aside (the house falls). Returns true while it holds
 * the seat (the rest of leaders() is skipped for the band).
 */
function regency(s: Society, b: Band, cur: number, gone: boolean, best: number, day: number): boolean {
  const g = b.regency!, w = g.ward;
  const here = s.alive[w] && s.uid[w] === g.uid && s.band[w] === b.id;
  if (!here) {
    b.regency = undefined;
    const by = gone ? best : cur;
    b.leader = by; b.leaderName = s.name[by]; b.reignFrom = day;
    event(s, day, `The young ${rulerWord(b)} ${g.name} is gone; ${s.name[by]} rules ${b.name} in their own right.`);
    reign(s, b, s.name[by], day);
    return true;
  }
  if (s.age[w] >= 18 * YEAR) {
    b.regency = undefined;
    event(s, day, `${g.name} has come of age and rules ${b.name}${gone ? '' : `; ${s.name[cur]} steps aside`}.`);
    b.leader = w; b.leaderName = g.name; b.reignFrom = day;
    log(s, w, day, `Became ${rulerWord(b)} of ${b.name} in my own right.`);
    s.standing[w] = Math.max(s.standing[w], 0.5);
    return true;
  }
  if (gone) {
    const by = best === w ? -1 : best;
    if (by < 0) return true;
    b.leader = by; b.leaderName = s.name[by];
    event(s, day, `${s.name[by]} now rules ${b.name} for the young ${g.name}.`);
    log(s, by, day, `Became regent of ${b.name} for the young ${g.name}.`);
    return true;
  }
  // a hard regent who does not love the child may keep the seat (about one in four such regencies)
  const cold = s.temper[cur] > 0.3 && op(s, cur, w) < 0.3 && s.mother[w] !== cur;
  if (cold && s.rng() < 0.02) {
    b.regency = undefined;
    event(s, day, `${s.name[cur]}, who ruled ${b.name} for the young ${g.name}, has set the child aside and taken the seat.`);
    log(s, w, day, `${s.name[cur]} set me aside and took the seat.`);
    bump(s, w, cur, -0.8);
    const mum = s.mother[w];
    if (mum >= 0 && s.alive[mum] && s.band[mum] === b.id) { bump(s, mum, cur, -0.8); feel(s, mum, EMOTE.Anger, 1); }
    b.reignFrom = day;
    reign(s, b, s.name[cur], day);
    return true;
  }
  return true;
}

/**
 * A band's name from its founder: "Ana's people", or, when a band (living or gone) already has
 * that name (founders' names repeat), "Ana's kin", "Ana's folk", then "Ana's clan" (and so on).
 */
function uniqueName(s: Society, who: string, word: string): string {
  const taken = new Set(s.bands.map((b) => b.name));
  for (const w of [word, 'kin', 'folk', 'clan', 'kindred']) if (!taken.has(`${who}'s ${w}`)) return `${who}'s ${w}`;
  for (let k = 2; ; k++) if (!taken.has(`${who}'s ${word} ${k}`)) return `${who}'s ${word} ${k}`;
}

/** Every few days: who the band listens to, and whether someone has taken that place. */
function leaders(s: Society, day: number) {
  const r = s.rng;
  for (const b of s.bands) {
    if (bandSize(s, b.id) === 0) continue;
    // milestones: the band becomes something new
    const era = bandEra(s, b);
    if (era > (b.eraSeen ?? 0)) {
      b.eraSeen = era;
      const text = ['', `${b.name} have a home they come back to every winter.`, `${b.name} now live in a hamlet the year round, with fields and houses.`, `${b.name} have grown into a village.`, `${b.name} are now a chiefdom.`, `${b.name} have become a town.`, `${b.name} have become a city.`, `${b.name} have become a borough, with a charter of its own.`, `${b.name} have become a capital: presses, counting houses and barracks.`][era];
      if (text) event(s, day, text);
    }
    let best = -1, bv = -Infinity;
    for (const i of members(s, b.id)) if (s.alive[i] && s.band[i] === b.id && s.age[i] >= 22 * YEAR && s.visiting[i] < 0) { const v = voice(s, i); if (v > bv) { bv = v; best = i; } }
    if (best < 0) continue;
    const cur = b.leader ?? -1;
    const gone = cur < 0 || !s.alive[cur] || s.band[cur] !== b.id;
    if (b.regency && regency(s, b, cur, gone, best, day)) continue;
    if (gone && b.chief && cur >= 0) {
      // a chief's heir: their eldest grown child in the band, or a younger brother or sister
      let heir = -1;
      for (const i of members(s, b.id)) if (s.alive[i] && s.band[i] === b.id && s.age[i] >= 18 * YEAR && (s.mother[i] === cur || s.father[i] === cur || (s.mother[i] >= 0 && s.partner[s.mother[i]] === cur) || (s.mother[cur] >= 0 && s.mother[i] === s.mother[cur] && i !== cur)) && (heir < 0 || s.age[i] > s.age[heir])) heir = i;
      if (heir >= 0) {
        // a rival who will not bow: as respected as the heir, on bad terms with them, in a band big enough to break
        let rival = -1, rv = -Infinity;
        if (bandSize(s, b.id) >= 30) for (const i of members(s, b.id)) if (i !== heir && s.alive[i] && s.band[i] === b.id && s.age[i] >= 22 * YEAR && s.captive[i] < 0 && op(s, i, heir) < -0.1) { const v = voice(s, i) + (s.estate[i] === EST.landless ? 0.1 : 0); if (v > rv) { rv = v; rival = i; } }
        if (rival >= 0 && rv > voice(s, heir) - 0.1 && r() < 0.5) b.dispute = { rival, heir, dead: b.leaderName ?? 'the old chief' };
      }
      if (heir < 0 && b.house && childHeir(s, b, cur, best, day)) continue;
      if (heir >= 0) { best = heir; event(s, day, `${s.name[heir]} succeeded ${b.leaderName ?? 'the old chief'} as chief of ${b.name}.`); b.leader = heir; b.leaderName = s.name[heir]; b.reignFrom = day; reign(s, b, s.name[heir], day, true); s.standing[heir] = Math.max(s.standing[heir], 0.5); continue; }
    }
    if (gone) {
      b.leader = best; b.reignFrom = day; reign(s, b, s.name[best], day);
      const who = `${s.name[best]}, ${temperWord(s, best)}`;
      if (cur >= 0 && b.leaderName) event(s, day, `With ${b.leaderName} gone, ${b.name} now look to ${who}.`);
      else event(s, day, `${b.name} look to ${who}, when there is something to decide.`);
      b.leaderName = s.name[best];
      continue;
    }
    if (!b.chief && best !== cur && bv > voice(s, cur) + 0.25 && r() < 0.15) {
      event(s, day, `${s.name[best]} (${temperWord(s, best)}) has come to have more say in ${b.name} than ${s.name[cur]}.`);
      if (op(s, cur, best) < 0) { bump(s, cur, best, -0.1); feel(s, cur, EMOTE.Anger); }
      b.leader = best; b.leaderName = s.name[best]; reign(s, b, s.name[best], day);
    }
  }
}

/** Note a new leader in the band's list of rulers (kept short). In a chiefdom an heir carries on
 *  the ruling house; anyone else ends it and, if the seat is still hereditary, founds their own. */
function reign(s: Society, b: Band, name: string, day: number, heir = false) {
  const L = b.leader ?? -1;
  if (L >= 0 && s.alive[L] && s.name[L] === name) log(s, L, day, `Became ${b.chief ? 'chief' : 'the leader'} of ${b.name}.`);
  const r = (b.reigns ??= []);
  r.push({ name, from: day, heir });
  if (r.length > 8) r.shift();
  if (heir && b.house) { b.house.rulers++; return; }
  if (b.house) {
    const h = b.house, years = Math.floor((day - h.from) / DAYS_PER_YEAR);
    const end = b.chief ? `${name} took the seat` : 'the seat was no longer handed down';
    (s.houses ??= []).push({ name: h.name, band: b.id, from: h.from, to: day, rulers: h.rulers, end });
    if (s.houses.length > 40) s.houses.shift();
    const prev = s.cur; s.cur = b.id;
    if (years >= 5 || h.rulers > 1) event(s, day, `The house of ${h.name}, which ruled ${b.name} for ${years} years through ${h.rulers} ruler${h.rulers === 1 ? '' : 's'}, has fallen.`);
    s.cur = prev;
    b.house = undefined;
  }
  if (b.chief) foundHouse(s, b, name, day);
}
function foundHouse(s: Society, b: Band, name: string, day: number) {
  b.house = { name, from: day, rulers: 1 };
  const prev = s.cur; s.cur = b.id;
  if ((s.houses ?? []).some((h) => h.band === b.id)) event(s, day, `${name} founds a new ruling house in ${b.name}: the house of ${name}.`);
  s.cur = prev;
}

/**
 * A band past 18 with a rival to its leader (much respected, and on bad terms with the leader)
 * can break apart early: the families who trust the rival more go with them.
 * Returns the people who leave (empty if no faction split now).
 */
function factionLeaving(s: Society, b: Band, size: number): number[] {
  const L = b.leader ?? -1;
  if (size <= 18 || L < 0 || !s.alive[L] || s.band[L] !== b.id) return [];
  const lv = voice(s, L);
  let rival = -1, rv = -Infinity;
  for (let i = 0; i < s.n; i++) if (i !== L && member(s, i) && s.age[i] >= 22 * YEAR && op(s, i, L) < -0.15) { const v = voice(s, i); if (v > rv) { rv = v; rival = i; } }
  if (rival < 0 || rv < lv * 0.75 - 0.05 || s.rng() > 0.05) return [];
  const leaving = followers(s, L, rival);
  if (leaving.length < size * 0.25 || leaving.length > size * 0.65) return [];
  return leaving;
}

/** The households of the current band that trust `rival` more than `L` (the rival's own included, L's not). */
function followers(s: Society, L: number, rival: number): number[] {
  const fams = new Map<number, number[]>();
  for (const i of members(s, s.cur)) if (member(s, i)) { const f = s.family[i]; if (!fams.has(f)) fams.set(f, []); fams.get(f)!.push(i); }
  const leaving: number[] = [];
  for (const ms of fams.values()) {
    if (ms.includes(L)) continue;
    if (ms.includes(rival)) { leaving.push(...ms); continue; }
    const ad = ms.filter((i) => s.age[i] >= ADULT);
    if (!ad.length) continue;
    const lean = ad.reduce((a, i) => a + op(s, i, rival) - op(s, i, L), 0) / ad.length;
    if (lean > 0.05) leaving.push(...ms);
  }
  return leaving;
}

/** A split already decided: a contested succession (civil war) or the landless going off (docs/PROGRESSION.md §7, track 3). One try each. */
function presetLeaving(s: Society, b: Band, size: number): { leaving: number[]; kind: 'dispute' | 'exodus' | 'heresy' | 'outlaws'; lead?: number; dead?: string; faith?: number } | null {
  const d = b.dispute, ex = b.exodus, h = b.heresy, ol = b.outlaws;
  b.dispute = undefined; b.exodus = undefined; b.heresy = undefined; b.outlaws = undefined;
  if (ol) {
    // young landless men with no wife to keep them, the boldest first
    const men = [...members(s, b.id)].filter((i) => member(s, i) && s.sex[i] === 1 && s.age[i] >= ADULT && s.age[i] < 45 * YEAR && s.estate[i] === EST.landless && s.temper[i] > -0.3 && (s.partner[i] < 0 || !s.alive[s.partner[i]]) && i !== b.leader);
    const leaving = men.sort((x, y) => s.temper[y] - s.temper[x]).slice(0, 12);
    if (leaving.length >= 3 && size - leaving.length >= 8) return { leaving, kind: 'outlaws', lead: leaving[0], dead: ol };
  }
  if (h) {
    const L = b.leader ?? -1;
    const ok = h.prophet >= 0 && s.alive[h.prophet] === 1 && s.band[h.prophet] === b.id && L >= 0 && s.alive[L] === 1 && L !== h.prophet;
    const leaving = ok ? followers(s, L, h.prophet) : [];
    if (leaving.length >= size * 0.15 && leaving.length <= size * 0.65) return { leaving, kind: 'heresy', lead: h.prophet, faith: h.faith };
  }
  if (d) {
    const here = (k: number) => k >= 0 && s.alive[k] === 1 && s.band[k] === b.id;
    const leaving = here(d.rival) && here(d.heir) ? followers(s, d.heir, d.rival) : [];
    if (leaving.length >= size * 0.2 && leaving.length <= size * 0.7) return { leaving, kind: 'dispute', lead: d.rival, dead: d.dead };
  }
  if (ex) {
    const fams = new Set<number>();
    for (const i of members(s, b.id)) if (member(s, i) && s.age[i] >= ADULT && s.estate[i] === EST.landless) fams.add(s.family[i]);
    const leaving: number[] = [];
    for (const i of members(s, b.id)) if (member(s, i) && fams.has(s.family[i])) leaving.push(i);
    if (leaving.length >= 6 && size - leaving.length >= 8) return { leaving, kind: 'exodus' };
  }
  return null;
}

// ── the land a band knows, scouts, and long treks (migration) ─────────────────
//
// Real foragers move camp often but short (a day's walk), inside a home range they know in detail;
// what they know beyond it comes from long hunting trips, visits and talk. Long moves into new
// country are rare and come from pressure: a range stripped of food, hungry seasons, a hostile
// neighbour. They don't walk blind: a few young men go out for a week or so first, and the band
// follows only if the scouts come back with word of something clearly better. Farmers move
// whole villages only after disaster; they spread by daughter hamlets founded on free land nearby.

/** Size (tiles) of a territory cell. */
export const TERR = 2;
/**
 * Who claims the land (docs/PROGRESSION.md §7, track 4): round each band's home, land it knows,
 * out to a reach that grows with its numbers and its standing (settled peoples, chiefs, kings);
 * where two reaches meet, the nearer and bigger claim wins.
 */
function territoryDaily(s: Society, w: WorldData) {
  const cols = Math.ceil(w.width / TERR), rows = Math.ceil(w.height / TERR);
  const next = new Int16Array(cols * rows).fill(-1), best = new Float32Array(cols * rows);
  for (const b of s.bands) {
    const n = bandSize(s, b.id), c = s.camps[b.camp];
    if (!n || !c) continue;
    const era = bandEra(s, b);
    const reach = (10 + 3.5 * Math.sqrt(n)) * (era >= 2 ? 1.2 : 1) * (b.chief ? 1.15 : 1) * (b.polity ? 1.2 : 1);
    const weight = Math.sqrt(n) * (1 + 0.1 * era);
    const R = reach * 1.25;
    const x0 = Math.max(0, Math.floor((c.x - R) / TERR)), x1 = Math.min(cols - 1, Math.floor((c.x + R) / TERR));
    const y0 = Math.max(0, Math.floor((c.y - R) / TERR)), y1 = Math.min(rows - 1, Math.floor((c.y + R) / TERR));
    const rMax = reach * 1.22;
    for (let Y = y0; Y <= y1; Y++) for (let X = x0; X <= x1; X++) {
      const tx = X * TERR + TERR / 2, ty = Y * TERR + TERR / 2, k = Y * cols + X;
      // cheap tests first: out of any reach, or no better than a claim already made (claim <= weight * (1 - d / rMax))
      const dx = tx - c.x, dy = ty - c.y, d2 = dx * dx + dy * dy;
      if (d2 > rMax * rMax) continue;
      const d = Math.sqrt(d2);
      if (weight * (1 - d / rMax) + 1e-3 <= best[k]) continue;
      const t = Math.min(w.height - 1, ty) * w.width + Math.min(w.width - 1, tx);
      if (w.elevation[t] < SEA_LEVEL || isWater(w.biome[t])) continue;
      // a claim is not a circle: it bulges along some ways and falls short along others
      const a = Math.atan2(dy, dx), r = reach * (1 + 0.14 * Math.sin(3 * a + b.id * 1.7) + 0.08 * Math.sin(5 * a + b.id * 0.9));
      if (d > r) continue;
      const claim = weight * (1 - d / r) + 1e-3;
      if (claim <= best[k]) continue;
      if (knownEdge(b, tx, ty) < 0.5 + 0.12 * Math.sin(tx * 0.37 + ty * 0.23 + b.id)) continue; // land they have never even heard of
      best[k] = claim; next[k] = b.id;
    }
  }
  let changed = false;
  for (let k = 0; k < next.length; k++) if (next[k] !== s.territory[k]) { changed = true; break; }
  if (changed) { s.territory = next; s.territoryVersion++; }
}

/** How well a band knows the ground at a tile, 0..1, blended between the centres of its mental-map cells (so the edge of known land is not a staircase of map cells). */
function knownEdge(b: Band, x: number, y: number): number {
  const fx = x / RC - 0.5, fy = y / RC - 0.5, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
  const k = (X: number, Y: number) => (X < 0 || Y < 0 || X >= rangeCols ? 0 : (b.range[Y * rangeCols + X] ?? 0) >= 1 ? 1 : 0);
  return (k(i, j) * (1 - u) + k(i + 1, j) * u) * (1 - v) + (k(i, j + 1) * (1 - u) + k(i + 1, j + 1) * u) * v;
}

/** Size (tiles) of one cell of a band's mental map. */
const RC = 16;
let rangeCols = 40, landCells = 0;
/** 0 unknown, 1 heard of (from other bands), 2 seen, 3 walked. */
export function newRange(w: WorldData): Uint8Array {
  rangeCols = Math.ceil(w.width / RC);
  return new Uint8Array(rangeCols * Math.ceil(w.height / RC));
}
const cellOf = (x: number, y: number) => Math.floor(y / RC) * rangeCols + Math.floor(x / RC);
const landAt = (b: Band, x: number, y: number) => (x < 0 || y < 0 || x >= rangeCols * RC ? 0 : b.range[cellOf(x, y)] ?? 0);

/** Mark the ground round (x, y) as walked, and the cells about it as seen. */
function walkLand(b: Band, x: number, y: number) {
  const cx = Math.floor(x / RC), cy = Math.floor(y / RC), rows = b.range.length / rangeCols;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const X = cx + dx, Y = cy + dy;
    if (X < 0 || Y < 0 || X >= rangeCols || Y >= rows) continue;
    const k = Y * rangeCols + X, v = dx === 0 && dy === 0 ? 3 : 2;
    if (b.range[k] < v) b.range[k] = v;
  }
}

/** Talk at the fire: what one band has seen, the other has now heard of. */
function tellLand(from: Band, to: Band) {
  for (let k = 0; k < to.range.length; k++) if (from.range[k] >= 2 && to.range[k] === 0) to.range[k] = 1;
}

/** Share of the island's land a band has seen or walked (0..1), for the UI. */
export function landKnownShare(w: WorldData, b: Band): number {
  if (!landCells) {
    const rows = Math.ceil(w.height / RC);
    for (let Y = 0; Y < rows; Y++) for (let X = 0; X < rangeCols; X++) {
      const i = Math.min(w.height - 1, Y * RC + RC / 2) * w.width + Math.min(w.width - 1, X * RC + RC / 2);
      if (w.elevation[i] >= SEA_LEVEL) landCells++;
    }
  }
  let n = 0;
  for (let k = 0; k < b.range.length; k++) if (b.range[k] >= 2) n++;
  return Math.min(1, n / Math.max(1, landCells));
}

const COMPASS = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
const compass = (dx: number, dy: number) => COMPASS[((Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 8) + 8) % 8];

/** How good a far place looks to someone standing there (camp, game, and who else is about). */
function farScore(s: Society, w: WorldData, eco: Ecology, fauna: Fauna, x: number, y: number): number {
  const ti = tileOf(w, x, y);
  const sc = siteScore(s, w, eco, fauna, x, y, ti >= 0 ? w.shelter[ti] : 0, 0.2);
  if (sc < 0) return -1;
  let game = 0;
  near(fauna, x, y, 10, (j) => { const sp = SPECIES[fauna.species[j]]; if (sp.mass >= 20 && sp.mass < 900 && !sp.prey.length) game++; });
  return sc + Math.min(0.6, game * 0.06) + neighbours(s, x, y);
}

/**
 * Once a day per band: the land its people walk becomes known; hard times build up as pressure;
 * under pressure (or now and then from plain curiosity) a pair of young men go out scouting.
 */
function rangeDaily(s: Society, w: WorldData, eco: Ecology, fauna: Fauna, day: number, phase: number) {
  const b = s.bands[s.cur], c = s.camps[s.camp];
  if (!b) return;
  for (const i of members(s, s.cur)) if (member(s, i)) walkLand(b, s.x[i], s.y[i]);
  if (!c) return;
  const r = s.rng;
  const size = bandSize(s, b.id);
  // pressure: hunger, a stripped range, enemies close by (remembered over about a season)
  let energy = 0;
  for (const i of members(s, s.cur)) if (member(s, i)) energy += s.energy[i];
  energy /= Math.max(1, size);
  const perHead = (c.food + c.dried + c.meat) / Math.max(1, size);
  const hunger = clamp01((1.2 - perHead) / 1.2) * (energy < 0.5 ? 1 : 0.5);
  const stripped = clamp01((0.4 - s.forage) / 0.3);
  let enemies = 0;
  for (const o of s.bands) {
    if (o.id === b.id || bandSize(s, o.id) === 0 || (b.affinity[o.id] ?? 0) > -0.25) continue;
    const oc = campOf(s, o);
    if (oc && Math.hypot(oc.x - c.x, oc.y - c.y) < 40) enemies = 1;
  }
  const p = Math.min(1, 0.45 * hunger + 0.6 * stripped + 0.4 * enemies);
  b.stress = (b.stress ?? 0) * 0.95 + p * 0.05;
  if (b.party) { partyDaily(s, w, eco, fauna, b, c, day); return; }
  // send scouts: in the walking months, if there are young men to spare
  if (s.move || phase < 0.05 || phase > 0.6 || day - (b.scouted ?? -999) < DAYS_PER_YEAR) return;
  const farmers = c.structures.some((t) => t.kind === 'house' || t.kind === 'field');
  const want = b.stress > (farmers ? 0.6 : 0.3) ? 1 / 6 : 1 / 600; // now and then, just to see what is over the hills
  if (r() > want) return;
  const able = members(s, s.cur).filter((i) => member(s, i) && s.sex[i] === 1 && s.age[i] >= 16 * YEAR && s.age[i] < 45 * YEAR && s.health[i] > 0.7 && s.energy[i] > 0.5 && s.visiting[i] < 0);
  if (able.length < 3) return; // someone must stay to hunt for the rest
  // which way: away from enemies, toward country they don't know (or have only heard of)
  let best = -Infinity, tx = 0, ty = 0;
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2 + r() * 0.2, d = 50 + r() * 45;
    const x = c.x + Math.cos(a) * d, y = c.y + Math.sin(a) * d;
    const ti = tileOf(w, x, y);
    if (ti < 0 || w.elevation[ti] < SEA_LEVEL || !reachable(w, c.x, c.y, x, y, START_KNOWLEDGE)) continue;
    let fresh = 0;
    for (let f = 0.3; f <= 1; f += 0.233) { const v = landAt(b, c.x + Math.cos(a) * d * f, c.y + Math.sin(a) * d * f); fresh += v === 0 ? 1 : v === 1 ? 0.8 : v === 2 ? 0.3 : 0; }
    const sc = fresh + neighbours(s, x, y) * 1.5 + r() * 0.5;
    if (sc > best) { best = sc; tx = x; ty = y; }
  }
  if (best === -Infinity) { b.scouted = day; return; }
  able.sort((i, j) => s.age[i] - s.age[j]);
  const scouts = able.slice(0, 2);
  b.party = { members: scouts, tx, ty, start: day, bx: 0, by: 0, best: -1, back: false, dir: compass(tx - c.x, ty - c.y) };
  b.scouted = day;
  const why = b.stress > 0.4 ? (enemies ? 'enemies press on their ground' : hunger > stripped ? 'they have gone hungry too often here' : 'the land round them is stripped') : 'they wanted to see what lies beyond the hills';
  event(s, day, `${s.name[scouts[0]]} and ${s.name[scouts[1]]} set off ${b.party.dir} to scout far country: ${why}.`);
  for (const i of scouts) { set(s, i, Task.Scout, `Scouting the country to the ${b.party.dir}`); log(s, i, day, `Set off ${b.party.dir} with ${s.name[scouts.find((j) => j !== i)!]} to scout far country.`); }
}

/** The scouts, once a day: they look the country over, live off it, and turn for home after a week. */
function partyDaily(s: Society, w: WorldData, eco: Ecology, fauna: Fauna, b: Band, c: Camp, day: number) {
  const P = b.party!;
  P.members = P.members.filter((i) => s.alive[i] && s.band[i] === b.id);
  if (!P.members.length) {
    event(s, day, `The scouts who went ${P.dir} never came back.`);
    b.party = null;
    return;
  }
  for (const i of P.members) {
    // they hunt and gather as they go
    s.energy[i] = Math.min(1, s.energy[i] + 0.2);
    // the best camp ground they see on the way (and a few steps either side)
    for (let k = 0; k < 4; k++) {
      const x = s.x[i] + (k ? (s.rng() - 0.5) * 12 : 0), y = s.y[i] + (k ? (s.rng() - 0.5) * 12 : 0);
      if (Math.hypot(x - c.x, y - c.y) < 30) continue; // this is just the home range
      const sc = farScore(s, w, eco, fauna, x, y);
      if (sc > P.best) { P.best = sc; P.bx = x; P.by = y; }
    }
  }
  const lead = P.members[0];
  if (!P.back && (Math.hypot(s.x[lead] - P.tx, s.y[lead] - P.ty) < 3 || day - P.start > 7)) P.back = true;
  const home = P.members.every((i) => Math.hypot(s.x[i] - c.x, s.y[i] - c.y) < 4);
  if ((P.back && home) || day - P.start > 22) {
    const here = farScore(s, w, eco, fauna, c.x, c.y);
    const good = P.best > here + 0.25;
    b.report = good ? { x: P.bx, y: P.by, score: P.best, day } : null;
    const days = day - P.start;
    event(s, day, good ? `The scouts came back after ${days} days to the ${P.dir}: they found good country there, with water and game.`
      : `The scouts came back after ${days} days to the ${P.dir}: they found nothing better than what they have.`);
    for (const i of P.members) { set(s, i, Task.Return, 'Home from scouting'); log(s, i, day, good ? 'Came home from scouting with word of good land.' : 'Came home from scouting; the far country is no better.'); if (s.rng() < 0.5) feel(s, i, EMOTE.Talk); }
    b.party = null;
  }
}

/** True if person i is out scouting for their band. */
const scouting = (s: Society, i: number) => !!s.bands[s.band[i]]?.party?.members.includes(i);

/**
 * The council's last question: leave the country altogether? Only under pressure, only toward
 * land the scouts have seen, never into the cold months; a farming hamlet only after disaster.
 */
function considerTrek(s: Society, w: WorldData, eco: Ecology, fauna: Fauna, c: Camp, day: number, phase: number, localBest: number): boolean {
  const b = s.bands[s.cur];
  const rep = b?.report;
  if (!b || !rep || day - rep.day > DAYS_PER_YEAR * 1.5) return false;
  if (phase < 0.05 || phase > 0.55) return false; // they'd be caught by winter on the road
  const farmers = c.structures.some((t) => (t.kind === 'house' || t.kind === 'field') && t.progress >= 1);
  const st = b.stress ?? 0;
  if (st < (farmers ? 0.7 : 0.15)) return false;
  // with newborns or the sick, they wait if they can
  const weak = members(s, s.cur).filter((i) => member(s, i) && (s.health[i] < 0.4 || s.age[i] < 0.25 * YEAR)).length;
  if (weak > 1 && (b.stress ?? 0) < 0.6) return false;
  const now = farScore(s, w, eco, fauna, rep.x, rep.y); // the place may have changed since
  // the worse things are here, the less it takes to go: under real pressure a little better will
  // do; with only a thin range, the far country must be much better
  const need = farmers ? 0.5 : st >= 0.35 ? 0.25 : 0.6;
  if (now < localBest + need) { if (now < rep.score * 0.6) b.report = null; return false; }
  if (!reachable(w, c.x, c.y, rep.x, rep.y, START_KNOWLEDGE)) { b.report = null; return false; }
  const ti = tileOf(w, rep.x, rep.y);
  const dist = Math.hypot(rep.x - c.x, rep.y - c.y);
  const ember = c.fire > 0 && members(s, s.cur).some((j) => member(s, j) && knows(s.knows[j], K.carryFire));
  s.move = { x: rep.x, y: rep.y, shelter: ti >= 0 ? w.shelter[ti] : 0, ember, since: day + 1, depart: tickNow + TICKS_PER_DAY, started: false, order: [], long: true, dist };
  const dir = compass(rep.x - c.x, rep.y - c.y);
  const days = Math.max(2, Math.round(dist / 16));
  event(s, day, `The band agreed to leave their country and go ${dir}, ${days} days' walk, to the land the scouts found.`);
  for (const i of members(s, s.cur)) if (member(s, i)) { log(s, i, day, `We leave this country tomorrow for the land to the ${dir}.`); if (s.age[i] >= ADULT && s.rng() < 0.5) feel(s, i, s.rng() < 0.3 ? EMOTE.Grief : EMOTE.Talk); }
  b.report = null;
  b.stress = (b.stress ?? 0) * 0.5;
  return true;
}

/** On a long trek, once a day: they forage along the way (it is never enough). */
function trekDaily(s: Society, w: WorldData, eco: Ecology) {
  const m = s.move, c = s.camps[s.camp];
  if (!m?.long || !m.started || !c) return;
  let n = 0, sx = 0, sy = 0;
  for (const i of members(s, s.cur)) if (member(s, i)) { n++; sx += s.x[i]; sy += s.y[i]; }
  if (!n) return;
  c.food += n * 0.25 * Math.min(1, siteFood(w, eco, sx / n, sy / n, s.rng));
}

// ── village life: standing stones, stock raids, palisades ───────────────────

/** Leave a mark on the land; when the list is full the oldest grave or midden goes (stones stay). */
function addMark(s: Society, m: Society['marks'][number]) {
  s.marks.push(m);
  if (s.marks.length > 400) { const k = s.marks.findIndex((x) => x.kind !== 'stone'); s.marks.splice(k < 0 ? 0 : k, 1); }
}

/** The standing stone nearest (x, y) within r, if any. */
function stoneNear(s: Society, x: number, y: number, r: number) {
  let best: Society['marks'][number] | undefined, bd = r;
  for (const m of s.marks) if (m.kind === 'stone') { const d = Math.hypot(m.x - x, m.y - y); if (d < bd) { bd = d; best = m; } }
  return best;
}

/**
 * Once a day at a home: a hamlet with many of its dead buried round it raises a standing stone over
 * them (the ancestors' place; gatherings come to meet there); a hamlet that has been raided, or
 * keeps losing its herd to wolves, learns to ring its houses with a palisade of stakes.
 */
function villageLife(s: Society, w: WorldData, c: Camp, b: Band, mask2: number, who: number, day: number) {
  const r = s.rng;
  const houses = c.structures.some((t) => t.kind === 'house' && t.progress >= 1);
  if (!houses) return;
  // the ancestors: graves within a short walk of the home
  let graves = 0, gx = 0, gy = 0;
  for (const m of s.marks) if (m.kind === 'grave' && Math.hypot(m.x - c.x, m.y - c.y) < 14) { graves++; gx += m.x; gy += m.y; }
  if (graves >= 5 && !stoneNear(s, c.x, c.y, 18)) {
    if (!(mask2 & K2.monuments) && r() < s.pace / 150) {
      learn2(s, who, K2.monuments, day, 'led the raising of a great stone over the graves of the ancestors, dragged on rollers and set upright');
      mask2 |= K2.monuments;
    }
    if (mask2 & K2.monuments && r() < 1 / 20) {
      const x = gx / graves + (r() - 0.5) * 2, y = gy / graves - 1;
      if (dryGround(w, x, y, 0)) {
        addMark(s, { kind: 'stone', x, y, day, style: Math.floor(r() * 3), name: b.name });
        event(s, day, `${b.name} raised a standing stone over the graves of their ancestors.`);
        for (const i of members(s, s.cur)) if (member(s, i) && s.age[i] >= ADULT) { s.grief[i] = Math.max(0, s.grief[i] - 0.5); if (r() < 0.3) feel(s, i, EMOTE.Talk); }
      }
    }
  }
  // the palisade: learned in the years after a raid on the herd (or heavy losses to wolves)
  const threatened = (b.raided ?? -999) > day - 2 * DAYS_PER_YEAR;
  if (!(mask2 & K2.palisade) && threatened && r() < 1 / 40) {
    learn2(s, who, K2.palisade, day, 'set a ring of sharpened stakes round the houses and the pen, with one way in');
    mask2 |= K2.palisade;
  }
  if (mask2 & K2.palisade && threatened && c.base && !c.structures.some((t) => t.kind === 'palisade')) {
    let rad = 4;
    for (const t of c.structures) if (t.kind !== 'field') rad = Math.max(rad, Math.hypot(t.x - c.x, t.y - c.y) + 2.5);
    c.structures.push({ kind: 'palisade', x: c.x, y: c.y, progress: 0, angle: w.windAngle, radius: Math.min(11, rad) });
  }
}

/**
 * The village era (later Neolithic, then the Copper Age), once a day at a home with houses:
 * kilns, longhouses for family lines, the ox-drawn ard, cloth, wells, copper, shrines, and in a
 * big, settled village one family rises over the rest (chiefs).
 */
function villageEra(s: Society, w: WorldData, fauna: Fauna, c: Camp, b: Band, mask: number, mask2: number, adults: number, who: number, day: number, phase: number, stayed: number) {
  if (!c.base || !(mask2 & K2.houses)) return;
  // each step is lived with for some years before the next builds on it
  const aged = (key: string, y: number) => yearsKnown(s, b, key, day) >= y;
  const r = s.rng;
  const size = bandSize(s, b.id);
  const built = (k: StructureKind) => c.structures.some((t) => t.kind === k);
  const houses = c.structures.filter((t) => (t.kind === 'house' || t.kind === 'longhouse') && t.progress >= 1).length;
  const place = (k: StructureKind, r0: number, r1: number, gap: number) => { if (built(k)) return; const p = siteNear(s, w, c, r0, r1, gap, undefined, quarter(s, w, c, k)); if (p) c.structures.push({ kind: k, x: p.x, y: p.y, progress: 0, angle: 0 }); };
  const learnIt = (bit: number, how: string) => { learn2(s, who, bit, day, how); mask2 |= bit; };
  // kilns: potters at a lasting home learn to fire in a closed oven
  if (!(mask2 & K2.kiln) && knows(mask, K.pottery) && aged('pottery', 12) && houses >= 2 && stayed >= 2 * DAYS_PER_YEAR && r() < s.pace * wayBias(b.culture, 'craft') / 150) learnIt(K2.kiln, 'built a domed oven of clay and fired pots in it, harder and darker than any hearth could');
  if (mask2 & K2.kiln) place('kiln', 3, 6, 2);
  // longhouses: a big village of many families
  if (!(mask2 & K2.longhouse) && aged('houses', 10) && houses >= 4 && size >= 24 && r() < s.pace / 200) learnIt(K2.longhouse, 'raised a long hall on rows of posts, where a whole family line could live under one roof');
  // the ard: cattle in the pen and many fields to work
  const cattle = (c.herd && SPECIES[c.herd.species].key === 'bison') || c.oxen || bt(b, 'riding');
  // no cattle of their own: a farming home trades for a yoke of oxen from friends who keep cattle
  if (!cattle && mask2 & K2.herding && c.structures.filter((t) => t.kind === 'field').length >= 3 && r() < 1 / 200) {
    for (const o of s.bands) {
      if (o.id === b.id || (b.affinity[o.id] ?? 0) < 0.3 || !bandSize(s, o.id)) continue;
      const oc = campOf(s, o);
      if (!oc || Math.hypot(oc.x - c.x, oc.y - c.y) > 60 || !(oc.oxen || (oc.herd && oc.herd.n >= 6 && SPECIES[oc.herd.species].key === 'bison'))) continue;
      c.oxen = true;
      if (oc.herd && SPECIES[oc.herd.species].key === 'bison' && oc.herd.n >= 6) oc.herd.n -= 2;
      event(s, day, `${b.name} traded for a yoke of oxen from ${o.name}, to pull the plough.`);
      break;
    }
  }
  if (!(mask2 & K2.ard) && cattle && aged('sowing', 15) && c.structures.filter((t) => t.kind === 'field').length >= 3 && r() < s.pace * wayBias(b.culture, 'field') / 150) learnIt(K2.ard, 'yoked two oxen to a forked branch and dragged it through the field: the ground opened with half the work');
  // spinning and weaving: fibre from the flocks or the flax in the fields
  if (!(mask2 & K2.weaving) && (c.herd || c.structures.some((t) => t.kind === 'field')) && houses >= 2 && r() < s.pace * Math.max(wayBias(b.culture, 'herd'), wayBias(b.culture, 'field')) / 220) learnIt(K2.weaving, 'spun fibre into thread on a weighted stick and wove it on a frame of poles: cloth');
  // wells: a village set back from its water, or a dry year
  const ti = tileOf(w, c.x, c.y);
  const far = ti >= 0 ? fauna.waterDist[ti] : 0;
  if (!(mask2 & K2.well) && houses >= 3 && far >= 2 && r() < s.pace / 160) learnIt(K2.well, 'dug down where the reeds grew until water seeped in, and lined the shaft with timber');
  if (mask2 & K2.well && far >= 2) place('well', 1.5, 3.5, 1.6);
  // copper: kilns and green stone from the hills
  c.src ??= campSources(w, c.x, c.y);
  // copper: kilns and green stone, from the hills by home, from hills within a few days' walk, or carried
  // over by a friendly band that has it near (the ore map, not just any rock: lowland farmers fetch or trade it)
  if (!(mask2 & K2.copper) && mask2 & K2.kiln && aged('kiln', 15)) {
    c.ore ??= oreNear(w.ore, w.width, w.height, c.x, c.y, 10);
    c.oreFar ??= oreNear(w.ore, w.width, w.height, c.x, c.y, 30);
    let from = '';
    if (!(c.ore & ORE.Copper) && !(c.oreFar & ORE.Copper)) for (const o of s.bands) {
      if (o.id === b.id || (b.affinity[o.id] ?? 0) < 0.2 || !bandSize(s, o.id)) continue;
      const oc = campOf(s, o);
      if (!oc || Math.hypot(oc.x - c.x, oc.y - c.y) > 60) continue;
      oc.ore ??= oreNear(w.ore, w.width, w.height, oc.x, oc.y, 10);
      if (oc.ore & ORE.Copper) { from = o.name; break; }
    }
    const near = c.ore & ORE.Copper ? 1 : c.oreFar & ORE.Copper ? 0.6 : from ? 0.4 : 0;
    if (near > 0 && r() < near * s.pace * wayBias(b.culture, 'craft') / 260) learnIt(K2.copper, c.ore & ORE.Copper ? 'heated green stone from the hills in a kiln with bellows until bright metal ran out of it' : from ? `heated green stone traded from ${from} in a kiln with bellows until bright metal ran out of it` : 'fetched green stone from the far hills and heated it in a kiln with bellows until bright metal ran out of it');
  }
  if (mask2 & K2.copper) place('smithy', 3, 6.5, 2.2);
  // a shrine: where the ancestors' stone stands and many live
  if (!(mask2 & K2.shrine) && aged('houses', 15) && size >= 28 && stoneNear(s, c.x, c.y, 20) && r() < s.pace * wayBias(b.culture, 'faith') / 200) learnIt(K2.shrine, 'set a ring of stones round a house for the spirits, where offerings are left for the ancestors');
  if (mask2 & K2.shrine && size >= 20) place('shrine', 4, 7, 2.4);
  if (built('shrine')) for (const i of members(s, s.cur)) if (member(s, i) && s.grief[i] > 0) s.grief[i] = Math.max(0, s.grief[i] - 0.02); // the dead are looked after
  // chiefs: a big village with a hall or a shrine, and a leader far above the rest
  const lead = b.leader ?? -1;
  if (!b.chief && size >= 40 && aged('houses', 25) && (built('longhouse') || built('shrine')) && lead >= 0 && s.alive[lead] && s.standing[lead] > 0.6 && r() < s.pace / 300) {
    if (!(mask2 & K2.chiefs)) learnIt(K2.chiefs, `became the first chief of ${b.name}: the family of ${s.name[lead]} is set over the others`);
    b.chief = true;
    b.house = { name: s.name[lead], from: day, rulers: 1 };
    event(s, day, `${s.name[lead]} is now chief of ${b.name}; when they die, their child will lead. The house of ${s.name[lead]} rules.`);
  }
  void adults; void phase;
}

/** Cattle raiding: a hostile band drives off beasts from a herd within reach, by night. */
function stockRaid(s: Society, thief: Band, victim: Band, day: number) {
  const vc = campOf(s, victim), tc = campOf(s, thief);
  if (!vc || !tc || !vc.herd || vc.herd.n < 2) return;
  const r = s.rng;
  const walled = vc.structures.some((t) => t.kind === 'palisade' && t.progress >= 1);
  let dogs = false;
  for (const i of members(s, victim.id)) if (s.alive[i] && s.band[i] === victim.id && s.knows[i] & K.dogs) { dogs = true; break; }
  if (r() > (walled ? 0.25 : 1) * (dogs ? 0.6 : 1)) {
    // seen off at the fence: still an insult
    shiftAffinity(s, thief.id, victim.id, -0.05);
    event(s, day, `Men of ${thief.name} came for the ${HERD_NAMES[SPECIES[vc.herd.species].key] ?? 'herd'} of ${victim.name} in the night, and were driven off${walled ? ' at the palisade' : ''}.`);
    victim.raided = day;
    return;
  }
  const sp = SPECIES[vc.herd.species];
  const k = Math.min(vc.herd.n - 1, 1 + Math.floor(r() * 3));
  vc.herd.n -= k;
  // they keep them if they know how (and have room for that kind), else they eat them
  const knowsHerding = members(s, thief.id).some((i) => s.alive[i] && s.band[i] === thief.id && s.knows2[i] & K2.herding);
  if (knowsHerding && tc.base && (!tc.herd || tc.herd.species === vc.herd.species)) { tc.herd = tc.herd ?? { species: vc.herd.species, n: 0 }; tc.herd.n += k; }
  else tc.meat += k * Math.min(sp.mass * 0.4, 60) * MEAT;
  victim.raided = day;
  addGrudge(s, victim, thief.id, 0.4);
  shiftAffinity(s, thief.id, victim.id, -0.12);
  event(s, day, `Men of ${thief.name} drove off ${k} of the ${HERD_NAMES[sp.key] ?? sp.name.toLowerCase()} of ${victim.name} in the night.`);
  for (const i of members(s, victim.id)) if (s.alive[i] && s.band[i] === victim.id && s.age[i] >= ADULT && r() < 0.5) feel(s, i, EMOTE.Anger);
  // a chase that comes to blows now and then
  if (r() < 0.3) clash(s, victim, thief, day);
}

/** True the first time a milestone happens (then never again). */
/** 'an elk', 'a lion' (and capitalised: 'An elk') */
const an = (word: string) => `${/^[aeiou]/i.test(word) ? 'an' : 'a'} ${word}`;
const An = (word: string) => `${/^[aeiou]/i.test(word) ? 'An' : 'A'} ${word}`;

function first(s: Society, key: string): boolean {
  if (s.firsts.has(key)) return false;
  s.firsts.add(key);
  return true;
}

/** An abandoned base camp of this band near (x, y): the pit houses still stand there. */
function oldBase(s: Society, x: number, y: number, r = 4, own = false): Camp | undefined {
  return s.camps.find((o) => o.left >= 0 && o.base && (own ? o.band === s.cur : claimable(s, o)) && o.structures.some((t) => t.kind === 'pithouse' || t.kind === 'house') && Math.hypot(o.x - x, o.y - y) < r);
}

/**
 * May this band move into an empty home? Its own, always; one whose band is gone (died out,
 * merged, moved far off), yes; another band's, only once it has stood empty a year and they are
 * not enemies (a home left for the summer round is still theirs). Not if someone lives by it.
 */
function claimable(s: Society, o: Camp): boolean {
  if (o.band === s.cur) return true;
  const owner = s.bands[o.band];
  const gone = !owner || bandSize(s, owner.id) === 0;
  if (!gone) {
    if (dayNow - o.left < DAYS_PER_YEAR) return false;
    if ((s.bands[s.cur]?.affinity[o.band] ?? 0) < -0.1) return false;
    const oc = campOf(s, owner);
    if (oc && Math.hypot(oc.x - o.x, oc.y - o.y) < 12) return false;
  }
  for (const b of s.bands) if (b.id !== s.cur && bandSize(s, b.id) > 0) { const bc = campOf(s, b); if (bc && Math.hypot(bc.x - o.x, bc.y - o.y) < 8) return false; }
  return true;
}

/**
 * How long the shell of a building outlasts its roof, in years from half fallen to gone (0: it all
 * goes in a few years, like daub, timber, reed and turf). Stone stands for centuries, mud brick
 * melts in a lifetime or two.
 */
function durable(t: Structure): number {
  if (t.kind === 'house' || t.kind === 'longhouse') { const m = t.style === undefined ? -1 : (t.style >> 2) & 7; return m === Wall.Stone ? 250 : m === Wall.Mud ? 80 : 0; }
  return t.kind === 'temple' || t.kind === 'wall' || t.kind === 'castle' || t.kind === 'monastery' || t.kind === 'harbour' || t.kind === 'well' || t.kind === 'shrine' ? 250
    : t.kind === 'market' || t.kind === 'smithy' || t.kind === 'kiln' || t.kind === 'mill' ? 60 : 0;
}

/** What a people can still learn from another's ruins: what stands in stone (tech key, how it is learned there). */
const RUIN_LORE: [string, (of: string) => string][] = [
  ['walls', (of) => `learned to raise walls of fitted stone from the old walls ${of} left standing`],
  ['streets', (of) => `laid out streets along the paved ways ${of} left among the ruins`],
  ['temple', (of) => `raised a temple on the footings of the one ${of} built`],
  ['terraces', (of) => `built up the old terraces ${of} had cut into the hillside`],
  ['irrigation', (of) => `cleared the channels ${of} had dug and brought water to the fields again`],
  ['writing', (of) => `puzzled out the marks ${of} had cut into the old stones`],
  ['aqueduct', (of) => `mended the water channel that ran into the ruins of ${of}`],
];

/** The ruins of a home left a year: whose it was, and what it shows (what they knew when they left). */
function markRuin(s: Society, o: Camp) {
  const b = s.bands[o.band];
  const lore = RUIN_LORE.map(([key]) => key).filter((key) => { const d = b?.known?.[T[key]] ?? -1; return d >= 0 && d <= o.left; });
  const town = o.structures.some((t) => (t.kind === 'temple' || t.kind === 'market' || t.kind === 'wall' || t.kind === 'castle') && durable(t) > 0);
  o.ruin = { of: b?.name ?? 'an older people', town, lore };
}

/**
 * Once a day: homes nobody lives in fall to ruin. After a year empty, fields go back to grass within
 * about a year more; roofs slump, and daub, timber, reed and turf are gone in about five years
 * more. Stone and brick lose their roofs too, but the walls stand roofless for a lifetime (brick)
 * or centuries (stone): ruins a later people may settle in (`oldLore`).
 * A band with nobody left leaves its home as it stands.
 */
function ruins(s: Society, day: number) {
  for (const b of s.bands) {
    const c = s.camps[b.camp];
    if (c && c.band === b.id && c.left < 0 && bandSize(s, b.id) === 0) { c.left = day; c.fire = 0; }
  }
  for (const o of s.camps) {
    if (o.left < 0 || !o.structures.length) continue;
    const away = day - o.left;
    if (away < DAYS_PER_YEAR) continue;
    if (!o.ruin && o.structures.some((t) => durable(t) > 0)) markRuin(s, o);
    for (const t of o.structures) if (lasting(t.kind)) {
      const yrs = durable(t);
      t.progress -= t.kind === 'field' ? 1 / DAYS_PER_YEAR : yrs && t.progress <= 0.5 ? 0.3 / (yrs * DAYS_PER_YEAR) : 1 / (6 * DAYS_PER_YEAR);
    }
    const before = o.structures.length;
    o.structures = o.structures.filter((t) => !lasting(t.kind) || t.progress > 0.2);
    if (before && !o.structures.some((t) => lasting(t.kind))) o.base = false;
  }
}

// ── paths ───────────────────────────────────────────────────────────────────
// Feet wear the ground: every tile walked through gains wear, and wear fades as the grass grows
// back (a few % a day). Where people go the same way day after day (camp to water, camp to the
// berry thickets) a trail appears, then a bare path. Paths are a little quicker to walk, and they
// outlast the camp that made them for a few weeks: later bands find the old ways.
// Roads (level 4): once a people has carts, the busiest paths near home are widened, levelled and
// metalled with gravel for the wheels. A road fades far slower than a path (it is built, not just
// trodden), but it too goes back to grass once nobody uses it.

const WEAR_FADE = 0.95, ROAD_FADE = 0.99;
const LEVEL_UP = [10, 30, 80, 150], LEVEL_DOWN = [6, 20, 60, 12], WEAR_MAX = 240;
const PATH_SPEED = [1, 1.03, 1.07, 1.12, 1.25];
const ROAD_R = 30;

function wearDaily(s: Society, w: WorldData) {
  // where roads are made: round the homes of bands with carts
  const carts: { x: number; y: number }[] = [];
  for (const b of s.bands) { const c = campOf(s, b); if (c && c.base && c.left < 0 && bt(b, 'wheel') && bandSize(s, b.id)) carts.push(c); }
  for (const t of s.worn) {
    const was = s.path[t];
    const v = s.wear[t] * (was === 4 ? ROAD_FADE : WEAR_FADE);
    let lvl = was;
    while (lvl < 3 && v >= LEVEL_UP[lvl]) lvl++;
    if (lvl === 3 && v >= LEVEL_UP[3] && carts.length) {
      const x = t % w.width, y = (t / w.width) | 0;
      if (carts.some((c) => (c.x - x) ** 2 + (c.y - y) ** 2 < ROAD_R * ROAD_R)) lvl = 4;
    }
    if (lvl === 4) { if (v < LEVEL_DOWN[3]) lvl = 3; }
    else while (lvl > 0 && v < LEVEL_DOWN[lvl - 1]) lvl--;
    if (lvl !== was) { s.path[t] = lvl; s.pathVersion++; }
    if (v < 0.5) { s.wear[t] = 0; s.worn.delete(t); } else s.wear[t] = v;
  }
}

const LOOK = 1.6, TRAIL_ANGLES = [0, 0.35, -0.35, 0.7, -0.7];
function followTrail(s: Society, w: WorldData, x: number, y: number, base: number): number {
  let best = base, bestScore = -Infinity;
  for (const off of TRAIL_ANGLES) {
    const a = base + off, t = tileOf(w, x + Math.cos(a) * LOOK, y + Math.sin(a) * LOOK);
    if (t < 0) continue;
    const score = Math.cos(off) + Math.min(1, s.wear[t] / 40) * 0.6;
    if (score > bestScore) { bestScore = score; best = a; }
  }
  return best;
}

/** The worn tiles as a flat list (tile * 8 + level), for the renderer. */
export function pathList(s: Society): number[] {
  const out: number[] = [];
  for (const t of s.worn) if (s.path[t]) out.push(t * 8 + s.path[t]);
  return out;
}

// ── acting ──────────────────────────────────────────────────────────────────

function step(s: Society, w: WorldData, i: number, gx: number, gy: number, speed: number): number {
  const dx = gx - s.x[i], dy = gy - s.y[i], d = Math.hypot(dx, dy);
  if (d < 0.05) { s.moving[i] = 0; return d; }
  // steep ground and deep snow slow people down (snowshoes help in snow)
  const ti = tileOf(w, s.x[i], s.y[i]);
  if (ti >= 0) {
    if (w.terrain[ti] === 2) speed *= 0.6; else if (w.terrain[ti] === 1) speed *= 0.9;
    speed *= PATH_SPEED[s.path[ti]];
    if (ecoRef && ecoRef.flood[ti] > 0.3) speed *= 0.55; // wading
    if (ecoRef && ecoRef.snow[ti] > 0.4) {
      if (knows(s.knows[i], K.snowshoes)) speed *= 0.9;
      else { speed *= 0.55; if (s.rng() < DL / (40 * 60)) learn(s, i, K.snowshoes, dayNow, 'tied branches and hide into snowshoes'); }
    }
  }
  const stp = Math.min(d, speed * DT);
  let base = Math.atan2(dy, dx);
  // desire lines: a walker drifts onto trodden ground that lies roughly the same way, so many
  // feet going much the same way gather into one trail (and an old path pulls people onto it)
  if (speed <= WALK * 1.6 && d > 2.5) base = followTrail(s, w, s.x[i], s.y[i], base);
  // standing where no one could walk (thawed ice, a flooded bank): wade out any way at all
  const boat = inCanoe(s, i);
  const marooned = !personWalkable(w, s.x[i], s.y[i], s.knows[i]) && !(boat && boatWater(w, s.x[i], s.y[i]));
  for (const off of [0, 0.6, -0.6, 1.3, -1.3, 2.2, -2.2]) {
    const a = base + off, nx = s.x[i] + Math.cos(a) * stp, ny = s.y[i] + Math.sin(a) * stp;
    if (!marooned && !personWalkable(w, nx, ny, s.knows[i]) && !(boat && boatWater(w, nx, ny))) continue;
    s.x[i] = nx; s.y[i] = ny;
    s.stuck[i] = 0;
    if (ti >= 0) { const v = s.wear[ti] + stp; s.wear[ti] = v > WEAR_MAX ? WEAR_MAX : v; if (v === stp) s.worn.add(ti); }
    const cx = Math.cos(a), cy = Math.sin(a);
    s.dir[i] = Math.abs(cx) > Math.abs(cy) ? (cx > 0 ? 2 : 3) : cy > 0 ? 0 : 1;
    s.moving[i] = speed > WALK * 1.6 ? 2 : 1;
    return d - stp;
  }
  // boxed in (cliff, deep river, shore): after a couple of seconds, give up and go back
  s.moving[i] = 0;
  s.stuck[i]++;
  if (s.stuck[i] > 20) {
    s.stuck[i] = 0;
    const c = s.camps[s.camp];
    if (s.task[i] === Task.Return || s.task[i] === Task.Travel || !c) { s.x[i] = Math.round(s.x[i]) + 0.5; s.y[i] = Math.round(s.y[i]) + 0.5; }
    s.task[i] = s.task[i] === Task.Return ? Task.Idle : Task.Return;
  }
  return 0;
}

/**
 * What a camp has standing, indexed once per tick (people ask for their bed, shelter and yard every
 * tick, and a town has hundreds of structures). A house finished during the tick shows up the next.
 */
interface CampIx {
  c: Camp; tick: number; len: number;
  /** finished shelters in order; the first and last of each owner (-1 = shared) */
  sh: Structure[]; shFirst: Map<number, Structure>; shLast: Map<number, number>;
  beds: Structure[];
  /** finished houses, long houses and pit houses in order; the last of each owner */
  houses: Structure[]; houseLast: Map<number, Structure>;
  windbreak: boolean;
  /** the first hearth and rack (built or not), and whether anything wants work */
  hearth?: Structure; rack?: Structure; unbuilt: boolean;
}
let campIxNow: CampIx | null = null;
function campIx(c: Camp): CampIx {
  const x = campIxNow;
  if (x && x.c === c && x.tick === tickNow && x.len === c.structures.length) return x;
  const ix: CampIx = { c, tick: tickNow, len: c.structures.length, sh: [], shFirst: new Map(), shLast: new Map(), beds: [], houses: [], houseLast: new Map(), windbreak: false, unbuilt: false };
  for (const t of c.structures) {
    if (t.kind === 'hearth') ix.hearth ??= t;
    if (t.kind === 'rack') ix.rack ??= t;
    if (!ix.unbuilt && needsWork(t)) ix.unbuilt = true;
    if (t.progress < 1) continue;
    if (isShelter(t.kind)) { const o = t.owner ?? NaN; if (!ix.shFirst.has(o)) ix.shFirst.set(o, t); ix.shLast.set(o, ix.sh.length); ix.sh.push(t); }
    if (t.kind === 'bed') ix.beds.push(t);
    if (t.kind === 'house' || t.kind === 'longhouse' || t.kind === 'pithouse') { ix.houses.push(t); if (t.owner !== undefined) ix.houseLast.set(t.owner, t); }
    if (t.kind === 'windbreak') ix.windbreak = true;
  }
  campIxNow = ix;
  return ix;
}

/** Where person i sits/sleeps in camp: their bed, or a spot around the hearth. */
function campSpot(s: Society, i: number): [number, number] {
  const c = s.camps[s.camp];
  if (s.task[i] === Task.Sleep) {
    const ix = campIx(c), sh = ix.sh;
    if (sh.length) {
      // your family's shelter; the unattached share theirs; otherwise squeeze in somewhere
      const mine = ix.shFirst.get(s.family[i]) ?? (s.family[i] === i ? ix.shFirst.get(-1) : undefined) ?? sh[i % sh.length];
      const o = ((i * 7) % 5 - 2) * 0.18;
      return [mine.x + o, mine.y + 0.15];
    }
    const beds = campIx(c).beds;
    if (beds.length) { const b = beds[i % beds.length]; return [b.x, b.y]; }
  }
  const a = (i * 2.399) % (Math.PI * 2);
  // a settlement: people pass the day in their own family's yard; only those come to talk gather at the hearth
  if (s.task[i] !== Task.Socialize) {
    const yard = familyHouse(s, c, i);
    if (yard) { const d = 0.5 + ((i * 0.618) % 1) * 0.6; return [yard.x + Math.cos(a) * d * 1.3, yard.y + 0.7 + Math.abs(Math.sin(a)) * d * 0.6]; }
  }
  // round the fire: a ring that widens with the crowd (a band of 14 sits close; a village does not fit at 1.4 tiles)
  const r = 1.4 * Math.max(1, Math.sqrt(bandCountNow / 16)) * (0.8 + ((i * 0.618) % 1) * 0.4);
  return [c.x + Math.cos(a) * r, c.y + 0.3 + Math.sin(a) * r * 0.8];
}

/** The family's house where a camp has houses (two or more), else null: theirs, or one shared by lot. */
function familyHouse(s: Society, c: Camp, i: number): Structure | null {
  const ix = campIx(c), n = ix.houses.length;
  if (n < 2) return null;
  return ix.houseLast.get(s.family[i]) ?? ix.houses[Math.abs(s.family[i]) % n];
}

function deposit(s: Society, i: number, day: number) {
  const c = s.camps[s.camp];
  if (s.carryFood[i] > 0) {
    s.foodIn += s.carryFood[i]; c.food += s.carryFood[i]; log(s, i, day, `Brought food back to camp.`); s.carryFood[i] = 0;
    if (c.food > 18 && s.rng() < 0.02) learn(s, i, K.caching, day, 'dug a pit lined with bark to keep the surplus');
  }
  if (s.carryMeat[i] > 0) { shareMeat(s, i, day); }
  if (s.carryWood[i] > 0) { c.wood += s.carryWood[i]; s.carryWood[i] = 0; }
}

function act(s: Society, w: WorldData, eco: Ecology, fauna: Fauna, i: number, day: number, night: boolean) {
  const c = s.camps[s.camp];
  const ti = tileOf(w, s.x[i], s.y[i]);
  // anything carried goes into the camp store as soon as you're back in camp
  if (c && (s.carryFood[i] > 0 || s.carryWood[i] > 0 || s.carryMeat[i] > 0) && Math.hypot(c.x - s.x[i], c.y - s.y[i]) < 3 &&
      s.task[i] !== Task.Gather && s.task[i] !== Task.Wood && s.task[i] !== Task.Fish && s.task[i] !== Task.Hunt) deposit(s, i, day);
  if (s.energy[i] < 0.35 && s.rng() < DL / 3) demandShare(s, i, day);
  const loaded = s.carryFood[i] + s.carryWood[i] + s.carryMeat[i] > 0.5;
  const walk = loaded ? CARRY_WALK : WALK;
  s.moving[i] = 0;
  const home = () => {
    const [hx, hy] = campSpot(s, i);
    if (s.embers > 0 && c && Math.hypot(c.x - s.x[i], c.y - s.y[i]) < 1.5) {
      c.fire = s.embers; s.embers = 0;
      event(s, day, `${s.name[i]} kindled a fire from the embers they carried.`);
    }
    if (walkHome(s, w, i, hx, hy, walk) < 0.3) { deposit(s, i, day); unpack(s, i, day); set(s, i, Task.Idle, 'Back at camp'); }
  };
  switch (s.task[i]) {
    case Task.Idle:
    case Task.Socialize:
    case Task.Knap: {
      if (!c) break;
      let [hx, hy] = campSpot(s, i);
      const shop = s.craft[i] && s.task[i] === Task.Knap ? c.structures.find((t) => CRAFT_AT[s.craft[i]].includes(t.kind) && t.progress >= 1) : undefined;
      if (shop) { hx = shop.x + ((i % 3) - 1) * 0.6; hy = shop.y + 0.7; }
      else if (s.task[i] === Task.Knap && familyHouse(s, c, i)) { /* in a settlement, handwork is done in the yard (campSpot) */ }
      else if (s.task[i] === Task.Knap) {
        // stone is worked at the knapping floor, a little downwind of the hearth; flakes pile up
        let floor = c.structures.find((t) => t.kind === 'knap');
        if (!floor) {
          const a = w.windAngle + 0.9;
          for (let k = 0; k < 8 && !floor; k++) {
            const x = c.x + Math.cos(a + k * 0.7) * 2.2, y = c.y + Math.sin(a + k * 0.7) * 2.2;
            if (dryGround(w, x, y, 0) && !c.structures.some((t) => Math.hypot(t.x - x, t.y - y) < 1.2)) {
              floor = { kind: 'knap', x, y, progress: 0, angle: 0 };
              c.structures.push(floor);
            }
          }
        }
        if (floor) {
          const o = (i % 3 - 1) * 0.5;
          hx = floor.x + o; hy = floor.y + 0.25;
          if (Math.hypot(hx - s.x[i], hy - s.y[i]) < 0.4) floor.progress = Math.min(1, floor.progress + DT / 240);
        }
      }
      if (walkHome(s, w, i, hx, hy, WALK) < 0.3 && s.task[i] === Task.Socialize) socialize(s, i, day);
      if (s.task[i] === Task.Knap && s.rng() < DAY / 10 && !knows(s.knows[i], K.spear)) learn(s, i, K.spear, day, 'discovered how to bind a stone point to a spear');
      // flint struck on the wrong stone throws sparks; someone may see them catch in dry moss
      if (s.task[i] === Task.Knap && s.rng() < DL / 3000 && !knows(s.knows[i], K.fireMaking)) learn(s, i, K.fireMaking, day, 'saw sparks from the flint catch in dry moss, and made fire');
      if (s.taskT[i] > 20) s.task[i] = Task.Idle;
      break;
    }
    case Task.Return: {
      // a long way from camp and running low: eat what they carry, or stop to pick what grows here
      // (people walking home from far off, or held up by a stream, starved with the store full)
      if (s.energy[i] < 0.3 && c && Math.hypot(c.x - s.x[i], c.y - s.y[i]) > 4) {
        if (s.carryFood[i] > 0.01) { const t = Math.min(s.carryFood[i], 0.02 * TK); s.carryFood[i] -= t; s.energy[i] += t; s.foodField += t; break; }
        const vt = tileOf(w, s.x[i], s.y[i]);
        if (vt >= 0) {
          const got = eco.berries[vt] > 0.03 ? graze(eco, vt, 'berries', 0.015) * 3 : graze(eco, vt, 'shrub', 0.005) * 2.8 + graze(eco, vt, 'grass', 0.009) * 1.8;
          if (got > 0.002) { s.energy[i] += got; s.foodField += got; break; }
        }
      }
      home(); break;
    }
    case Task.Sleep: {
      if (!c || s.visiting[i] >= 0 || s.move?.started || scouting(s, i)) break; // visitors, scouts and trekkers sleep where they are
      const [hx, hy] = campSpot(s, i);
      walkHome(s, w, i, hx, hy, WALK);
      // a couple sharing their family's shelter at night: children come of it
      const p = s.partner[i];
      if (s.sex[i] === 0 && p >= 0 && s.rng() < 0.006 * YIELD * (0.7 + 0.45 * s.mood[i]) && s.alive[p] && s.task[p] === Task.Sleep && s.pregnant[i] === 0 &&
          s.age[i] < 40 * YEAR && s.energy[i] > 0.5 && Math.hypot(s.x[p] - s.x[i], s.y[p] - s.y[i]) < 1.5 && !nursing(s, i)) {
        s.pregnant[i] = 30;
        log(s, i, day, 'Expecting a child.');
      }
      break;
    }
    case Task.Eat: {
      if (!c || edible(c) <= 0) { set(s, i, Task.Idle, ''); break; }
      // fresh food first, then the dried stores, raw meat last (it gives less than roasted)
      let take = Math.min(0.02 * TK, 1 - s.energy[i]);
      if (c.food > 0) { take = Math.min(take, c.food); c.food -= take; if (c.fire > 0 && knows(s.knows[i], K.cookingRoots)) take *= 1.15; }
      else if (c.dried > 0) { take = Math.min(take, c.dried); c.dried -= take; }
      else { take = Math.min(take, c.meat); c.meat -= take; take *= 0.8; }
      s.energy[i] += take; s.foodEaten += take;
      if (s.energy[i] > 0.95 || edible(c) <= 0) set(s, i, Task.Idle, 'Fed');
      break;
    }
    case Task.Visit: {
      // walking over to another band's camp, staying a day or two, then home
      const host = s.visiting[i];
      const hc = host >= 0 ? s.camps[s.bands[host].camp] : undefined;
      if (!hc || hc.left >= 0 || s.visitT[i] > 1.2) { endVisit(s, i, day); break; }
      if (Math.hypot(hc.x - s.x[i], hc.y - s.y[i]) > 2.5) {
        // living off the land on the way: a hungry traveller stops to pick what grows here
        const vt = tileOf(w, s.x[i], s.y[i]);
        if (s.energy[i] < 0.5 && vt >= 0) {
          const got = eco.berries[vt] > 0.03 ? graze(eco, vt, 'berries', 0.015) * 3 : graze(eco, vt, 'shrub', 0.005) * 2.8 + graze(eco, vt, 'grass', 0.009) * 1.8;
          if (got > 0.002) { s.energy[i] += got; s.foodField += got; break; }
        }
        if (step(s, w, i, hc.x + 1.2, hc.y + 0.8, WALK) === 0 && s.stuck[i] > 10) endVisit(s, i, day);
        break;
      }
      if (s.visitT[i] === 0) arriveVisit(s, i, host, day);
      s.visitT[i] += DAY;
      // guests are fed from the host's store (hospitality, remembered and returned)
      if (s.energy[i] < 0.6 && hc.food > 0.1) { const take = Math.min(0.02, hc.food); hc.food -= take; s.energy[i] += take; }
      // news, stories and know-how pass both ways at the host fire
      for (const j of members(s, host)) {
        if (!s.alive[j] || s.band[j] !== host || Math.abs(s.x[j] - s.x[i]) > 3 || Math.abs(s.y[j] - s.y[i]) > 3) continue;
        if (s.rng() < DL / 20) { bump(s, i, j, 0.03); bump(s, j, i, 0.03); }
        if (s.rng() < DL / 60) {
          const give = firstGap(s, i, j), get = firstGap(s, j, i);
          if (give >= 0 || get >= 0) {
            const [from, to, k] = give >= 0 && (get < 0 || s.rng() < 0.5) ? [i, j, give] : [j, i, get];
            // news only when it is new to the learner's band (a child picking up what their own people know is not)
            let known = false;
            for (let q = 0; q < s.n && !known; q++) if (q !== to && s.alive[q] && s.band[q] === s.band[to] && hasK(s, q, k)) known = true;
            giveK(s, to, k);
            const text = `${s.name[to]} learned ${ALL_KNOWLEDGE[k].name.toLowerCase()} from ${s.name[from]} of ${s.bands[s.band[from]].name}.`;
            if (known) log(s, to, day, text); else event(s, day, text);
          }
        }
      }
      break;
    }
    case Task.Cook: {
      // roasting at the hearth: cooked meat feeds more than raw (and keeps a day or two longer)
      if (!c || c.meat <= 0.02 || c.fire <= 0 || s.taskT[i] > 18) { set(s, i, Task.Idle, ''); break; }
      const a = (i * 1.7) % (Math.PI * 2);
      if (step(s, w, i, c.x + Math.cos(a) * 0.9, c.y + 0.3 + Math.sin(a) * 0.7, WALK) > 0.3) break;
      const m = Math.min(c.meat, 0.012);
      if (s.rng() < DL / 500) learn(s, i, K.cookingRoots, day, 'roasted roots in the embers beside the meat');
      c.meat -= m; c.food += m * 1.3;
      // with more meat than can be eaten before it spoils, someone thinks of drying it
      if (c.meat > 1.2 && !knows(s.knows[i], K.drying) && s.rng() < DL / 40) learn(s, i, K.drying, day, 'hung strips of meat over the smoke to keep them');
      break;
    }
    case Task.Dry: {
      // cutting meat into strips and hanging it on the rack
      const rack = c?.structures.find((t) => t.kind === 'rack' && t.progress >= 1);
      if (!c || !rack || c.meat <= 0.02 || s.taskT[i] > 25) { set(s, i, Task.Idle, ''); break; }
      if (step(s, w, i, rack.x - 0.4, rack.y + 0.3, WALK) > 0.3) break;
      const m = Math.min(c.meat, 0.01);
      c.meat -= m; c.dried += m * 0.9;
      break;
    }
    case Task.Drink: {
      // a guest drinks at the host's well
      const hostC = s.visiting[i] >= 0 ? s.camps[s.bands[s.visiting[i]]?.camp ?? -1] : undefined;
      const well = (hostC ?? c)?.structures.find((t) => t.kind === 'well' && t.progress >= 1) ?? c?.structures.find((t) => t.kind === 'well' && t.progress >= 1);
      // the well when it is nearer than open water and can be walked to (not across a river or a cliff)
      const wd = ti >= 0 ? fauna.waterDist[ti] : 99;
      if (well && wd > 1 && Math.hypot(well.x - s.x[i], well.y - s.y[i]) < Math.min(14, wd) && s.taskT[i] < 20 * DAY_SCALE) {
        if (step(s, w, i, well.x + 0.6, well.y + 0.5, walk) < 0.5) { s.thirst[i] = Math.max(0, s.thirst[i] - 0.08 * TK); if (s.thirst[i] < 0.03) set(s, i, Task.Return, 'Drank at the well'); }
        break;
      }
      if (ti >= 0 && fauna.waterDist[ti] <= 1) {
        s.thirst[i] = Math.max(0, s.thirst[i] - 0.08 * TK);
        if (s.thirst[i] < 0.03) set(s, i, Task.Return, 'Drank');
      } else if (ti >= 0 && fauna.waterNext[ti] >= 0) {
        const n = fauna.waterNext[ti];
        step(s, w, i, (n % w.width) + 0.5, ((n / w.width) | 0) + 0.5, walk);
      } else {
        if (s.visiting[i] >= 0) endVisit(s, i, day); // nothing to drink here: go home
        set(s, i, Task.Return, 'No water found');
      }
      break;
    }
    case Task.Gather: {
      if (s.carryFood[i] >= (knows(s.knows[i], K.baskets) ? 2.6 : 1.6) || s.taskT[i] > 60 * DAY_SCALE) { s.task[i] = Task.Return; break; }
      if (step(s, w, i, s.tx[i], s.ty[i], walk) > 0.3 || ti < 0) break;
      // berries if there are any, otherwise dig roots and tubers (from the shrub layer)
      let got = 0;
      // a forager's working day should feed more than themselves (children, elders, lean days)
      if (eco.berries[ti] > 0.03) {
        got = graze(eco, ti, 'berries', 0.015) * 3;
        if (s.rng() < DL / 700) learn(s, i, K.baskets, day, 'wove grass into a basket to carry more berries');
      } else {
        got = graze(eco, ti, 'shrub', 0.005) * 2.8 + graze(eco, ti, 'grass', 0.009) * 1.8; // roots, tubers, seeds
        if (knows(s.knows[i], K.diggingStick)) got *= 1.35;
        else if (s.rng() < DL / 700) learn(s, i, K.diggingStick, day, 'hardened a stick in the fire to dig out roots');
        if (knows(s.knows[i], K.grinding)) got *= 1.2;
        else if (knows(bandMaskNow, K.diggingStick) && eco.grass[ti] > 0.3 && s.rng() < s.pace * DL / 2500) learn(s, i, K.grinding, day, 'crushed grass seed on a flat stone into meal');
      }
      // round a base camp, tended stands (cleared, replanted, seeded) give more
      if (c && c.base && knows(s.knows[i], K.tending) && Math.hypot(s.x[i] - c.x, s.y[i] - c.y) < 10) got *= 1.25;
      if (s.energy[i] < 0.5) { s.energy[i] += got; s.foodField += got; } else s.carryFood[i] += got;
      if (got < 0.0005) pickSpot(s, w, eco, i, Task.Gather, true);
      break;
    }
    case Task.Fish: {
      const ft = s.target[i];
      if (ft < 0 || s.carryFood[i] >= 1 || s.taskT[i] > 55 * DAY_SCALE) { s.task[i] = Task.Return; break; }
      if (step(s, w, i, s.tx[i], s.ty[i], walk) > 0.3) break;
      const frozen = isFrozen(w, ft, seasonNow);
      if (frozen && !knows(s.knows[i], K.iceFishing)) {
        // the lake is iced over: chip at it and try; someone may work out how
        if (s.rng() < DL / (10 * 60)) learn(s, i, K.iceFishing, day, 'broke a hole in the lake ice and caught fish through it');
        else break;
      }
      const hook = knows(s.knows[i], K.fishHook);
      if (!hook && s.rng() < DL / (20 * 60)) learn(s, i, K.fishHook, day, 'made a hook from a sliver of bone');
      const river = w.river[ft] > 0;
      if (river && !knows(s.knows[i], K.fishWeir) && s.rng() < DL / 800) learn(s, i, K.fishWeir, day, 'drove stakes across the stream to trap fish');
      if (knows(s.knows[i], K.cordage) && !knows(s.knows[i], K.nets) && s.rng() < DL / 800) learn(s, i, K.nets, day, 'knotted cord into a net for fish');
      // a dugout: burnt and scraped out of a big trunk, by those who can make fire, on a lake or the sea
      if (!river && !frozen && !(s.knows2[i] & K2.canoe) && knows(s.knows[i], K.fireMaking) && hook && s.rng() < DL / 3000 * wayBias(s.bands[s.cur]?.culture, 'sea')) learn2(s, i, K2.canoe, day, 'burnt and scraped out a fallen trunk into a boat, and paddled out to where the fish were');
      const afloat = boatWater(w, s.x[i], s.y[i]);
      const gear = (hook ? 1.7 : 1) * (river && knows(s.knows[i], K.fishWeir) ? 1.5 : 1) * (knows(s.knows[i], K.nets) ? 1.4 : 1) * (afloat ? (bt(s.bands[s.cur], 'sail') ? 1.6 : 1.3) : 1);
      if (s.rng() < eco.fish[ft] * 0.05 * gear * (frozen ? 0.7 : 1)) {
        const got = graze(eco, ft, 'fish', 0.04);
        if (got > 0) {
          const food = got * 3.5;
          if (s.energy[i] < 0.5) s.energy[i] += food; else s.carryFood[i] += food;
          if (s.carryFood[i] >= 1) log(s, i, day, `Caught fish${frozen ? ' through the ice' : ''}.`);
        }
      }
      if (eco.fish[ft] < 0.05 && !pickFishSpot(s, w, eco, i)) s.task[i] = Task.Return;
      break;
    }
    case Task.Wood: {
      if (s.carryWood[i] >= 3) { s.task[i] = Task.Return; break; }
      if (s.taskT[i] > 40 * DAY_SCALE) { s.task[i] = Task.Return; break; }
      if (step(s, w, i, s.tx[i], s.ty[i], walk) > 0.3 || ti < 0) break;
      const there = eco.trees[ti] + eco.shrub[ti] * 0.5;
      if (there < 0.1) { pickSpot(s, w, eco, i, Task.Wood); break; }
      s.carryWood[i] += 0.05 * there * YIELD;
      if (s.rng() < DL / 900) learn(s, i, K.cordage, day, 'twisted bark fibre into a cord to bind a bundle');
      eco.trees[ti] = Math.max(0, eco.trees[ti] - 0.0002 * TK);
      break;
    }
    case Task.Tend: {
      if (!c) break;
      if (step(s, w, i, c.x + 0.6, c.y + 0.6, WALK) > 0.3) break;
      if (c.wood >= 1 && c.fire > 0) { c.wood -= 1; c.fire = Math.min(1, c.fire + 0.4); }
      set(s, i, Task.Idle, 'Fed the fire');
      break;
    }
    case Task.MakeFire: {
      if (!c) break;
      if (c.fire > 0) { set(s, i, Task.Idle, 'The fire is lit'); break; }
      if (step(s, w, i, c.x + 0.6, c.y + 0.6, WALK) > 0.3) break;
      if (knows(s.knows[i], K.fireMaking)) {
        if (s.rng() < DT / 20) { c.fire = 0.5; log(s, i, day, 'Struck a fire.'); if (first(s, 'litFire')) event(s, day, `${s.name[i]} lit the fire.`); set(s, i, Task.Idle, 'Lit the fire'); }
      } else if (s.rng() < DL / (12 * 60)) {
        learn(s, i, K.fireMaking, day, 'discovered how to make fire');
        c.fire = 0.5;
        set(s, i, Task.Idle, 'Made fire!');
      }
      if (s.taskT[i] > 50) set(s, i, Task.Idle, 'Gave up trying to make fire for now');
      break;
    }
    case Task.Build: {
      if (!c) break;
      const st = c.structures[s.target[i]];
      if (!st || st.progress >= 1) { set(s, i, Task.Idle, ''); break; }
      const bx = st.kind === 'palisade' ? st.x + Math.cos(st.angle) * (st.radius ?? 6) : st.x + 0.5, by = st.kind === 'palisade' ? st.y + Math.sin(st.angle) * (st.radius ?? 6) : st.y + 0.6;
      if (step(s, w, i, bx, by, WALK) > 0.4) break;
      if (st.kind !== 'field' && st.kind !== 'hearth' && st.kind !== 'bed' && st.kind !== 'knap' && st.progress === 0) {
        const need = st.kind === 'leanto' ? [2, 2, 0, 1][st.style ?? 0] : st.kind === 'pithouse' ? 3 : st.kind === 'house' ? 5 : st.kind === 'granary' ? 4 : st.kind === 'pen' ? 3 : st.kind === 'palisade' ? 12 : st.kind === 'longhouse' ? 9 : st.kind === 'kiln' ? 2 : st.kind === 'well' ? 3 : st.kind === 'shrine' ? 4 : st.kind === 'smithy' ? 5 : 1;
        if (need > 0 && c.wood < need) { set(s, i, Task.Wood, st.kind === 'windbreak' ? 'Need branches for a windbreak' : 'Need poles for a shelter'); pickSpot(s, w, eco, i, Task.Wood); break; }
        c.wood -= need;
      }
      // working hides and poles together, someone sees how hides could make a roof
      if (st.kind === 'leanto' && c.hides >= 2 && !knows(s.knows[i], K.hideTent) && s.rng() < DL / 25) {
        learn(s, i, K.hideTent, day, 'stretched scraped hides over a cone of poles: a tent');
      }
      const secs = (bandKnows2(s, K2.copper) ? 0.7 : 1) * (bt(s.bands[s.cur], 'bronze') ? 0.85 : 1) * (bt(s.bands[s.cur], 'wheel') ? 0.8 : 1) * (st.kind === 'temple' ? 600 : st.kind === 'castle' ? 900 : st.kind === 'monastery' ? 600 : st.kind === 'harbour' ? 500 : st.kind === 'mill' ? 250 : st.kind === 'windmill' ? 300 : st.kind === 'market' ? 200 : st.kind === 'wall' ? 700 : st.kind === 'longhouse' ? 300 : st.kind === 'kiln' ? 90 : st.kind === 'well' ? 160 : st.kind === 'shrine' ? 220 : st.kind === 'smithy' ? 140 : st.kind === 'field' ? 50 : st.kind === 'hearth' ? 8 : st.kind === 'windbreak' ? 20 : st.kind === 'leanto' ? 25 : st.kind === 'tent' ? 35 : st.kind === 'pithouse' ? 110 : st.kind === 'house' ? 170 : st.kind === 'granary' ? 80 : st.kind === 'pen' ? 60 : st.kind === 'palisade' ? 320 : st.kind === 'rack' ? 12 : 6);
      st.progress = Math.min(1, st.progress + DT / secs);
      if (st.progress >= 1) {
        if (ecoRef && TIMBER[st.kind]) fell(w, ecoRef, c.x, c.y, TIMBER[st.kind]!);
        log(s, i, day, `Finished a ${st.kind === 'bed' ? 'grass bed' : st.kind === 'leanto' ? ['lean-to', 'bark hut', 'reed hut', 'grass hut'][st.style ?? 0] : st.kind === 'tent' ? 'hide tent' : st.kind === 'pithouse' ? 'pit house' : st.kind === 'field' ? 'sowing a field' : st.kind === 'pen' ? 'pen for the herd' : st.kind}.`);
        if (st.kind === 'tent' && first(s, 'tent')) event(s, day, 'The first hide tent stands in the camp.');
        if (st.kind === 'pithouse' && first(s, 'pithouse')) event(s, day, 'The first pit house is roofed with turf: a home dug into the earth.');
        if (st.kind === 'house' && first(s, 'house')) event(s, day, 'The first house stands: daubed walls under a thatched roof, built to last a lifetime.');
        if (st.kind === 'granary' && first(s, 'granary')) event(s, day, 'A granary on posts is raised beside the houses: the harvest will keep dry.');
        if (st.kind === 'pen' && first(s, 'pen')) event(s, day, 'A pen of woven fencing is put up for the herd.');
        if (st.kind === 'palisade') event(s, day, 'The palisade is finished: a ring of stakes round the houses, with one gate.');
        if (st.kind === 'mill') event(s, day, 'The mill on the river is finished: the wheel turns and the stones grind.');
        if (st.kind === 'windmill') event(s, day, 'The windmill is finished: its sails turn over the fields.');
        if (st.kind === 'castle') event(s, day, 'The castle is finished: a keep and towers of stone above the town.');
        if (st.kind === 'monastery') event(s, day, 'The monastery is finished: a church, a cloister and cells for the brothers.');
        if (st.kind === 'harbour') event(s, day, 'The quay is finished: ships can tie up at the harbour in any weather.');
        if (st.kind === 'hearth' && c.fire > 0 && first(s, 'emberHearth')) event(s, day, 'The hearth is laid and the carried embers are kept alive in it.');
        set(s, i, Task.Idle, '');
      }
      break;
    }
    case Task.Hunt: {
      const j = s.target[i];
      if (j < 0 || !fauna.alive[j] || s.taskT[i] > 50) {
        if (s.taskT[i] > 50) log(s, i, day, 'Came back empty-handed.');
        s.task[i] = Task.Return; s.stalking[i] = 0; break;
      }
      const d = Math.hypot(fauna.x[j] - s.x[i], fauna.y[j] - s.y[i]);
      if (d > 30) { s.task[i] = Task.Return; s.stalking[i] = 0; log(s, i, day, 'Lost the trail.'); break; }
      const fleeing = fauna.state[j] === AnimalState.Flee;
      // stalk in close, then throw: a hafted spear carries further than a thrust
      const bow = knows(s.knows[i], K.bow);
      const reach = bow ? 6.5 : knows(s.knows[i], K.spear) ? 4.2 : 3.2;
      if (!bow && knows(bandMaskNow, K.spear) && knows(bandMaskNow, K.cordage) && s.rng() < s.pace * DL / 3000) learn(s, i, K.bow, day, 'bent a stave with a cord and shot a small spear far and true: a bow');
      if (knows(s.knows[i], K.cordage) && !knows(s.knows[i], K.snares) && SPECIES[fauna.species[j]].mass < 10 && s.rng() < DL / 300) learn(s, i, K.snares, day, 'set a loop of cord on a hare run');
      s.stalking[i] = d > reach && !fleeing ? 1 : 0;
      if (d < reach) { // throw
        const sp = SPECIES[fauna.species[j]];
        let helpers = 0;
        for (let k = 0; k < s.n; k++) if (k !== i && s.alive[k] && s.task[k] === Task.Hunt && Math.hypot(s.x[k] - s.x[i], s.y[k] - s.y[i]) < 5) helpers++;
        const young = fauna.age[j] < sp.maturity;
        const chance = (0.22 + (bow ? 0.2 : knows(s.knows[i], K.spear) ? 0.12 : 0) + (bandKnows(s, K.dogs) ? 0.08 : 0) + helpers * 0.1 + (fauna.state[j] === AnimalState.Sleep ? 0.25 : 0)) * (1 - sp.defense * (young ? 0.3 : 0.7)) * flintFactor(s);
        if (s.rng() < chance * DT * 4) {
          fauna.hunted[fauna.species[j]]++;
          const eater = fauna.maneater[j] > 0;
          // big game fights for its life: now and then a hunter is gored or kicked as it goes down
          if (sp.mass >= 80 && !young && s.rng() < 0.04 * (1 + sp.defense * 2)) {
            s.health[i] -= 0.2 + sp.mass / 1500;
            log(s, i, day, `Gored by the ${sp.name.toLowerCase()} as it went down.`);
            feel(s, i, EMOTE.Hurt, 0.6);
          }
          const cIdx = kill(fauna, j, Cause.Eaten);
          if (eater) {
            event(s, day, `${s.name[i]} speared the man-eating ${sp.name.toLowerCase()}; its skin hangs by the fire.`);
            beastSlain(s, fauna.uid[j], day);
            s.standing[i] = Math.min(1, s.standing[i] + 0.1);
          }
          // everyone in on the hunt carries a share home (a big animal is more than one load)
          const party = [i];
          for (let k = 0; k < s.n; k++) if (k !== i && s.alive[k] && s.task[k] === Task.Hunt && s.target[k] === j && Math.hypot(s.x[k] - s.x[i], s.y[k] - s.y[i]) < 10) party.push(k);
          for (const k of party) {
            const meat = cIdx >= 0 ? Math.min(fauna.meat[cIdx], 25) : 0;
            if (cIdx >= 0) fauna.meat[cIdx] -= meat;
            s.carryMeat[k] += meat * MEAT;
            if (k !== i) { s.task[k] = Task.Return; s.stalking[k] = 0; log(s, k, day, `Helped bring down ${an(sp.name.toLowerCase())}; carrying meat home.`); }
          }
          // the skin comes home too: a big animal gives a hide (or two), small ones a pelt
          const kg = sp.mass * (young ? 0.3 : 1);
          if (c) c.hides += kg >= 150 ? 2 : kg >= 15 ? 1 : kg >= 2 ? 0.35 : 0;
          log(s, i, day, `Killed ${an((young ? 'young ' : '') + sp.name.toLowerCase())}.`);
          // the chronicle tells of a band's first of each kind, and of big game (a feast for all); a hare is the hunter's own news
          const tellKill = first(s, `kill${s.cur}:${SPECIES.indexOf(sp)}`) || (kg >= 150 && !recentEvent(s, s.cur, day, 10, 'brought down', ''));
          if (tellKill && party.length > 1) event(s, day, `The hunters brought down ${an((young ? 'young ' : '') + sp.name.toLowerCase())}; ${s.name[i]}'s spear struck first.`);
          else if (tellKill) event(s, day, `${s.name[i]} brought down ${an((young ? 'young ' : '') + sp.name.toLowerCase())}.`);
          if (!young) tameYoung(s, i, SPECIES.indexOf(sp), day);
          s.stalking[i] = 0;
          s.task[i] = Task.Return;
          break;
        }
        // close in on a hunter (a man-eater, mostly): cornered, it may turn on them
        const sp2 = SPECIES[fauna.species[j]];
        if (d < 1.6 && sp2.prey.length > 0 && sp2.mass >= 30 && s.rng() < per(0.004)) {
          s.health[i] -= Math.min(0.8, 0.22 + sp2.mass / 320);
          log(s, i, day, `Mauled by the ${sp2.name.toLowerCase()} they were hunting.`);
          scare(fauna, j, s.x[i], s.y[i]);
          s.task[i] = Task.Return; s.stalking[i] = 0;
          break;
        }
      }
      step(s, w, i, fauna.x[j], fauna.y[j], s.stalking[i] ? WALK * 0.9 : fleeing || d < reach ? RUN : WALK * 1.3);
      break;
    }
    case Task.Scavenge: {
      const k = s.target[i];
      if (k < 0 || fauna.meat[k] <= 0 || s.taskT[i] > 50) { s.task[i] = Task.Return; break; }
      if (step(s, w, i, fauna.cx[k], fauna.cy[k], WALK * 1.2) > 0.6) break;
      let guarded = false;
      near(fauna, fauna.cx[k], fauna.cy[k], 5, (j, d2) => { if (isDanger(fauna, j, d2 / 4)) { guarded = true; return true; } });
      if (guarded) { log(s, i, day, 'A predator was guarding the carcass.'); s.task[i] = Task.Return; break; }
      const kg = Math.min(fauna.meat[k], 20);
      fauna.meat[k] -= kg;
      s.carryMeat[i] += kg * MEAT;
      log(s, i, day, 'Took meat from a carcass.');
      s.task[i] = Task.Return;
      break;
    }
    case Task.Travel: {
      const m = s.move;
      if (!m) { set(s, i, Task.Idle, ''); break; }
      // in a file: the leader makes for the new place, everyone else keeps a step behind the one ahead
      m.at ??= new Map(m.order.map((p, q) => [p, q]));
      let k = (m.at.get(i) ?? -1) - 1;
      while (k >= 0 && !s.alive[m.order[k]]) k--;
      const ahead = k >= 0 ? m.order[k] : -1;
      if (ahead < 0 || s.task[ahead] !== Task.Travel || Math.hypot(s.x[ahead] - m.x, s.y[ahead] - m.y) < 2) {
        const a = (i * 2.399) % (Math.PI * 2);
        walkHome(s, w, i, m.x + Math.cos(a) * 1.5, m.y + Math.sin(a) * 1.5, WALK * 0.85);
      } else if (Math.hypot(s.x[ahead] - s.x[i], s.y[ahead] - s.y[i]) > 1.1) {
        step(s, w, i, s.x[ahead], s.y[ahead], WALK);
      }
      break;
    }
    case Task.Raid: {
      const W = s.bands[s.band[i]]?.war;
      const tc = W && !W.struck ? campOf(s, s.bands[W.target]) : undefined;
      if (!W || !tc) { set(s, i, Task.Return, 'Home from the raid'); break; }
      const k = W.members.indexOf(i);
      if (W.kind === 'conquest') {
        // an army rings the camp, outside the walls
        const [px, py] = armyPost(W, i, tc);
        const dc = Math.hypot(tc.x - s.x[i], tc.y - s.y[i]);
        if (dc > 7) step(s, w, i, dc > 12 ? tc.x : px, dc > 12 ? tc.y : py, WALK); // march on the camp, then spread out round it
        else { if (Math.hypot(px - s.x[i], py - s.y[i]) > 1.2 && W.siege === undefined) step(s, w, i, px, py, WALK); armyArrives(s, s.bands[s.band[i]], s.bands[W.target], day); }
        break;
      }
      // the party gathers on the way, then goes in together
      if (Math.hypot(tc.x - s.x[i], tc.y - s.y[i]) > 2.5) step(s, w, i, tc.x + (k % 3 - 1) * 0.7, tc.y + 0.5 + (k >> 1) * 0.4, WALK);
      else resolveRaid(s, s.bands[s.band[i]], s.bands[W.target], day);
      break;
    }
    case Task.Scout: {
      const P = s.bands[s.band[i]]?.party;
      if (!P || !c) { set(s, i, Task.Return, ''); break; }
      if (P.back) walkHome(s, w, i, c.x + 1, c.y + 1, WALK);
      else step(s, w, i, P.tx + (P.members.indexOf(i) ? 0.8 : 0), P.ty, WALK);
      break;
    }
    case Task.Flee: {
      // run away from the danger, bending toward camp where that isn't running at it (up to 75°
      // off straight away), then make for camp: they circle round a beast, not get driven off by it
      const dd = Math.hypot(s.x[i] - s.tx[i], s.y[i] - s.ty[i]) || 1;
      let ax = (s.x[i] - s.tx[i]) / dd, ay = (s.y[i] - s.ty[i]) / dd;
      const hx = c ? c.x - s.x[i] : 0, hy = c ? c.y - s.y[i] : 0;
      if (hx * hx + hy * hy > 9) {
        const turn = Math.max(-1.3, Math.min(1.3, Math.atan2(ax * hy - ay * hx, ax * hx + ay * hy)));
        const cs = Math.cos(turn), sn = Math.sin(turn);
        [ax, ay] = [ax * cs - ay * sn, ax * sn + ay * cs];
      }
      step(s, w, i, s.x[i] + ax * 3, s.y[i] + ay * 3, RUN);
      if (s.taskT[i] > 4) s.task[i] = Task.Return;
      break;
    }
    case Task.Play: {
      const m = s.mother[i];
      if (s.age[i] < 2 * YEAR && m >= 0 && s.alive[m]) { s.x[i] = s.x[m] + 0.3; s.y[i] = s.y[m] + 0.1; break; }
      if (!c) break;
      // older children go out with their mother when she gathers, and pick a little themselves
      if (s.age[i] >= 6 * YEAR && m >= 0 && s.alive[m] && (s.task[m] === Task.Gather || s.task[m] === Task.Fish)) {
        const d = Math.hypot(s.x[m] - s.x[i], s.y[m] - s.y[i]);
        if (d > 1.2) { step(s, w, i, s.x[m] + 0.8, s.y[m] + 0.4, WALK * 1.1); break; }
        const ti = tileOf(w, s.x[i], s.y[i]);
        if (ti >= 0 && s.task[m] === Task.Gather) {
          const got = eco.berries[ti] > 0.03 ? graze(eco, ti, 'berries', 0.006) * 3 : graze(eco, ti, 'shrub', 0.002) * 2.8;
          if (s.energy[i] < 0.7) s.energy[i] += got; else s.carryFood[m] += got;
        }
        break;
      }
      // little ones play round the camp, keeping near an elder if there is one about
      if (s.taskT[i] > 6 || Math.hypot(s.tx[i] - s.x[i], s.ty[i] - s.y[i]) < 0.3) {
        let ax = c.x, ay = c.y;
        for (const k of members(s, s.cur)) if (s.alive[k] && s.age[k] > 50 * YEAR && Math.hypot(s.x[k] - c.x, s.y[k] - c.y) < 4) { ax = s.x[k]; ay = s.y[k]; break; }
        s.tx[i] = ax + (s.rng() - 0.5) * 5; s.ty[i] = ay + (s.rng() - 0.5) * 5; s.taskT[i] = 0;
      }
      if (personWalkable(w, s.tx[i], s.ty[i])) step(s, w, i, s.tx[i], s.ty[i], WALK * 1.2);
      break;
    }
  }
  void night;
}

function learn(s: Society, i: number, bit: number, day: number, how: string) {
  if (knows(s.knows[i], bit)) return;
  // news for the chronicle only if no one in the band knew it (someone working out for themselves
  // what the others already do is their own milestone, not the band's)
  let known = false;
  for (const j of members(s, s.band[i])) if (j !== i && s.alive[j] && knows(s.knows[j], bit)) { known = true; break; }
  s.knows[i] |= bit;
  s.discoveries++;
  const k = KNOWLEDGE.findIndex((_, n) => 1 << n === bit);
  log(s, i, day, `${known ? 'Worked out' : 'Discovered'} ${KNOWLEDGE[k].name.toLowerCase()}!`);
  feel(s, i, EMOTE.Idea, 0.6);
  if (!known) event(s, day, `${s.name[i]} ${how}.`);
}

/** Does band b know this TECH key (any member, as of this morning)? */
/** years since band b first knew a discovery (by key), -1 if it does not */
/** Years a band has known `key` (-1: not at all), counted faster at a quick pace and slower at a slow one
 *  (the square root: pace already scales the chances, so the waits shrink less than the dice). */
function yearsKnown(s: Society, b: Band, key: string, day: number): number { const d = b.known[KI[key]] ?? -1; return d < 0 ? -1 : ((day - d) / DAYS_PER_YEAR) * Math.sqrt(s.pace); }
export const bt = (b: Band | undefined, key: string) => { if (!b?.tech) return false; const k = T[key]; return (b.tech[kWord(k) - 2] & kBit(k)) !== 0; };

function learnT(s: Society, i: number, key: string, day: number, how: string) {
  const k = T[key];
  if (hasK(s, i, k)) return;
  giveK(s, i, k);
  s.discoveries++;
  const b = s.bands[s.band[i]];
  const known = !!b?.tech && (b.tech[kWord(k) - 2] & kBit(k)) !== 0;
  if (b?.tech) b.tech[kWord(k) - 2] |= kBit(k);
  log(s, i, day, `${known ? 'Worked out' : 'Discovered'} ${ALL_KNOWLEDGE[k].name.toLowerCase()}!`);
  feel(s, i, EMOTE.Idea, 0.6);
  if (known) return;
  const prev = s.cur; s.cur = s.band[i];
  event(s, day, `${s.name[i]} ${how}.`);
  s.cur = prev;
}

function learn2(s: Society, i: number, bit: number, day: number, how: string) {
  if (s.knows2[i] & bit) return;
  let known = false;
  for (const j of members(s, s.band[i])) if (j !== i && s.alive[j] && s.knows2[j] & bit) { known = true; break; }
  s.knows2[i] |= bit;
  s.discoveries++;
  const k = KNOWLEDGE2.findIndex((_, n) => 1 << n === bit);
  log(s, i, day, `${known ? 'Worked out' : 'Discovered'} ${KNOWLEDGE2[k].name.toLowerCase()}!`);
  feel(s, i, EMOTE.Idea, 0.6);
  if (!known) event(s, day, `${s.name[i]} ${how}.`);
}

/** At the evening fire: stories pass knowledge on; people pair up; couples conceive. */
function socialize(s: Society, i: number, day: number) {
  const c = s.camps[s.camp];
  const r = s.rng;
  for (const j of members(s, s.cur)) {
    if (j === i || !s.alive[j] || s.task[j] !== Task.Socialize) continue;
    if (Math.hypot(s.x[j] - c.x, s.y[j] - c.y) > 3) continue;
    if (r() < DL / 3000) learn(s, i, K.ochre, day, 'ground red earth into paint for the skin');
    // evenings at the fire: people warm to each other (and grief eases in company)
    if (r() < per(0.02)) { s.opinion[i * MAX_PEOPLE + j] = Math.min(1, s.opinion[i * MAX_PEOPLE + j] + 0.01); s.grief[i] = Math.max(0, s.grief[i] - 0.02); }
    // teaching: j learns something i knows
    if (s.age[j] > 8 * YEAR && r() < per(0.004)) {
      const k = firstGap(s, i, j);
      if (k >= 0) {
        giveK(s, j, k);
        log(s, j, day, `${s.name[i]} taught me ${ALL_KNOWLEDGE[k].name.toLowerCase()}.`);
        s.standing[i] += 0.03; s.opinion[j * MAX_PEOPLE + i] = Math.min(1, s.opinion[j * MAX_PEOPLE + i] + 0.1);
        log(s, i, day, `Taught ${s.name[j]} ${ALL_KNOWLEDGE[k].name.toLowerCase()}.`);
      }
    }
    // pairing
    if (s.partner[i] < 0 && s.partner[j] < 0 && s.sex[i] !== s.sex[j] && s.age[i] > ADULT && s.age[j] > ADULT && Math.abs(s.age[i] - s.age[j]) < 12 * YEAR && r() < per(0.004) && !closeKin(s, i, j)) {
      s.partner[i] = j; s.partner[j] = i;
      log(s, i, day, `Paired with ${s.name[j]}.`); log(s, j, day, `Paired with ${s.name[i]}.`);
      glad(s, i, GLAD.paired, 8); glad(s, j, GLAD.paired, 8);
      event(s, day, `${s.name[i]} and ${s.name[j]} became a pair.`);
    }
  }
  // conception
  const p = s.partner[i];
  const f = s.sex[i] === 0 ? i : p;
  if (p >= 0 && f >= 0 && r() < per(0.009 * (0.7 + 0.45 * s.mood[f])) && s.alive[f] && s.pregnant[f] === 0 && s.age[f] > ADULT && s.age[f] < 40 * YEAR && s.energy[f] > 0.5 && !nursing(s, f)) {
    s.pregnant[f] = 30;
    log(s, f, day, 'Expecting a child.');
  }
}

/** Once a day the band talks it over: stay, or move to a better place? */
function bandCouncil(s: Society, w: WorldData, eco: Ecology, fauna: Fauna, day: number, phase: number) {
  if (s.move) return;
  if (s.gathering && s.gathering.bands.includes(s.cur)) return; // stay for the gathering
  const c = s.camps[s.camp];
  if (!c) return;
  const here = Math.floor(c.y) * w.width + Math.floor(c.x);
  const winterComing = phase > 0.55 && phase < 0.95;
  const coldHere = clamp01((0.45 - (w.temperature[here] + seasonTemp((phase + 0.1) % 1) + coldNow)) * 3);
  const cold = winterComing ? coldHere : coldHere * 0.3;
  const current = siteScore(s, w, eco, fauna, c.x, c.y, c.shelter, cold);
  const days = day - c.founded;
  if (days < 4 && !(ecoRef && ecoRef.flood[here] > 0.3)) return;
  const flooded = !!ecoRef && ecoRef.flood[here] > 0.3;
  // the spring or stream by the camp has dried up (and there is no well): nothing holds them here,
  // not the winter home, not the fields (people die of thirst walking to far water)
  const dry = fauna.waterDist[here] > 5 && !c.structures.some((t) => t.kind === 'well' && t.progress >= 1);
  // cold coming on bare ground (no wood or brush within a fetch, no house to shelter in): they go
  const freezing = coldHere > 0.2 && fuelNear(w, eco, c.x, c.y) < 0.05 && !isHome(c);
  const quickExit = c.food < 1.5 || neighbours(s, c.x, c.y) < -0.4 || flooded || dry || freezing;
  const stay = !flooded && !dry && !freezing;
  // a winter home is not left in winter (unless they are starving there)
  if (c.base && stay && (phase > 0.62 || phase < 0.08) && c.food + c.dried > 0.8) return;
  // spring at a home where they know how to sow: they stay to sow first
  if (c.base && stay && sowingTime(phase) && bandKnows(s, K.sowing) && c.food + c.dried > 1) return;
  // fields sown: they stay to tend and bring them in
  if (c.base && stay && c.structures.some((t) => t.kind === 'field' && t.progress >= 1) && c.food > 1) return;
  if (days < 8 && !quickExit) return; // moving costs days of work: settle in a while
  const r = s.rng;
  let best = current + neighbours(s, c.x, c.y), bx = 0, by = 0, bsh = 0;
  let remembered: (typeof s.places)[number] | null = null;
  let empty: Camp | null = null;
  const consider = (x: number, y: number, sh: number) => {
    const d = Math.hypot(x - c.x, y - c.y);
    if (d < 8 || d > 32) return;
    if (landAt(s.bands[s.cur], x, y) < 2) return; // they camp only on ground they know
    if (!reachable(w, c.x, c.y, x, y, START_KNOWLEDGE)) return;
    const sc = siteScore(s, w, eco, fauna, x, y, sh, cold) - d * 0.006 + neighbours(s, x, y);
    if (sc > best) { best = sc; bx = x; by = y; bsh = sh; remembered = null; }
  };
  for (let k = 0; k < 60; k++) {
    const a = r() * Math.PI * 2, d = 8 + r() * 24;
    consider(c.x + Math.cos(a) * d, c.y + Math.sin(a) * d, 0);
  }
  // places remembered as good at this time of year (the seasonal round): a well-trodden way
  const seasonNext = Math.floor(((phase + 0.05) % 1) * 4);
  const avgYield = s.places.length ? s.places.reduce((a, p) => a + p.yield, 0) / s.places.length : 0;
  for (const p of s.places) {
    if (p.season !== seasonNext || p.yield < avgYield) continue;
    const d = Math.hypot(p.x - c.x, p.y - c.y);
    if (d < 8 || d > 60 || !reachable(w, c.x, c.y, p.x, p.y, START_KNOWLEDGE)) continue;
    const homeBonus = cold > 0.1 && oldBase(s, p.x, p.y) ? 1.4 : 1;
    const sc = siteScore(s, w, eco, fauna, p.x, p.y, p.shelter, cold) * (1.15 + 0.05 * Math.min(4, p.visits)) * homeBonus - d * 0.004 + neighbours(s, p.x, p.y);
    if (sc > best) { best = sc; bx = p.x; by = p.y; bsh = p.shelter; remembered = p; }
  }
  // the winter home: when the cold is coming, the band goes back to its pit houses
  const homeBase = phase > 0.55 && phase < 0.95 ? oldBase(s, c.x, c.y, 60, true) : undefined;
  // empty homes of others (a band died out or moved on): people who know houses move in readily
  // (the walls stand, the fields are cleared); in the cold season any band will take a roof
  const settled = bandKnows(s, K.pitHouse) || cold > 0.1;
  if (settled && !c.base) for (const o of s.camps) {
    if (o.left < 0 || !o.base || o.band === s.cur || !claimable(s, o)) continue;
    // roofless stone and brick count too: the walls are the hard part
    const houses = o.structures.filter((t) => (t.kind === 'house' || t.kind === 'pithouse') && (t.progress > 0.4 || durable(t) > 0)).length;
    if (!houses) continue;
    const d = Math.hypot(o.x - c.x, o.y - c.y);
    if (d < 4 || d > 60 || landAt(s.bands[s.cur], o.x, o.y) < 1 || !reachable(w, c.x, c.y, o.x, o.y, START_KNOWLEDGE)) continue;
    const fields = bandKnows(s, K.sowing) ? o.structures.filter((t) => t.kind === 'field').length * 0.08 : 0;
    const sc = siteScore(s, w, eco, fauna, o.x, o.y, 0, cold) * (1.25 + Math.min(0.3, houses * 0.05)) + fields - d * 0.003 + neighbours(s, o.x, o.y);
    if (sc > best) { best = sc; bx = o.x; by = o.y; bsh = 0; remembered = null; empty = o; }
  }
  if (homeBase && reachable(w, c.x, c.y, homeBase.x, homeBase.y, START_KNOWLEDGE)) {
    const d = Math.hypot(homeBase.x - c.x, homeBase.y - c.y);
    const sc = siteScore(s, w, eco, fauna, homeBase.x, homeBase.y, 0, cold) * 1.6 + 0.05 - d * 0.003 + neighbours(s, homeBase.x, homeBase.y);
    if (d >= 4 && sc > best) { best = sc; bx = homeBase.x; by = homeBase.y; bsh = 0; remembered = { x: bx, y: by, season: 3, yield: 0, shelter: 0, visits: 2 }; }
  }
  // known shelters nearby
  for (let y = Math.max(0, Math.floor(c.y) - 32); y < Math.min(w.height, Math.floor(c.y) + 32); y += 1) {
    for (let x = Math.max(0, Math.floor(c.x) - 32); x < Math.min(w.width, Math.floor(c.x) + 32); x += 1) {
      const sh = w.shelter[y * w.width + x];
      if (sh) consider(x + 0.5, y + 0.5, sh);
    }
  }
  const hungry = c.food < 1.5 && siteFood(w, eco, c.x, c.y, r) < 0.5;
  const crowded = neighbours(s, c.x, c.y) < -0.5; // another band on our ground
  // a tended home with pots and stores is worth staying at: some bands stop moving at all
  const rooted = (c.base && bandKnows(s, K.tending) ? (bandKnows(s, K.pottery) ? 1.8 : 1.4) : 1) * (c.structures.some((t) => t.kind === 'field') ? 2.5 : 1) * (c.structures.some((t) => t.kind === 'house') ? 2 : 1) * (c.herd ? 1.3 : 1);
  const margin = hungry || crowded || flooded || dry || freezing ? 1.0 : (days > 15 ? 1.1 : 1.25) * rooted;
  if (!flooded && considerTrek(s, w, eco, fauna, c, day, phase, Math.max(best, current))) return;
  // a year-round home (houses and fields) is not left for a better camp nearby: farmers stay, and
  // send foragers and hunters out instead. Only flood, hunger or enemies on their ground move them.
  const yearRound = c.base && c.structures.some((t) => (t.kind === 'house' || t.kind === 'pithouse' || t.kind === 'longhouse') && t.progress >= 1) && c.structures.some((t) => t.kind === 'field');
  const starving = c.food + c.dried + c.meat < bandSize(s, s.cur) * 0.3 && s.forage < 0.3;
  // the spring or stream by the houses has dried up (and there is no well): even a village must go
  if (yearRound && !flooded && !starving && !crowded && !dry) return;
  if (best <= Math.max(0.05, current) * margin) return;
  const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
  const reason = empty ? `the houses of ${s.bands[empty.band]?.name ?? 'another band'} stand empty, and they would make a home of them`
    : remembered && oldBase(s, bx, by, 4, true) ? 'winter is coming and their pit houses wait for them'
    : remembered ? `it is time for the ${SEASONS[remembered.season]} camp they know${remembered.visits > 1 ? ' well' : ''}`
    : bsh === 2 && cold > 0.2 ? 'winter is coming and there is a cave'
    : bsh === 1 && cold > 0.2 ? 'winter is coming and there is a rock overhang'
    : flooded ? 'the river has flooded the camp'
    : freezing ? 'the cold is coming, and there is nothing here to burn'
    : dry ? (c.structures.some((t) => t.kind === 'house' || t.kind === 'pithouse') ? 'the water near the houses has dried up' : 'the water here has dried up')
    : crowded ? 'another band is hunting the same ground' : hungry ? 'food here is running out' : 'there is better land';
  const ember = c.fire > 0 && members(s, s.cur).some((j) => member(s, j) && knows(s.knows[j], K.carryFire));
  // decided at the fire; they break camp at first light tomorrow
  // the seasonal round and a move to better ground are routine: the chronicle has them when they arrive
  const routine = !empty && !flooded && !freezing && !dry && !crowded && !(remembered && oldBase(s, bx, by, 4, true)) && (remembered || reason === 'there is better land' || hungry);
  s.move = { x: bx, y: by, shelter: bsh, ember, since: day + 1, depart: tickNow + TICKS_PER_DAY, started: false, order: [] };
  if (routine) s.move.routine = remembered ? `their ${SEASONS[remembered.season]} camp` : hungry ? 'where there is more to eat' : '';
  else event(s, day, `The band agreed to move camp tomorrow: ${reason}.`);
  for (const i of members(s, s.cur)) if (member(s, i)) log(s, i, day, `We move camp tomorrow (${reason}).`);
  for (const i of members(s, s.cur)) if (member(s, i) && s.age[i] >= ADULT && s.rng() < 0.4) feel(s, i, EMOTE.Talk);
}

/** The nearest camp ground within r tiles (x0, y0 itself if it will do) with water close by (3 tiles) and dry ground, or null. */
function wateredSpot(w: WorldData, fauna: Fauna, x0: number, y0: number, r: number): { x: number; y: number } | null {
  const t0 = tileOf(w, x0, y0);
  if (t0 >= 0 && fauna.waterDist[t0] <= 3 && dryGround(w, x0, y0, 1)) return { x: x0, y: y0 }; // fine where they are
  let best: { x: number; y: number } | null = null, bd = Infinity;
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const d = dx * dx + dy * dy;
    if (d >= bd || d > r * r) continue;
    const x = Math.floor(x0) + dx + 0.5, y = Math.floor(y0) + dy + 0.5, t = tileOf(w, x, y);
    if (t < 0 || fauna.waterDist[t] < 1 || fauna.waterDist[t] > 3 || !personWalkable(w, x, y) || !dryGround(w, x, y, 1)) continue;
    const b = w.biome[t];
    if (b === Biome.Marsh || b === Biome.Bog || b === Biome.Snow || b === Biome.Mountain) continue;
    best = { x, y }; bd = d;
  }
  return best;
}

/** The band arrives when most of it is at the new place: found the camp there. */
function arrive(s: Society, w: WorldData, fauna: Fauna, day: number) {
  const m = s.move;
  if (!m) return;
  let alive = 0, there = 0;
  for (const i of members(s, s.cur)) {
    if (!member(s, i)) continue;
    alive++;
    if (Math.hypot(s.x[i] - m.x, s.y[i] - m.y) < 8) there++;
  }
  if (!m.started) return;
  if (there < alive * 0.7) {
    if (day - m.since < (m.long ? 4 + Math.ceil((m.dist ?? 0) / 12) : 3)) return;
    // the move dragged on: make camp where most of the band is
    let sx = 0, sy = 0;
    for (const i of members(s, s.cur)) if (member(s, i)) { sx += s.x[i]; sy += s.y[i]; }
    let cx = sx / alive, cy = sy / alive;
    if (!personWalkable(w, cx, cy)) { const k = members(s, s.cur).find((i) => member(s, i))!; cx = s.x[k]; cy = s.y[k]; }
    // not out in dry country, though: the nearest ground by water within a short walk; with none,
    // they turn back once the way they came (they walked it, and there was water there)
    const near = wateredSpot(w, fauna, cx, cy, 12);
    if (!near && m.from && !m.back && Math.hypot(m.from.x - cx, m.from.y - cy) > 4) {
      m.back = true; m.x = m.from.x; m.y = m.from.y; m.shelter = 0; m.since = day; m.long = false;
      event(s, day, 'They could find no way through to water, and turned back the way they came.');
      return;
    }
    m.x = near?.x ?? cx; m.y = near?.y ?? cy; m.shelter = 0;
  }
  foundCamp(s, w, m.x, m.y, m.shelter, day, m.ember);
  planBeds(s, w, s.camps[s.camp]);
  computeFamilies(s);
  planShelters(s, w, s.camps[s.camp]);
  buildHomeField(s, w);
  const place = placeWords(w, m.x, m.y), rock = m.shelter === 2 ? 'in a cave, ' : m.shelter === 1 ? 'under a rock overhang, ' : '';
  event(s, day, m.long ? `After ${day - m.since} days on the trail they made camp in their new country, ${place}.`
    : m.routine?.startsWith('their') ? `They moved to ${m.routine}, ${rock}${place}.`
    : m.routine ? `They moved on ${m.routine} and made camp ${rock}${place}.`
    : `They made camp ${rock}${place}.`);
  s.move = null;
  for (const i of members(s, s.cur)) if (member(s, i)) set(s, i, Task.Return, 'Arrived; settling in');
}

/** Called once after creation (beds need the people). */
export function settleIn(s: Society, w: WorldData) {
  // the founding people's customs: how they bury, share and settle quarrels
  const r = s.rng;
  s.tradition = { burial: (r() < 0.5 ? 1 : r() < 0.6 ? 2 : 0) as 0 | 1 | 2, kinFirst: r() < 0.35, talkItOut: r() < 0.65, residence: (r() < 0.45 ? 0 : r() < 0.4 ? 1 : 2) as 0 | 1 | 2 };
  s.bands = [{ id: 0, name: 'The band', parent: -1, founded: 0, affinity: [1], color: Math.floor(r() * 8), known: ALL_KNOWLEDGE.map(() => -1), camp: s.camp, move: null, home: s.home, forage: s.forage, embers: 0, tradition: s.tradition, places: s.places, range: newRange(w), culture: newCulture() }];
  // the country they walked in from: known, about a day's walk round the first camp
  if (s.camps[s.camp]) for (let dy = -40; dy <= 40; dy += 8) for (let dx = -40; dx <= 40; dx += 8) if (dx * dx + dy * dy <= 1600) walkLand(s.bands[0], s.camps[s.camp].x + dx, s.camps[s.camp].y + dy);
  s.band.fill(0); rosterChanged(s); s.cur = 0;
  // everyone starts knowing everyone: mothers and children, partners close; the rest friendly
  for (let i = 0; i < s.n; i++) for (let j = 0; j < s.n; j++) {
    if (i === j || !s.alive[i] || !s.alive[j]) continue;
    const kin = s.mother[i] === j || s.mother[j] === i || s.partner[i] === j;
    s.opinion[i * MAX_PEOPLE + j] = kin ? 0.6 : 0.1 + (r() - 0.5) * 0.3;
  }
  computeFamilies(s);
  planBeds(s, w, s.camps[s.camp]);
  buildHomeField(s, w);
  arriveOnFoot(s, w);
}

/**
 * The opening: the band comes walking in together from a few tiles off, as if it had just
 * found the place, rather than standing there at tick 0. They head straight for the camp.
 */
function arriveOnFoot(s: Society, w: WorldData) {
  const c = s.camps[s.camp];
  const r = s.rng;
  // come in from a walkable direction a few tiles out
  let ax = c.x, ay = c.y;
  for (let k = 0; k < 24; k++) {
    const a = r() * Math.PI * 2, d = 9 + r() * 3;
    const x = c.x + Math.cos(a) * d, y = c.y + Math.sin(a) * d;
    if (personWalkable(w, x, y) && reachable(w, x, y, c.x, c.y, START_KNOWLEDGE)) { ax = x; ay = y; break; }
  }
  for (let i = 0; i < s.n; i++) {
    if (!s.alive[i]) continue;
    for (let k = 0; k < 8; k++) {
      const x = ax + (r() - 0.5) * 3, y = ay + (r() - 0.5) * 3;
      if (personWalkable(w, x, y)) { s.x[i] = x; s.y[i] = y; break; }
    }
    set(s, i, Task.Return, 'Arriving at the new camp');
  }
  // the fire comes with them
  s.embers = c.fire; c.fire = 0;
  s.bands[0].embers = s.embers;
}

export const livingCount = (s: Society) => { let n = 0; for (let i = 0; i < s.n; i++) if (s.alive[i]) n++; return n; };

/** Internals exposed for tests only. */
export const _test = { log, uniqueName, wateredSpot, reign, ruins, durable, foundCamp, raze, levies, faithDaily, crisis, mission, faithBond, holyWar, spiritsOf, findPrey, landYearly, rising, leaders, presetLeaving, quarter, siteNear, goodsDaily, scarcity, bestGood, exchange, routesYearly, diplomacyDaily, alliesOf, launchCampaign, armyArrives, siegeDay, battle, rebellion, campaign, territoryDaily, fields, fell, woodDaily, polityDaily, drawIntoTowns, bandEra, reformation, moodDaily, specialists, bandSize, houseSlot, houseForm, cultureDaily, techDaily, records, noteKnowledge, hasK, giveK, firstGap, catchSickness, epidemics,
  sendTrader, launchRaid, resolveRaid, feuds, makePeace, villageEra, maybeSplit, outlawLife, stockRaid, campOf, useBand, farScore,
  reachable: (w: WorldData, ax: number, ay: number, bx: number, by: number) => reachable(w, ax, ay, bx, by, START_KNOWLEDGE),
  /** run the trek decision for band 0 as if the council sat today (spring) */
  forceTrek: (s: Society, w: WorldData, eco: Ecology, fauna: Fauna, day: number) => {
    useBand(s, s.bands[0]);
    const ok = considerTrek(s, w, eco, fauna, s.camps[s.camp], day, 0.2, 0);
    keepBand(s, s.bands[0]);
    return ok;
  },
};
