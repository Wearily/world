// Biome ids + display info. Ids are stored in a Uint8Array, so keep them < 256.
// Ids 0–15 are the original set; 16+ were added with worldgen v2. Never renumber.

export const Biome = {
  DeepOcean: 0,
  Ocean: 1,
  Shallows: 2,
  Beach: 3,
  Grassland: 4,
  Shrubland: 5,
  Forest: 6,
  Rainforest: 7,
  Savanna: 8,
  Desert: 9,
  Marsh: 10,
  Taiga: 11,
  Tundra: 12,
  Mountain: 13,
  Snow: 14,
  Lake: 15,
  Reef: 16,
  Cliffs: 17,
  Dunes: 18,
  Mangrove: 19,
  Bog: 20,
  Steppe: 21,
  Heath: 22,
  Woodland: 23,
  TemperateRainforest: 24,
  AlpineMeadow: 25,
  Badlands: 26,
} as const;
export type Biome = (typeof Biome)[keyof typeof Biome];
export const BIOME_COUNT = 27;

type RGB = [number, number, number];
const hex = (h: string): RGB => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];

export interface BiomeInfo {
  name: string;
  /** [dark, base, light] — used for pixel dithering */
  palette: [RGB, RGB, RGB];
  /** chance a tile gets a tree / plant sprite */
  trees: number;
  water: boolean;
}

const B = (name: string, dark: string, base: string, light: string, trees: number, water = false): BiomeInfo =>
  ({ name, palette: [hex(dark), hex(base), hex(light)], trees, water });

export const BIOMES: Record<Biome, BiomeInfo> = {
  [Biome.DeepOcean]: B('Deep ocean', '#14324f', '#183c5e', '#1e486d', 0, true),
  [Biome.Ocean]: B('Ocean', '#1d4f7a', '#225a88', '#2a6798', 0, true),
  [Biome.Shallows]: B('Shallows', '#2f7aa3', '#3a8ab2', '#4b9cc0', 0, true),
  [Biome.Beach]: B('Beach', '#cdb77c', '#dcc78d', '#e8d6a0', 0.01),
  [Biome.Grassland]: B('Grassland', '#5b8f3c', '#679e45', '#78ae52', 0.04),
  [Biome.Shrubland]: B('Shrubland', '#8a8a4c', '#989857', '#a6a564', 0.3),
  [Biome.Forest]: B('Broadleaf forest', '#3f7232', '#4a7f3a', '#568d44', 0.8),
  [Biome.Rainforest]: B('Rainforest', '#2a5e2c', '#326b33', '#3b783b', 0.95),
  [Biome.Savanna]: B('Savanna', '#a89a4e', '#b8a958', '#c6b866', 0.07),
  [Biome.Desert]: B('Desert', '#cfa86b', '#dbb678', '#e6c487', 0.02),
  [Biome.Marsh]: B('Marsh', '#4d6e4a', '#587b54', '#64885f', 0.35),
  [Biome.Taiga]: B('Taiga', '#4e6e52', '#5a7b5d', '#678869', 0.75),
  [Biome.Tundra]: B('Tundra', '#7d876a', '#8b9577', '#9aa385', 0.03),
  [Biome.Mountain]: B('Mountain', '#6e6a66', '#7d7873', '#8e8984', 0),
  [Biome.Snow]: B('Snow', '#d9e2ea', '#e8eef3', '#f6f9fb', 0),
  [Biome.Lake]: B('Lake', '#2e78a6', '#3584b3', '#4192bf', 0, true),
  [Biome.Reef]: B('Coral reef', '#2f8fa8', '#3a9fb5', '#55b5c4', 0, true),
  [Biome.Cliffs]: B('Rocky shore', '#6f6a62', '#827c72', '#968f84', 0.02),
  [Biome.Dunes]: B('Dunes', '#d8bd80', '#e3c98f', '#eed6a2', 0.03),
  [Biome.Mangrove]: B('Mangrove', '#3d5a3a', '#476643', '#52724c', 0.8),
  [Biome.Bog]: B('Bog', '#5a5a3e', '#666848', '#727654', 0.1),
  [Biome.Steppe]: B('Steppe', '#a09c5c', '#ada966', '#b9b572', 0.01),
  [Biome.Heath]: B('Heath', '#6b6448', '#776f52', '#837b5d', 0.5),
  [Biome.Woodland]: B('Woodland', '#628f40', '#6e9c48', '#7ba953', 0.3),
  [Biome.TemperateRainforest]: B('Temperate rainforest', '#2f5a3a', '#376642', '#40724a', 0.95),
  [Biome.AlpineMeadow]: B('Alpine meadow', '#7ea05a', '#8aad64', '#97ba6f', 0.02),
  [Biome.Badlands]: B('Badlands', '#a35d3b', '#b36b45', '#c27951', 0.02),
};

export const isOcean = (b: number) => b <= Biome.Shallows || b === Biome.Reef;
export const isWater = (b: number) => isOcean(b) || b === Biome.Lake;

/** Everything the classifier needs to know about one land tile. */
export interface TileClimate {
  /** height above sea, 0 = coast, 1 = highest peak */
  h: number;
  /** 0..1 */
  m: number;
  /** 0..1, 1 = hot; already includes the altitude lapse */
  t: number;
  /** tiles to the nearest ocean tile (capped) */
  coast: number;
  /** tiles to the nearest river or lake (255 = far) */
  fresh: number;
  /** largest height difference to a neighbour (same units as h) */
  slope: number;
  /** 0..1 smooth noise, used to break up uniform areas */
  patch: number;
}

/** Pick a land biome. Order matters: special terrain first, then Whittaker (t × m). */
export function classifyLand(c: TileClimate): Biome {
  const { h, m, t, coast, fresh, slope, patch } = c;

  // Ice and bare rock
  // (heights are rank^2.4: h > 0.87 is roughly the top 6% of land, h > 0.6 the top 20%)
  if (h > 0.87 || (h > 0.7 && slope > 0.05)) return t < 0.16 ? Biome.Snow : Biome.Mountain;
  if (t < 0.04 && h > 0.55) return Biome.Snow;
  if (h > 0.6 && t < 0.36) return m > 0.28 ? Biome.AlpineMeadow : Biome.Tundra;

  // Coast
  if (coast <= 1 && (slope > 0.02 || h > 0.06)) return Biome.Cliffs;
  if (coast <= 3 && h < 0.03 && t > 0.66 && m > 0.55 && patch > 0.4) return Biome.Mangrove;
  if (coast <= 1 && h < 0.03) return Biome.Beach;
  if (coast <= 6 && h < 0.05 && m < 0.4 && t > 0.45) return Biome.Dunes;

  // Wetlands: flat, wet lowland beside fresh water (or very wet hollows)
  if (h < 0.03 && slope < 0.006 && m > 0.7 && (fresh <= 3 || (m > 0.85 && patch > 0.6))) return t < 0.4 ? Biome.Bog : Biome.Marsh;

  // Whittaker-style
  if (t < 0.18) return Biome.Tundra;
  if (t < 0.36) {
    if (m < 0.3) return Biome.Steppe;
    if (m < 0.62 && h > 0.12 && patch > 0.45) return Biome.Heath;
    return Biome.Taiga;
  }
  if (t < 0.64) {
    if (m < 0.18) return h > 0.25 && m < 0.13 ? Biome.Badlands : Biome.Steppe;
    if (m < 0.3) return Biome.Steppe;
    if (m < 0.36 && patch > 0.6) return Biome.Shrubland;
    if (m < 0.5) return h > 0.15 && m > 0.4 && patch > 0.62 ? Biome.Heath : Biome.Grassland;
    if (m < 0.6) return Biome.Woodland;
    if (m < 0.86) return Biome.Forest;
    return Biome.TemperateRainforest;
  }
  if (m < 0.18) return h > 0.25 && m < 0.13 ? Biome.Badlands : Biome.Desert;
  if (m < 0.42) return Biome.Savanna;
  if (m < 0.54) return Biome.Shrubland;
  if (m < 0.74) return Biome.Forest;
  return Biome.Rainforest;
}

/** Ocean tile by depth (e < sea). Warm, shallow, sheltered water grows reefs. */
export function classifyOcean(e: number, sea: number, t: number, patch: number): Biome {
  if (e < sea - 0.15) return Biome.DeepOcean;
  if (e < sea - 0.045) return Biome.Ocean;
  if (t > 0.68 && patch > 0.55) return Biome.Reef;
  return Biome.Shallows;
}
