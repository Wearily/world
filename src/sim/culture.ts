// A people's culture: what makes one band unlike another (docs/PROGRESSION.md §2–3). Pure data and
// pure functions; people.ts feeds it from what members actually do, and reads it back as biases.
//
// Ways: how much of a band's life goes into each kind of work (0..1, moving over a few years).
// Each comes from something you can see: hours spent fishing or hunting, fields, herds, raids,
// trading trips, kilns, shrines. They bias what the band discovers next, how it behaves, and the
// name others give it ("the fisher folk").
//
// House form and layout: fixed when a band first builds houses, from what is to hand round its home
// (timber, stone, reeds, clay; climate) and its tradition, then inherited by daughter bands, who keep
// the plan but take the walls and roof from their own land.

import { Biome, isWater } from './biomes';
import type { WorldData } from './worldgen';

export const WAYS = ['sea', 'herd', 'field', 'hunt', 'war', 'trade', 'craft', 'faith'] as const;
export type Way = (typeof WAYS)[number];
export const W: Record<Way, number> = Object.fromEntries(WAYS.map((k, i) => [k, i])) as Record<Way, number>;

/** House plan, wall and roof. Encoded in a structure's `style` (bits 0–1 plan, 2–4 wall, 5–7 roof, 8 an upper storey). */
export const Plan = { Round: 0, Rect: 1, Oval: 2 } as const;
export const Wall = { Daub: 0, Timber: 1, Stone: 2, Reed: 3, Mud: 4, Turf: 5 } as const;
export const Roof = { Thatch: 0, Turf: 1, Reed: 2, Flat: 3, Shingle: 4 } as const;
export interface HouseForm { plan: number; wall: number; roof: number }
export const encodeForm = (f: HouseForm) => (f.plan & 3) | ((f.wall & 7) << 2) | ((f.roof & 7) << 5);
export const STOREY = 1 << 8;

/**
 * Houses climb with the era (docs/PROGRESSION.md §7, track 2), still in the people's own form: a
 * town rebuilds its daub, reed and turf in stone where there is stone, mud brick in dry country,
 * timber otherwise; a city's long-sided houses gain an upper storey; a borough squares its round
 * houses. `style` is the house as it stands; returns the style the town wants now.
 */
export function townForm(style: number, era: number, land: Land): number {
  let plan = style & 3, wall = (style >> 2) & 7, roof = (style >> 5) & 7;
  if (era >= 5 && (wall === Wall.Daub || wall === Wall.Reed || wall === Wall.Turf)) {
    wall = land.stone > 0.12 ? Wall.Stone : land.dry > 0.3 ? Wall.Mud : Wall.Timber;
    roof = wall === Wall.Mud ? Roof.Flat : roof === Roof.Reed || roof === Roof.Turf ? (wall === Wall.Timber ? Roof.Shingle : Roof.Thatch) : roof;
  }
  if (era >= 7 && plan !== Plan.Rect) plan = Plan.Rect;
  const up = era >= 6 && plan === Plan.Rect ? STOREY : style & STOREY;
  return plan | (wall << 2) | (roof << 5) | up;
}
export const decodeForm = (style: number): HouseForm => ({ plan: style & 3, wall: (style >> 2) & 7, roof: (style >> 5) & 7 });
export const WALL_NAMES = ['wattle and daub', 'timber', 'dry stone', 'reed', 'mud brick', 'turf'];
export const ROOF_NAMES = ['thatch', 'turf', 'reed', 'a flat roof', 'shingles'];
export const PLAN_NAMES = ['round', 'long-sided', 'oval'];

/** How houses are set out: round an open space, in a row along the water, in family compounds, spread among the fields. */
export const Layout = { Ring: 0, Row: 1, Cluster: 2, Scatter: 3, Street: 4 } as const;
export const LAYOUT_NAMES = ['round an open space', 'in a row along the water', 'in family yards', 'spread among the fields', 'along laid-out streets'];

export interface Culture {
  /** by WAYS index, 0..1 */
  ways: number[];
  house?: HouseForm | null;
  layout?: number;
  /** the line (direction, radians) a row of houses follows */
  rowAngle?: number;
  /** the house plan their parents built (a daughter band keeps it, with new walls) */
  planPref?: number;
}

export const newCulture = (): Culture => ({ ways: WAYS.map(() => 0) });
/** A daughter band carries its parents' ways and forms (it will re-take walls from its own land). */
export const forkCulture = (c: Culture): Culture => ({ ways: [...c.ways], house: c.house ? { ...c.house } : null, layout: c.layout, rowAngle: c.rowAngle, planPref: c.planPref });

/** One day's drift toward what the band is doing now (`now`, by WAYS index; time constant ~3 years). */
export function driftWays(c: Culture, now: number[], daysPerYear: number) {
  const a = 1 / (3 * daysPerYear);
  for (let k = 0; k < WAYS.length; k++) c.ways[k] = Math.min(1, Math.max(0, c.ways[k] + (Math.min(1, now[k]) - c.ways[k]) * a));
}
/** A deed that marks a people (a raid, a trading trip): a step toward that way. */
export function markWay(c: Culture | undefined, way: Way, amount: number) {
  if (!c) return;
  c.ways[W[way]] = Math.min(1, c.ways[W[way]] + amount);
}
/** How strongly a way pushes something it causes: 0.5 for a people that never does it, up to ~2.5. */
export const wayBias = (c: Culture | undefined, way: Way) => 0.5 + 2 * (c?.ways[W[way]] ?? 0);

const IDENTITY: Record<Way, string> = {
  sea: 'fisher folk', herd: 'herders', field: 'farmers', hunt: 'hunters', war: 'raiders', trade: 'traders', craft: 'craftsmen', faith: 'keepers of the stones',
};
/** What others call them: their strongest one or two ways (only those that mark them). */
export function identity(c: Culture | undefined, opts: { copper?: boolean; shrine?: boolean; canoe?: boolean } = {}): string {
  if (!c) return '';
  const order = WAYS.map((k, i) => ({ k, v: c.ways[i] })).sort((a, b) => b.v - a.v).filter((x) => x.v > 0.22);
  const name = (k: Way) => (k === 'craft' && opts.copper ? 'smiths' : k === 'faith' && opts.shrine ? 'shrine keepers' : k === 'sea' && opts.canoe && c.ways[W.sea] > 0.5 ? 'boat people' : IDENTITY[k]);
  if (!order.length) return 'foragers';
  if (order.length === 1 || order[1].v < order[0].v * 0.6) return name(order[0].k);
  return `${name(order[0].k)} and ${name(order[1].k)}`;
}

/** What the land round (x, y) offers to build with, and its climate. */
export interface Land { timber: number; stone: number; reed: number; dry: number; cold: number; water: number; waterAngle: number; flat: number }
export function landAround(w: WorldData, trees: Float32Array, x: number, y: number, r = 8): Land {
  let n = 0, timber = 0, stone = 0, reed = 0, dry = 0, cold = 0, flat = 0, wx = 0, wy = 0, water = 0;
  for (let dy = -r; dy <= r; dy += 2) for (let dx = -r; dx <= r; dx += 2) {
    if (dx * dx + dy * dy > r * r) continue;
    const tx = Math.floor(x + dx), ty = Math.floor(y + dy);
    if (tx < 0 || ty < 0 || tx >= w.width || ty >= w.height) continue;
    const i = ty * w.width + tx, b = w.biome[i];
    if (isWater(b) || w.river[i] >= 2) { water++; wx += dx; wy += dy; if (isWater(b)) continue; }
    n++;
    timber += trees[i];
    if (w.terrain[i] >= 2 || b === Biome.Mountain || b === Biome.Cliffs || b === Biome.Badlands || b === Biome.Tundra || b === Biome.Heath || b === Biome.AlpineMeadow) stone++;
    if (b === Biome.Marsh || b === Biome.Mangrove || b === Biome.Bog || b === Biome.Beach) reed++;
    if (b === Biome.Desert || b === Biome.Dunes || b === Biome.Savanna || b === Biome.Steppe || b === Biome.Badlands) dry++;
    if (w.temperature[i] < 0.3) cold++;
    if (w.terrain[i] === 0) flat++;
  }
  const m = Math.max(1, n);
  return { timber: timber / m, stone: stone / m, reed: reed / m, dry: dry / m, cold: cold / m, flat: flat / m, water: water / Math.max(1, n + water), waterAngle: Math.atan2(wy, wx) };
}

/**
 * The house a people builds here: walls and roof from what is to hand (with a little chance, as two
 * peoples on the same land can still choose differently), the plan from tradition if they have one.
 */
export function chooseHouse(land: Land, r: () => number, plan?: number): HouseForm {
  const score = [
    0.35 + land.flat * 0.2, // daub: clay, hazel and straw: the plains default
    land.timber * 1.6 - land.dry, // timber: needs a forest
    land.stone * 1.4 + land.cold * 0.3 - land.timber * 0.4, // dry stone: stony or cold, treeless
    land.reed * 1.8, // reed: marsh and shore
    land.dry * 1.5 - land.cold, // mud brick: dry country
    land.cold * 1.1 - land.timber * 0.5 + land.stone * 0.2, // turf: cold and treeless
  ].map((v) => v + r() * 0.25);
  let wall = 0;
  for (let k = 1; k < score.length; k++) if (score[k] > score[wall]) wall = k;
  const roof = wall === Wall.Mud ? Roof.Flat
    : wall === Wall.Reed ? Roof.Reed
    : wall === Wall.Turf ? Roof.Turf
    : wall === Wall.Stone ? (land.cold > 0.4 || r() < 0.4 ? Roof.Turf : Roof.Thatch)
    : wall === Wall.Timber ? (r() < 0.45 ? Roof.Shingle : Roof.Thatch)
    : Roof.Thatch;
  // timber and mud brick go up square; reed, turf and stone tend round; daub either way
  const p = plan ?? (wall === Wall.Timber || wall === Wall.Mud ? Plan.Rect : wall === Wall.Daub ? (r() < 0.6 ? Plan.Round : Plan.Rect) : r() < 0.7 ? Plan.Round : Plan.Oval);
  return { plan: p, wall, roof };
}

/**
 * How they set their houses out. A shore or river bank pulls houses into a row; herders and a people
 * at war keep family yards; farmers on open flat land spread out among their fields; otherwise a
 * ring round the open space where the fire was.
 */
export function chooseLayout(land: Land, c: Culture, r: () => number): number {
  const ways = c.ways;
  const score = [
    0.4,
    land.water > 0.06 ? 0.55 + land.water : 0,
    ways[W.herd] * 0.8 + ways[W.war] * 0.8,
    ways[W.field] * 0.9 * land.flat - ways[W.war] * 0.5,
  ].map((v) => v + r() * 0.3);
  let best = 0;
  for (let k = 1; k < score.length; k++) if (score[k] > score[best]) best = k;
  return best;
}
