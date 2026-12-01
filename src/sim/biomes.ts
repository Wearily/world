// Biome ids + display info. Ids are stored in a Uint8Array, so keep them < 256.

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
} as const;
export type Biome = (typeof Biome)[keyof typeof Biome];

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
  /** chance a tile gets a tree sprite */
  trees: number;
  water: boolean;
}

export const BIOMES: Record<Biome, BiomeInfo> = {
  [Biome.DeepOcean]: { name: 'Deep ocean', palette: [hex('#14324f'), hex('#183c5e'), hex('#1e486d')], trees: 0, water: true },
  [Biome.Ocean]: { name: 'Ocean', palette: [hex('#1d4f7a'), hex('#225a88'), hex('#2a6798')], trees: 0, water: true },
  [Biome.Shallows]: { name: 'Shallows', palette: [hex('#2f7aa3'), hex('#3a8ab2'), hex('#4b9cc0')], trees: 0, water: true },
  [Biome.Beach]: { name: 'Beach', palette: [hex('#cdb77c'), hex('#dcc78d'), hex('#e8d6a0')], trees: 0.01, water: false },
  [Biome.Grassland]: { name: 'Grassland', palette: [hex('#5b8f3c'), hex('#679e45'), hex('#78ae52')], trees: 0.05, water: false },
  [Biome.Shrubland]: { name: 'Shrubland', palette: [hex('#7c8a45'), hex('#8a9850'), hex('#9aa75e')], trees: 0.12, water: false },
  [Biome.Forest]: { name: 'Forest', palette: [hex('#3f7232'), hex('#4a7f3a'), hex('#568d44')], trees: 0.75, water: false },
  [Biome.Rainforest]: { name: 'Rainforest', palette: [hex('#2a5e2c'), hex('#326b33'), hex('#3b783b')], trees: 0.92, water: false },
  [Biome.Savanna]: { name: 'Savanna', palette: [hex('#a89a4e'), hex('#b8a958'), hex('#c6b866')], trees: 0.06, water: false },
  [Biome.Desert]: { name: 'Desert', palette: [hex('#cfae6b'), hex('#dbbb78'), hex('#e6c887')], trees: 0, water: false },
  [Biome.Marsh]: { name: 'Marsh', palette: [hex('#4d6e4a'), hex('#587b54'), hex('#64885f')], trees: 0.15, water: false },
  [Biome.Taiga]: { name: 'Taiga', palette: [hex('#4e6e52'), hex('#5a7b5d'), hex('#678869')], trees: 0.7, water: false },
  [Biome.Tundra]: { name: 'Tundra', palette: [hex('#8e9682'), hex('#9ca390'), hex('#aab19f')], trees: 0.02, water: false },
  [Biome.Mountain]: { name: 'Mountain', palette: [hex('#6e6a66'), hex('#7d7873'), hex('#8e8984')], trees: 0, water: false },
  [Biome.Snow]: { name: 'Snow', palette: [hex('#d9e2ea'), hex('#e8eef3'), hex('#f6f9fb')], trees: 0, water: false },
  [Biome.Lake]: { name: 'Lake', palette: [hex('#2e78a6'), hex('#3584b3'), hex('#4192bf')], trees: 0, water: true },
};

export const isOcean = (b: number) => b <= Biome.Shallows;
export const isWater = (b: number) => b <= Biome.Shallows || b === Biome.Lake;

/** Pick a biome from elevation, moisture and temperature (Whittaker-style). */
export function classify(e: number, m: number, t: number, sea: number): Biome {
  if (e < sea - 0.15) return Biome.DeepOcean;
  if (e < sea - 0.045) return Biome.Ocean;
  if (e < sea) return Biome.Shallows;
  if (e < sea + 0.004) return Biome.Beach;

  const h = (e - sea) / (1 - sea); // 0 = coast, 1 = highest peak
  if (h > 0.92) return Biome.Snow;
  if (h > 0.78) return Biome.Mountain;
  if (h < 0.03 && m > 0.72) return Biome.Marsh;

  if (t < 0.3) return m < 0.4 ? Biome.Tundra : Biome.Taiga;
  if (t > 0.72) {
    if (m < 0.3) return Biome.Desert;
    if (m < 0.48) return Biome.Savanna;
    if (m < 0.7) return Biome.Forest;
    return Biome.Rainforest;
  }
  if (m < 0.2) return Biome.Desert;
  if (m < 0.47) return Biome.Grassland;
  if (m < 0.57) return Biome.Shrubland;
  return Biome.Forest;
}
