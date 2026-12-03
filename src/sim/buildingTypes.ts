// Building catalog: the sim-side facts about every building (no art here).
// Footprints are in tiles. Costs/times are first-pass numbers to tune later.

import type { Era, Role } from './roles';

export type BuildingCategory =
  | 'housing' // where people sleep; sets population cap
  | 'food' // produces food
  | 'storage' // holds resources, slows spoilage
  | 'crafting' // turns materials into tools/goods
  | 'social' // gathering spots; morale, relationships
  | 'leadership' // seat of power; enables laws/decisions
  | 'spiritual' // traditions, elders, discoveries
  | 'defense' // walls, lookouts
  | 'trade' // exchange between families/factions
  | 'utility'; // water etc.

export type Resource = 'wood' | 'stone' | 'hide' | 'thatch' | 'clay' | 'metal';

export interface BuildingType {
  id: string;
  name: string;
  era: Era;
  category: BuildingCategory;
  /** who works here (empty = nobody works it, e.g. houses) */
  workers: Role[];
  jobs: number; // how many workers it can employ
  footprint: { w: number; h: number }; // tiles
  housing?: number; // people it sleeps
  storage?: number; // resource units it holds
  cost: Partial<Record<Resource, number>>;
  buildDays: number;
  /** what this replaces when the tribe advances an era (upgrade path) */
  upgradesFrom?: string;
  note: string;
}

export const CONSTRUCTION_STAGES = ['Planned', 'Foundation', 'Frame', 'Complete'] as const;
export type ConstructionStage = 0 | 1 | 2 | 3;

const B = (b: BuildingType) => b;

export const BUILDINGS: BuildingType[] = [
  // ── Era 1: Camp (era 0, the Band, builds only hearths, windbreaks and beds: see sim/camp.ts) ────────────────────────────────────────────────────────
  B({ id: 'tent', name: 'Hide Tent', era: 1, category: 'housing', workers: [], jobs: 0, footprint: { w: 2, h: 2 }, housing: 3, cost: { wood: 4, hide: 6 }, buildDays: 1, note: 'Cheap, quick, can be packed up and moved' }),
  B({ id: 'campfire', name: 'Campfire', era: 1, category: 'social', workers: [], jobs: 0, footprint: { w: 1, h: 1 }, cost: { wood: 3, stone: 4 }, buildDays: 0.5, note: 'Cooking, warmth, the heart of the camp' }),
  B({ id: 'drying_rack', name: 'Drying Rack', era: 1, category: 'food', workers: ['gatherer', 'hunter'], jobs: 1, footprint: { w: 2, h: 1 }, storage: 20, cost: { wood: 6 }, buildDays: 1, note: 'Preserves meat and fish' }),
  B({ id: 'knapping_spot', name: 'Knapping Spot', era: 1, category: 'crafting', workers: ['crafter'], jobs: 2, footprint: { w: 2, h: 2 }, cost: { wood: 5, hide: 2 }, buildDays: 1, note: 'Lean-to where stone tools are made' }),
  B({ id: 'totem', name: 'Totem', era: 1, category: 'leadership', workers: ['leader', 'elder'], jobs: 1, footprint: { w: 1, h: 1 }, cost: { wood: 8 }, buildDays: 2, note: 'Marks the tribe’s identity; leader holds council here' }),

  // ── Era 2: Village ─────────────────────────────────────────────────────
  B({ id: 'round_hut', name: 'Round Hut', era: 3, category: 'housing', workers: [], jobs: 0, footprint: { w: 2, h: 2 }, housing: 5, cost: { wood: 12, thatch: 10, clay: 6 }, buildDays: 4, upgradesFrom: 'tent', note: 'Wattle-and-daub walls under a thatch cone' }),
  B({ id: 'longhouse', name: 'Chief’s Longhouse', era: 3, category: 'leadership', workers: ['leader', 'elder'], jobs: 3, footprint: { w: 4, h: 2 }, housing: 8, cost: { wood: 40, thatch: 25 }, buildDays: 10, upgradesFrom: 'totem', note: 'Feasts, councils, and the chief’s family' }),
  B({ id: 'granary', name: 'Granary', era: 3, category: 'storage', workers: ['gatherer', 'farmer'], jobs: 1, footprint: { w: 2, h: 2 }, storage: 120, cost: { wood: 20, thatch: 10 }, buildDays: 5, note: 'Raised floor keeps grain dry and away from pests' }),
  B({ id: 'farm_plot', name: 'Farm Plot', era: 3, category: 'food', workers: ['farmer'], jobs: 2, footprint: { w: 3, h: 3 }, cost: { wood: 4 }, buildDays: 2, note: 'Needs fertile ground; growth follows the seasons' }),
  B({ id: 'workshop', name: 'Workshop', era: 3, category: 'crafting', workers: ['crafter'], jobs: 2, footprint: { w: 2, h: 2 }, cost: { wood: 18, thatch: 6 }, buildDays: 4, upgradesFrom: 'knapping_spot', note: 'Woodworking, pottery, basketry' }),
  B({ id: 'shrine', name: 'Stone Shrine', era: 3, category: 'spiritual', workers: ['elder'], jobs: 1, footprint: { w: 2, h: 2 }, cost: { stone: 20 }, buildDays: 6, note: 'Standing stones; elders pass on stories here' }),
  B({ id: 'well', name: 'Well', era: 3, category: 'utility', workers: [], jobs: 0, footprint: { w: 1, h: 1 }, cost: { stone: 12, wood: 4 }, buildDays: 3, note: 'Water without walking to the river' }),
  B({ id: 'palisade', name: 'Palisade', era: 3, category: 'defense', workers: [], jobs: 0, footprint: { w: 1, h: 1 }, cost: { wood: 3 }, buildDays: 0.5, note: 'Wall segment of sharpened logs' }),
  B({ id: 'watchtower', name: 'Watchtower', era: 3, category: 'defense', workers: ['hunter'], jobs: 1, footprint: { w: 1, h: 1 }, cost: { wood: 15 }, buildDays: 3, note: 'Spots threats early' }),

  // ── Era 3: Town ────────────────────────────────────────────────────────
  B({ id: 'house', name: 'Timber House', era: 4, category: 'housing', workers: [], jobs: 0, footprint: { w: 2, h: 2 }, housing: 6, cost: { wood: 20, stone: 10, clay: 15 }, buildDays: 6, upgradesFrom: 'round_hut', note: 'Timber frame, plaster, tiled roof, chimney' }),
  B({ id: 'town_hall', name: 'Town Hall', era: 4, category: 'leadership', workers: ['leader', 'elder'], jobs: 4, footprint: { w: 4, h: 3 }, cost: { stone: 80, wood: 40, clay: 20 }, buildDays: 20, upgradesFrom: 'longhouse', note: 'Laws, taxes, and faction politics' }),
  B({ id: 'warehouse', name: 'Warehouse', era: 4, category: 'storage', workers: ['villager'], jobs: 2, footprint: { w: 3, h: 2 }, storage: 400, cost: { wood: 35, stone: 20 }, buildDays: 8, upgradesFrom: 'granary', note: 'Bulk storage for trade goods' }),
  B({ id: 'smithy', name: 'Smithy', era: 4, category: 'crafting', workers: ['crafter'], jobs: 2, footprint: { w: 2, h: 2 }, cost: { stone: 25, wood: 10, metal: 5 }, buildDays: 7, upgradesFrom: 'workshop', note: 'Metal tools and weapons' }),
  B({ id: 'temple', name: 'Temple', era: 4, category: 'spiritual', workers: ['elder'], jobs: 2, footprint: { w: 3, h: 3 }, cost: { stone: 90, wood: 20 }, buildDays: 25, upgradesFrom: 'shrine', note: 'Organized religion; a rival power to the hall' }),
  B({ id: 'market_stall', name: 'Market Stall', era: 4, category: 'trade', workers: ['villager'], jobs: 1, footprint: { w: 2, h: 1 }, cost: { wood: 8, hide: 4 }, buildDays: 2, note: 'Families trade surplus' }),
  B({ id: 'stone_wall', name: 'Stone Wall', era: 4, category: 'defense', workers: [], jobs: 0, footprint: { w: 1, h: 1 }, cost: { stone: 6 }, buildDays: 1, upgradesFrom: 'palisade', note: 'Wall segment' }),
  B({ id: 'stone_tower', name: 'Stone Tower', era: 4, category: 'defense', workers: ['hunter'], jobs: 2, footprint: { w: 2, h: 2 }, cost: { stone: 50 }, buildDays: 10, upgradesFrom: 'watchtower', note: 'Garrison and lookout' }),
  // later eras (tech.ts): drawn in towns, cities and boroughs once the band knows them
  B({ id: 'watermill', name: 'Water Mill', era: 4, category: 'food', workers: ['farmer'], jobs: 1, footprint: { w: 2, h: 2 }, cost: { wood: 30, stone: 20 }, buildDays: 10, note: 'A river wheel grinds the grain' }),
  B({ id: 'windmill', name: 'Windmill', era: 4, category: 'food', workers: ['farmer'], jobs: 1, footprint: { w: 2, h: 2 }, cost: { wood: 30, stone: 25 }, buildDays: 12, note: 'Sails grind the grain where no river runs' }),
  B({ id: 'castle', name: 'Castle', era: 4, category: 'defense', workers: ['hunter', 'leader'], jobs: 4, footprint: { w: 4, h: 3 }, cost: { stone: 160, wood: 30 }, buildDays: 40, upgradesFrom: 'stone_tower', note: 'A stone keep and towers: the lord holds the land from it' }),
  B({ id: 'monastery', name: 'Monastery', era: 4, category: 'spiritual', workers: ['elder'], jobs: 3, footprint: { w: 4, h: 3 }, cost: { stone: 100, wood: 30 }, buildDays: 30, note: 'Monks copy the writings and nurse the sick' }),
  B({ id: 'harbour', name: 'Harbour Quay', era: 4, category: 'trade', workers: ['villager'], jobs: 2, footprint: { w: 3, h: 2 }, cost: { stone: 60, wood: 30 }, buildDays: 20, note: 'A stone quay where ships tie up in any weather' }),
];

export const BUILDING_BY_ID: Record<string, BuildingType> = Object.fromEntries(BUILDINGS.map((b) => [b.id, b]));
