// Messages between the main thread (rendering/UI) and the sim worker.
// Keep this the ONLY coupling between the two sides.

import type { GameTime } from './clock';
import type { WorldData } from './worldgen';

/** Ecology fields quantised to bytes (0..255 = 0..1), one per tile. Sent once per day. */
export interface NatureSnapshot {
  day: number;
  grass: Uint8Array;
  shrub: Uint8Array;
  trees: Uint8Array;
  snow: Uint8Array;
  vigor: Uint8Array;
  soil: Uint8Array;
  berries: Uint8Array;
  /** flood water on the plain, 0..255 */
  flood?: Uint8Array;
  /** fresh silt, 0..255 */
  silt?: Uint8Array;
  /** charred ground after a fire, 0..255 */
  char?: Uint8Array;
  /** the cold of the age that day (≤ 0, added to the season's temperature) */
  cold?: number;
}

/** Tiles on fire (index y * width + x) and how hot each burns (0..255). Sent with every time update. */
export interface FireSnapshot {
  idx: Int32Array;
  heat: Uint8Array;
}

/** Coarse weather grid (cells of `cell` tiles), sent with every time update. */
export interface WeatherSnapshot {
  gw: number;
  gh: number;
  cell: number;
  cloud: Float32Array;
  rain: Float32Array;
  /** -1..1 slow wet/dry anomaly */
  anomaly: number;
  /** direction fronts are moving, radians */
  windAngle: number;
}

/** Every live animal (index i across the arrays), plus carcasses. Sent with every time update. */
export interface FaunaSnapshot {
  count: number;
  uid: Uint32Array;
  /** tile coordinates (float) */
  x: Float32Array;
  y: Float32Array;
  /** index into SPECIES */
  species: Uint8Array;
  /** Anim: 0 stand, 1 walk, 2 run, 3 eat, 4 sleep */
  anim: Uint8Array;
  facing: Int8Array;
  /** bit 0 = male, bit 1 = young */
  flags: Uint8Array;
  carcX: Float32Array;
  carcY: Float32Array;
}

/** The people and their camps, sent with every time update. */
export interface SocietySnapshot {
  count: number;
  uid: Uint32Array;
  x: Float32Array;
  y: Float32Array;
  /** 0 down, 1 up, 2 right, 3 left */
  dir: Uint8Array;
  /** 0 still, 1 walk, 2 run */
  moving: Uint8Array;
  /** index into people.TASK_NAMES; TASK_CANOE = fishing from a dugout out on the water (drawn in a canoe) */
  task: Uint8Array;
  /** skin | hair << 2 | long hair << 5 */
  look: Uint8Array;
  /** bit 0 male, bit 1 child, bit 2 elder, bit 3 hunter, bit 4 carrying food, bit 5 wood, bit 6 meat */
  flags: Uint8Array;
  /** a feeling shown over the head (people.EMOTE), 0 = none */
  emote: Uint8Array;
  /** the band's marker colour (bits 0–2, 0..7), so the player can tell bands apart; bit 4 shell necklace, bit 5 ochre paint, bit 6 a chief (feathered headdress) */
  band: Uint8Array;
  camps: CampSnapshot[];
}
export interface CampSnapshot {
  id: number;
  x: number; y: number;
  active: boolean;
  /** days since the camp was made (trodden ground spreads as it ages) */
  age: number;
  fire: number;
  /** stores, drawn as piles: food (energy units), firewood (armfuls), hides */
  food: number; wood: number; hides: number;
  /** raw and dried meat; someone roasting at the fire right now */
  meat: number; dried: number; cooking: boolean;
  structures: { kind: 'hearth' | 'windbreak' | 'bed' | 'leanto' | 'tent' | 'knap' | 'rack' | 'pithouse' | 'field' | 'house' | 'granary' | 'pen' | 'palisade' | 'longhouse' | 'kiln' | 'well' | 'shrine' | 'smithy' | 'temple' | 'market' | 'wall' | 'mill' | 'windmill' | 'castle' | 'monastery' | 'harbour'; grow?: number; fallow?: boolean; radius?: number; owner?: number; style?: number; x: number; y: number; progress: number; angle: number }[];
  /** tame beasts kept here: species key (as in species.ts) and how many */
  herd?: { key: string; n: number };
  /** the name shown on the map: the band living here, or 'Ruins of …'; its era (bandEra), -1 for ruins */
  name?: string; era?: number;
}

export type ToSim =
  /** startDay > 0 fast-forwards the sim that many days before the first snapshot */
  | { type: 'generate'; seed: string; size: number; startDay?: number; /** history pace (Society.pace) */ pace?: number; /** population cap (people slots), default MAX_PEOPLE */ cap?: number }
  /** how fast inventions come (Society.pace): a setting, applied from now on */
  | { type: 'setPace'; pace: number }
  | { type: 'setSpeed'; speed: number } // 0 = paused
  /** the person the player is looking at (uid), or 0 for none: the worker sends their PersonDetail */
  | { type: 'select'; uid: number }
  /** the tiles on screen: the global server sends only people and animals there (the worker ignores it) */
  | { type: 'view'; view: { x0: number; y0: number; x1: number; y1: number } };

export type FromSim =
  | { type: 'world'; world: WorldData }
  | { type: 'detail'; detail: SocietyDetail }
  | { type: 'person'; person: PersonDetail | null }
  | { type: 'time'; time: GameTime; speed: number; /** speed actually reached (can fall short at high speeds) */ actual?: number; weather?: WeatherSnapshot; seasonTemp: number; fauna?: FaunaSnapshot; society?: SocietySnapshot; fires?: FireSnapshot }
  | { type: 'nature'; nature: NatureSnapshot };

/** The global world (server/): what a browser gets on top of what the worker sends. */
export type FromServer =
  | FromSim
  /** first message: the island to make from the seed (or fetch from /world if the hash differs), the server's build, how fast time runs */
  | { type: 'hello'; seed: string; size: number; worldHash: string; build: string; protocol: number; tickMs: number; yearSeconds: number };
/** Bumped when the messages between the global server and browsers change. */
export const GLOBAL_PROTOCOL = 1;

/** Slow-changing society facts for the UI panels (sent about once a second). */
export interface SocietyDetail {
  day: number;
  bands: { id: number; name: string; color: number; size: number; era: number; herd?: string; leader: string; goods: string; land: number; scouts: boolean; trek: boolean; feud: string; raiding: boolean; captives: number; sick: string; /** what others call them (their ways), and how they build */ identity: string; builds: string; /** the band's mood in words, with its main causes */ mood: string; /** its specialists, e.g. '2 smiths, 1 priest' */ crafts: string; /** who rules (a king, the temple keepers, a market league), '' if elders or a plain chief */ rule: string; /** alliances and overlords, e.g. 'Allied with Oak Folk' */ ties: string; /** a chiefdom's ruling house and the one before it ('' none) */ house: string; /** who has led them, latest last, e.g. 'Ana (year 3), Bo, her heir (year 20)' */ rulers: string; /** the faith they keep, e.g. 'Keep the way of Ana (purity), taught by Ana in year 80' ('' none) */ faith: string; /** its id (-1 none) and whether it is a revealed faith (for the faith map) */ faithId: number; revealed: boolean; /** who holds the land, e.g. 'Fields go to the eldest son: 14 farmers, 6 landless, 3 high born' ('' without fields) */ estates: string; x: number; y: number; known: number[]; adults: number; children: number; /** the next era and what it needs: [part, has it] */ next: { era: number; parts: [string, boolean][] } | null }[];
  /** the latest chronicle lines (newest last) */
  events: { day: number; text: string }[];
  /** who claims the land: band id per cell×cell-tile cell (-1 none); sent only when it changed */
  territory?: { cols: number; cell: number; owner: Int16Array };
  /** trade routes between camps (tiles), with how much went along each lately */
  routes: { ax: number; ay: number; bx: number; by: number; n: number }[];
  /** the island year by year: people, bands, highest era */
  annals: { year: number; people: number; bands: number; era: number; starved?: number; ill?: number; killed?: number; cold?: number; lean?: number }[];
  /** each band's own chronicle (newest last), by band id */
  bandEvents: { day: number; text: string }[][];
  /** graves and middens on the land */
  marks: { kind: 'grave' | 'midden' | 'stone'; x: number; y: number; day: number; style: number; name: string }[];
  /** worn tiles (tile * 4 + level: 1 track, 2 trail, 3 path); only sent when they changed */
  paths?: number[];
}

/** Everything the person card shows about one person (sent a few times a second while selected). */
export interface PersonDetail {
  uid: number; name: string; age: number; male: boolean; alive: boolean;
  band: string; bandColor: number; look: number; flags: number;
  task: number; why: string;
  energy: number; thirst: number; fatigue: number; cold: number; health: number;
  partner: string | null; mother: string | null; father: string | null; children: string[];
  /** the wider family: mother's mother, brothers and sisters, how many grandchildren live; '†' marks the dead */
  grandmother: string | null; siblings: string[]; grandchildren: number;
  knows: string[]; standing: number;
  /** the sicknesses they have lived through (safe from them for life) */
  had?: string[];
  /** happiness 0..1, and what weighs on it or lifts it most (e.g. '+a partner', '-hungry') */
  mood: number; moodWhy: string[];
  x: number; y: number;
  log: { day: number; text: string }[];
  /** the milestones of their life, oldest first (people.ts MILESTONE): what they will be remembered by */
  life?: { day: number; text: string }[];
}

/** A person-snapshot task value: fishing afloat in a dugout canoe. */
export const TASK_CANOE = 200;
