// Animal species catalog (pure data). Not every species lives on every island:
// fauna.ts picks a cast from the species whose habitat the island actually has.
//
// Time units: days (a year is 40 days, see clock.ts). Distances: tiles. Speeds: tiles per
// sim-second (a tick is 0.1 s, a day 12 s). Energy and thirst are 0..1.
// Food: plant-eaters eat cover from the ecology fields (grass/shrub/berries; a tile holds
// at most ~1 of each). Daily intake scales with mass^0.75 (see fauna.ts `dailyCover`), so
// a bison strips grass far faster than a rabbit; `eats` weights the kinds.

import { Biome } from './biomes';

export type Diet = 'grazer' | 'browser' | 'omnivore' | 'carnivore';

export interface Species {
  key: string;
  name: string;
  diet: Diet;
  /** plant preferences (0..1) — which ecology fields it eats and how much it likes them */
  eats: { grass?: number; shrub?: number; berries?: number };
  /** keys of species it hunts */
  prey: string[];
  /** habitat suitability by biome (0..1); missing = 0 */
  habitat: Partial<Record<Biome, number>>;
  /** base temperature (worldgen) range it lives in */
  temp: [number, number];
  /** relative body mass (kg-ish): predation energy, who can kill whom */
  mass: number;
  walk: number;
  run: number;
  /** seconds of sprinting from full stamina */
  stamina: number;
  /** how far it notices things (tiles) */
  sight: number;
  /** typical group size at spawn (1 = solitary); herds stay together */
  group: number;
  litter: [number, number];
  /** days from conception to birth */
  gestation: number;
  /** year-phase window when females can conceive ([0,1] = any time) */
  breed: [number, number];
  /** days to adulthood */
  maturity: number;
  /** typical lifespan in days */
  lifespan: number;
  /** energy burned per day at rest */
  metabolism: number;
  /** thirst gained per day (0 = never needs to drink) */
  thirst: number;
  activity: 'day' | 'night' | 'any';
  hibernates?: boolean;
  /** chance (0..1) that a predator's attack fails because this animal fights back or slips away */
  defense: number;
  /** predators: chance a reached attack kills */
  kill?: number;
  /** spawn density: animals per 1000 tiles of (weighted) habitat */
  density: number;
  /** cold tolerance: extra winter energy drain is multiplied by (1 − this) */
  hardy: number;
  /** keeps within a tile or two of fresh water (crocodile, capybara) */
  waterside?: boolean;
  /** can swim through lakes and rivers */
  swims?: boolean;
  /** energy per day from fishing while beside fresh water (crocodiles, bears) */
  fishes?: number;
  /** eats carrion it finds (any hunter does; this lets non-hunters like boar scavenge too) */
  scavenges?: boolean;
  /** can climb steep ground and cliffs (mountain goats, snow leopards, marmots, lynx, monkeys) */
  climbs?: boolean;
}

const B = Biome;

export const SPECIES: Species[] = [
  // ── small herbivores ───────────────────────────────────────────────────────
  {
    key: 'rabbit', name: 'Rabbit', diet: 'grazer', eats: { grass: 1, shrub: 0.3 }, prey: [],
    habitat: { [B.Grassland]: 0.9, [B.Woodland]: 0.8, [B.Shrubland]: 0.8, [B.Heath]: 0.7, [B.Steppe]: 0.6, [B.Savanna]: 0.4, [B.Forest]: 0.3, [B.AlpineMeadow]: 0.3, [B.Dunes]: 0.3 },
    temp: [0.2, 0.75], mass: 2, walk: 0.8, run: 5.5, stamina: 6, sight: 8, group: 1,
    litter: [3, 6], gestation: 2, breed: [0.02, 0.5], maturity: 10, lifespan: 90,
    metabolism: 0.5, thirst: 0.18, activity: 'any', defense: 0.4, density: 4.5, hardy: 0.4,
  },
  {
    key: 'hare', name: 'Mountain hare', diet: 'grazer', eats: { grass: 1, shrub: 0.6 }, prey: [],
    habitat: { [B.Tundra]: 0.9, [B.AlpineMeadow]: 0.8, [B.Steppe]: 0.5, [B.Taiga]: 0.4, [B.Heath]: 0.5, [B.Bog]: 0.3 },
    temp: [0, 0.5], mass: 4, walk: 0.9, run: 6.5, stamina: 6, sight: 9, group: 1,
    litter: [2, 4], gestation: 3, breed: [0.02, 0.45], maturity: 14, lifespan: 120,
    metabolism: 0.5, thirst: 0.15, activity: 'any', defense: 0.45, density: 4, hardy: 0.85,
  },
  {
    key: 'marmot', name: 'Marmot', diet: 'grazer', eats: { grass: 1, shrub: 0.3 }, prey: [],
    habitat: { [B.AlpineMeadow]: 1, [B.Mountain]: 0.4, [B.Tundra]: 0.3, [B.Steppe]: 0.2 },
    temp: [0, 0.55], mass: 5, walk: 0.6, run: 3.5, stamina: 4, sight: 10, group: 4,
    litter: [2, 5], gestation: 3, breed: [0.05, 0.3], maturity: 30, lifespan: 200,
    metabolism: 0.4, thirst: 0.12, activity: 'day', hibernates: true, defense: 0.5, density: 5, hardy: 0.6, climbs: true,
  },
  {
    key: 'tortoise', name: 'Tortoise', diet: 'browser', eats: { grass: 0.7, shrub: 1, berries: 1 }, prey: [],
    habitat: { [B.Desert]: 0.6, [B.Savanna]: 0.7, [B.Shrubland]: 0.8, [B.Dunes]: 0.4, [B.Badlands]: 0.5, [B.Steppe]: 0.3 },
    temp: [0.55, 1], mass: 6, walk: 0.25, run: 0.35, stamina: 2, sight: 5, group: 1,
    litter: [2, 5], gestation: 6, breed: [0.05, 0.35], maturity: 120, lifespan: 1200,
    metabolism: 0.12, thirst: 0.05, activity: 'day', defense: 0.85, density: 2.5, hardy: 0.2,
  },
  {
    key: 'capybara', name: 'Capybara', diet: 'grazer', eats: { grass: 1, shrub: 0.4 }, prey: [],
    habitat: { [B.Marsh]: 1, [B.Mangrove]: 0.7, [B.Rainforest]: 0.4, [B.Savanna]: 0.3, [B.Grassland]: 0.3 },
    temp: [0.58, 1], mass: 50, walk: 0.7, run: 4, stamina: 5, sight: 9, group: 8,
    litter: [2, 5], gestation: 12, breed: [0, 1], maturity: 30, lifespan: 300,
    metabolism: 0.4, thirst: 0.36, activity: 'day', defense: 0.15, density: 3, hardy: 0, waterside: true, swims: true,
  },
  // ── large herbivores ───────────────────────────────────────────────────────
  {
    key: 'deer', name: 'Red deer', diet: 'browser', eats: { grass: 0.7, shrub: 1, berries: 0.5 }, prey: [],
    habitat: { [B.Forest]: 0.9, [B.Woodland]: 1, [B.Grassland]: 0.5, [B.TemperateRainforest]: 0.6, [B.Taiga]: 0.4, [B.Shrubland]: 0.5, [B.Heath]: 0.4, [B.Marsh]: 0.3 },
    temp: [0.25, 0.7], mass: 60, walk: 1, run: 6, stamina: 8, sight: 12, group: 5,
    litter: [1, 2], gestation: 20, breed: [0.5, 0.64], maturity: 40, lifespan: 400,
    metabolism: 0.35, thirst: 0.3, activity: 'any', defense: 0.15, density: 3, hardy: 0.5,
  },
  {
    key: 'elk', name: 'Elk', diet: 'browser', eats: { shrub: 1, grass: 0.5 }, prey: [],
    habitat: { [B.Taiga]: 0.9, [B.Bog]: 1, [B.Marsh]: 0.6, [B.TemperateRainforest]: 0.5, [B.Tundra]: 0.3, [B.Forest]: 0.3 },
    temp: [0.05, 0.5], mass: 350, walk: 0.9, run: 4.5, stamina: 8, sight: 10, group: 1,
    litter: [1, 1], gestation: 24, breed: [0.55, 0.66], maturity: 60, lifespan: 600,
    metabolism: 0.3, thirst: 0.3, activity: 'any', defense: 0.5, density: 0.9, hardy: 0.8, swims: true,
  },
  {
    key: 'reindeer', name: 'Reindeer', diet: 'grazer', eats: { grass: 1, shrub: 0.5 }, prey: [],
    habitat: { [B.Tundra]: 1, [B.Taiga]: 0.6, [B.AlpineMeadow]: 0.6, [B.Bog]: 0.4, [B.Heath]: 0.4, [B.Snow]: 0.1 },
    temp: [0, 0.4], mass: 100, walk: 1, run: 5.5, stamina: 9, sight: 12, group: 10,
    litter: [1, 1], gestation: 22, breed: [0.55, 0.66], maturity: 40, lifespan: 500,
    metabolism: 0.35, thirst: 0.24, activity: 'any', defense: 0.15, density: 2.5, hardy: 0.95,
  },
  {
    key: 'bison', name: 'Bison', diet: 'grazer', eats: { grass: 1 }, prey: [],
    habitat: { [B.Steppe]: 1, [B.Grassland]: 0.9, [B.Savanna]: 0.4, [B.Woodland]: 0.3 },
    temp: [0.2, 0.7], mass: 600, walk: 0.8, run: 4.5, stamina: 7, sight: 10, group: 12,
    litter: [1, 1], gestation: 26, breed: [0.4, 0.52], maturity: 80, lifespan: 700,
    metabolism: 0.22, thirst: 0.3, activity: 'day', defense: 0.55, density: 1.2, hardy: 0.85,
  },
  {
    key: 'horse', name: 'Wild horse', diet: 'grazer', eats: { grass: 1, shrub: 0.3 }, prey: [],
    habitat: { [B.Steppe]: 0.9, [B.Grassland]: 1, [B.Savanna]: 0.6, [B.Heath]: 0.4, [B.Dunes]: 0.2 },
    temp: [0.25, 0.8], mass: 300, walk: 1.1, run: 7, stamina: 10, sight: 12, group: 8,
    litter: [1, 1], gestation: 30, breed: [0.05, 0.3], maturity: 60, lifespan: 800,
    metabolism: 0.3, thirst: 0.36, activity: 'day', defense: 0.3, density: 0.9, hardy: 0.6,
  },
  {
    key: 'antelope', name: 'Antelope', diet: 'grazer', eats: { grass: 1, shrub: 0.6 }, prey: [],
    habitat: { [B.Savanna]: 1, [B.Steppe]: 0.6, [B.Desert]: 0.3, [B.Shrubland]: 0.6, [B.Grassland]: 0.5 },
    temp: [0.5, 1], mass: 40, walk: 1, run: 7.5, stamina: 9, sight: 13, group: 10,
    litter: [1, 1], gestation: 16, breed: [0.1, 0.35], maturity: 30, lifespan: 400,
    metabolism: 0.35, thirst: 0.24, activity: 'day', defense: 0.1, density: 3, hardy: 0.1,
  },
  {
    key: 'goat', name: 'Mountain goat', diet: 'browser', eats: { shrub: 1, grass: 0.8 }, prey: [],
    habitat: { [B.Mountain]: 1, [B.AlpineMeadow]: 0.9, [B.Cliffs]: 0.8, [B.Badlands]: 0.4, [B.Tundra]: 0.3 },
    temp: [0, 0.6], mass: 80, walk: 0.8, run: 4, stamina: 6, sight: 11, group: 5,
    litter: [1, 2], gestation: 18, breed: [0.55, 0.7], maturity: 40, lifespan: 500,
    metabolism: 0.3, thirst: 0.18, activity: 'day', defense: 0.35, density: 2.5, hardy: 0.9, climbs: true,
  },
  {
    key: 'tapir', name: 'Tapir', diet: 'browser', eats: { shrub: 1, berries: 0.8, grass: 0.3 }, prey: [],
    habitat: { [B.Rainforest]: 1, [B.Mangrove]: 0.6, [B.Marsh]: 0.5 },
    temp: [0.6, 1], mass: 250, walk: 0.7, run: 3.5, stamina: 6, sight: 8, group: 1,
    litter: [1, 1], gestation: 30, breed: [0, 1], maturity: 80, lifespan: 800,
    metabolism: 0.3, thirst: 0.36, activity: 'night', defense: 0.3, density: 0.8, hardy: 0, swims: true,
  },
  // ── omnivores ─────────────────────────────────────────────────────────────
  {
    key: 'boar', name: 'Wild boar', diet: 'omnivore', eats: { grass: 0.6, shrub: 0.4, berries: 1 }, prey: [],
    habitat: { [B.Forest]: 0.9, [B.Marsh]: 0.8, [B.Woodland]: 0.7, [B.Rainforest]: 0.6, [B.Shrubland]: 0.5, [B.Mangrove]: 0.4, [B.TemperateRainforest]: 0.6 },
    temp: [0.3, 0.9], mass: 80, walk: 0.9, run: 5, stamina: 6, sight: 9, group: 4,
    litter: [3, 6], gestation: 12, breed: [0.6, 0.8], maturity: 40, lifespan: 400,
    metabolism: 0.4, thirst: 0.3, activity: 'any', defense: 0.45, density: 1.5, hardy: 0.5, scavenges: true,
  },
  {
    key: 'monkey', name: 'Monkey', diet: 'omnivore', eats: { berries: 1, shrub: 0.5 }, prey: [],
    habitat: { [B.Rainforest]: 1, [B.Mangrove]: 0.5, [B.Forest]: 0.3 },
    temp: [0.62, 1], mass: 8, walk: 1, run: 4, stamina: 5, sight: 10, group: 8,
    litter: [1, 1], gestation: 16, breed: [0, 1], maturity: 50, lifespan: 600,
    metabolism: 0.4, thirst: 0.18, activity: 'day', defense: 0.45, density: 3, hardy: 0, climbs: true,
  },
  {
    key: 'bear', name: 'Brown bear', diet: 'omnivore', eats: { berries: 1, shrub: 0.5, grass: 0.6 },
    prey: ['deer', 'boar', 'marmot', 'reindeer', 'goat', 'rabbit', 'hare', 'elk'],
    habitat: { [B.Forest]: 0.8, [B.Taiga]: 0.9, [B.TemperateRainforest]: 1, [B.AlpineMeadow]: 0.5, [B.Woodland]: 0.5, [B.Bog]: 0.4 },
    temp: [0.05, 0.6], mass: 300, walk: 0.8, run: 5, stamina: 5, sight: 10, group: 1,
    litter: [1, 3], gestation: 8, breed: [0.3, 0.6], maturity: 80, lifespan: 800,
    metabolism: 0.18, thirst: 0.24, activity: 'any', hibernates: true, defense: 0.9, kill: 0.3, density: 0.4, hardy: 0.7, fishes: 0.04,
  },
  // ── predators ─────────────────────────────────────────────────────────────
  {
    // grass: mousing voles in the sward (rodents aren't simulated as animals)
    key: 'fox', name: 'Red fox', diet: 'carnivore', eats: { berries: 0.6, grass: 0.8 }, prey: ['rabbit', 'hare', 'marmot'],
    habitat: { [B.Grassland]: 0.7, [B.Woodland]: 0.9, [B.Forest]: 0.6, [B.Shrubland]: 0.7, [B.Heath]: 0.7, [B.Steppe]: 0.6, [B.Tundra]: 0.5, [B.Taiga]: 0.5, [B.Dunes]: 0.3 },
    temp: [0.05, 0.75], mass: 6, walk: 0.9, run: 5.8, stamina: 7, sight: 10, group: 1,
    litter: [3, 5], gestation: 5, breed: [0, 0.25], maturity: 25, lifespan: 300,
    metabolism: 0.14, thirst: 0.24, activity: 'night', defense: 0.4, kill: 0.45, density: 0.6, hardy: 0.6,
  },
  {
    key: 'lynx', name: 'Lynx', diet: 'carnivore', eats: {}, prey: ['hare', 'rabbit', 'marmot', 'deer', 'goat', 'reindeer'],
    habitat: { [B.Taiga]: 1, [B.Forest]: 0.6, [B.TemperateRainforest]: 0.7, [B.AlpineMeadow]: 0.4 },
    temp: [0.05, 0.6], mass: 20, walk: 0.8, run: 6.5, stamina: 5, sight: 12, group: 1,
    litter: [2, 3], gestation: 7, breed: [0, 0.3], maturity: 40, lifespan: 400,
    metabolism: 0.1, thirst: 0.21, activity: 'night', defense: 0.5, kill: 0.5, density: 0.8, hardy: 0.8, climbs: true,
  },
  {
    key: 'wolf', name: 'Wolf', diet: 'carnivore', eats: {}, prey: ['deer', 'elk', 'reindeer', 'bison', 'horse', 'boar', 'goat', 'rabbit', 'hare', 'antelope'],
    habitat: { [B.Forest]: 0.8, [B.Taiga]: 1, [B.Tundra]: 0.8, [B.Grassland]: 0.6, [B.Steppe]: 0.7, [B.Woodland]: 0.7, [B.AlpineMeadow]: 0.4, [B.Heath]: 0.5 },
    temp: [0, 0.65], mass: 40, walk: 1, run: 6.2, stamina: 12, sight: 14, group: 6,
    litter: [3, 6], gestation: 6, breed: [0, 0.25], maturity: 40, lifespan: 350,
    metabolism: 0.1, thirst: 0.24, activity: 'any', defense: 0.6, kill: 0.35, density: 0.5, hardy: 0.85,
  },
  {
    key: 'lion', name: 'Lion', diet: 'carnivore', eats: {}, prey: ['antelope', 'horse', 'bison', 'boar', 'capybara', 'deer'],
    habitat: { [B.Savanna]: 1, [B.Steppe]: 0.5, [B.Shrubland]: 0.5, [B.Grassland]: 0.4, [B.Desert]: 0.2 },
    temp: [0.5, 1], mass: 180, walk: 0.8, run: 6.5, stamina: 5, sight: 13, group: 5,
    litter: [2, 4], gestation: 10, breed: [0, 1], maturity: 80, lifespan: 500,
    metabolism: 0.1, thirst: 0.3, activity: 'night', defense: 0.85, kill: 0.35, density: 0.4, hardy: 0.1,
  },
  {
    key: 'jaguar', name: 'Jaguar', diet: 'carnivore', eats: {}, prey: ['tapir', 'boar', 'monkey', 'deer', 'capybara'],
    habitat: { [B.Rainforest]: 1, [B.Mangrove]: 0.8, [B.Marsh]: 0.6, [B.Forest]: 0.4 },
    temp: [0.55, 1], mass: 90, walk: 0.8, run: 6, stamina: 5, sight: 12, group: 1,
    litter: [1, 3], gestation: 9, breed: [0, 1], maturity: 70, lifespan: 450,
    metabolism: 0.1, thirst: 0.24, activity: 'night', defense: 0.8, kill: 0.45, density: 0.5, hardy: 0, swims: true,
  },
  {
    key: 'snowleopard', name: 'Snow leopard', diet: 'carnivore', eats: {}, prey: ['goat', 'marmot', 'hare', 'reindeer'],
    habitat: { [B.Mountain]: 1, [B.AlpineMeadow]: 1, [B.Cliffs]: 0.7, [B.Tundra]: 0.3, [B.Snow]: 0.3 },
    temp: [0, 0.45], mass: 45, walk: 0.8, run: 6.5, stamina: 5, sight: 14, group: 1,
    litter: [1, 3], gestation: 8, breed: [0, 0.3], maturity: 70, lifespan: 450,
    metabolism: 0.1, thirst: 0.18, activity: 'any', defense: 0.7, kill: 0.45, density: 0.7, hardy: 0.95, climbs: true,
  },
  {
    key: 'crocodile', name: 'Crocodile', diet: 'carnivore', eats: {}, prey: ['antelope', 'deer', 'boar', 'tapir', 'monkey', 'capybara', 'horse'],
    habitat: { [B.Marsh]: 0.8, [B.Mangrove]: 1, [B.Rainforest]: 0.3, [B.Savanna]: 0.2 },
    temp: [0.58, 1], mass: 300, walk: 0.4, run: 3.5, stamina: 2, sight: 6, group: 1,
    litter: [3, 6], gestation: 15, breed: [0.1, 0.4], maturity: 100, lifespan: 1500,
    metabolism: 0.08, thirst: 0.0, activity: 'any', defense: 0.9, kill: 0.5, density: 0.4, hardy: 0, waterside: true, swims: true, fishes: 0.05,
  },
];

export const SPECIES_BY_KEY = new Map(SPECIES.map((s, i) => [s.key, i]));
