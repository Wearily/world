// Terrain art: plant/rock sprites as text grids and the per-biome decoration table.
// Sprite letters: '+' highlight · '#' mid · 'o' shadow · 't'/'T' trunk light/dark · 'x' accent
// (flowers, berries, coral). '.' is transparent. Light comes from the top-left.

import { Biome } from '../sim/biomes';

export type RGB = readonly [number, number, number];
export const rgb = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

export const SPRITES = {
  broadleaf: [
    '...++##...', '.++++###o.', '+++#####oo', '++######oo', '+#######oo',
    '.######ooo', '..#oooooo.', '...ooooo..', '....tT....', '....tT....', '....tT....',
  ],
  oak: [
    '....+++##...', '..++++####o.', '.+++######oo', '++++#######o', '+++########o',
    '.+########oo', '.+#######ooo', '..##ooooooo.', '...oooooo...', '.....tT.....', '.....tT.....', '....ttTT....',
  ],
  sapling: ['..+#o..', '.++##o.', '+####oo', '.##ooo.', '..ooo..', '...T...', '...T...'],
  pine: [
    '....+....', '...+#o...', '...+#o...', '..+##oo..', '..+#ooo..', '.+###ooo.',
    '.+##oooo.', '+####oooo', '+###ooooo', '..ooooo..', '....T....', '....T....',
  ],
  spruce: [
    '...+...', '..+#o..', '..+#o..', '.+##oo.', '..+#o..', '.+##oo.', '.+###o.',
    '+###ooo', '.+##oo.', '+####oo', '+###ooo', '.ooooo.', '...T...', '...T...',
  ],
  palm: [
    '..++..##..', '.+..+##.oo', '+..+.##o..', '...+#T#o..', '..+..T..o.',
    '.....tT...', '......T...', '......tT..', '......tT..', '.....ttT..',
  ],
  acacia: ['..++###oo...', '.++#####ooo.', '+++######ooo', '..oooooooo..', '.....tT.....', '....tT......', '....tT......', '....tT......'],
  bush: ['.++#o..', '++###o.', '+####oo', '.#oooo.'],
  berryBush: ['.+x#o..', '++#x#o.', '+x##xoo', '.#oooo.'],
  heather: ['.x#x.', 'x###o', '.#oo.'],
  reeds: ['+..+..+', '#.+#.+#', '#.##.##', '#.#..#.'],
  cattail: ['.T...T.', '.T.T.T.', '+#.T.#.', '#.#+#.#', '#.##.##'],
  mangrove: [
    '..++##o...', '.+++###oo.', '++#####ooo', '.+####ooo.', '..oooooo..',
    '...T.T.T..', '..T..T..T.', '.T...T...T',
  ],
  deadTree: ['.T...T.', '..T.T..', 'T..T..T', '.T.T.T.', '...T...', '...T...', '...T...', '..TTT..'],
  cactus: ['..+..', '..#..', '+.#.o', '#.#.o', '###o.', '..#..', '..#..', '..o..'],
  rock: ['..+##..', '.+###o.', '+####oo', '####ooo', '.ooooo.'],
  pebble: ['+#o', '#oo'],
  boulder: ['...+##o...', '..+####oo.', '.+######oo', '+#######oo', '+######ooo', '.#####oooo', '..ooooooo.'],
  tuft: ['#.#', '.#.'],
  tallGrass: ['+..+..', '#.+#.+', '#.##.#', '.#oo#.'],
} as const;
export type SpriteName = keyof typeof SPRITES;

/** One plant/rock kind a biome can grow. colors = [highlight, mid, shadow], accent for 'x'. */
export interface Plant {
  sprite: SpriteName;
  colors: [RGB, RGB, RGB];
  accent?: RGB;
  weight: number;
}

/** Per-biome decoration. `density` = chance per candidate spot; `spots` = candidates per tile. */
export interface BiomeDecor {
  plants: Plant[];
  density: number;
  spots: number;
  /** 0..1: how much a coarse noise thins the plants into groves and clearings */
  clumping: number;
  tuft?: RGB;
  tuftChance?: number;
  flowers?: RGB[];
  flowerChance?: number;
  rocks?: number;
}

const greens = {
  broad: [rgb('#5d9a46'), rgb('#3d7a33'), rgb('#2a5a25')] as [RGB, RGB, RGB],
  broadLight: [rgb('#6aa84f'), rgb('#4a8a3a'), rgb('#336628')] as [RGB, RGB, RGB],
  oak: [rgb('#58923f'), rgb('#3b7230'), rgb('#285222')] as [RGB, RGB, RGB],
  jungle: [rgb('#4a8a3a'), rgb('#2c6a2d'), rgb('#1c4a20')] as [RGB, RGB, RGB],
  jungleDeep: [rgb('#3f7f3a'), rgb('#255e2a'), rgb('#163f1b')] as [RGB, RGB, RGB],
  pine: [rgb('#4f8366'), rgb('#2f5e48'), rgb('#1f4234')] as [RGB, RGB, RGB],
  spruceMoss: [rgb('#4a7d55'), rgb('#2d5a3b'), rgb('#1b3d28')] as [RGB, RGB, RGB],
  pineCold: [rgb('#5f8a72'), rgb('#3c6a52'), rgb('#2a4c3a')] as [RGB, RGB, RGB],
  acacia: [rgb('#87a24e'), rgb('#627f36'), rgb('#4a6326')] as [RGB, RGB, RGB],
  olive: [rgb('#8a9c52'), rgb('#68783c'), rgb('#4c5a2c')] as [RGB, RGB, RGB],
  scrub: [rgb('#7c9a48'), rgb('#5f7a38'), rgb('#465c2a')] as [RGB, RGB, RGB],
  palm: [rgb('#7fb04a'), rgb('#4f8a32'), rgb('#356222')] as [RGB, RGB, RGB],
  reed: [rgb('#9ab060'), rgb('#6f8a45'), rgb('#4e6632')] as [RGB, RGB, RGB],
  mangrove: [rgb('#5a8a48'), rgb('#3a6a34'), rgb('#284a26')] as [RGB, RGB, RGB],
  heather: [rgb('#7d6a5c'), rgb('#5e5446'), rgb('#433c32')] as [RGB, RGB, RGB],
  dryBush: [rgb('#a09a5e'), rgb('#7d7a48'), rgb('#5c5a36')] as [RGB, RGB, RGB],
  cactus: [rgb('#7fae5a'), rgb('#5a8a40'), rgb('#3c6430')] as [RGB, RGB, RGB],
};
const grass = {
  meadow: [rgb('#86bc5c'), rgb('#5c9440'), rgb('#457a30')] as [RGB, RGB, RGB],
  dry: [rgb('#d2c26e'), rgb('#a8984c'), rgb('#86783a')] as [RGB, RGB, RGB],
  steppe: [rgb('#c6c07a'), rgb('#9a9454'), rgb('#7a7640')] as [RGB, RGB, RGB],
  alpine: [rgb('#a2cc78'), rgb('#76a052'), rgb('#5a843e')] as [RGB, RGB, RGB],
  tundra: [rgb('#a8ae88'), rgb('#7e8664'), rgb('#626a4c')] as [RGB, RGB, RGB],
};
const wood: [RGB, RGB, RGB] = [rgb('#8a6a4a'), rgb('#6a4a2e'), rgb('#4a3220')];
const stone: [RGB, RGB, RGB] = [rgb('#a39d96'), rgb('#77716b'), rgb('#56514c')];
const redStone: [RGB, RGB, RGB] = [rgb('#c4825e'), rgb('#9a5e40'), rgb('#6e402c')];
const darkStone: [RGB, RGB, RGB] = [rgb('#8e8880'), rgb('#625d57'), rgb('#45413d')];

const P = (sprite: SpriteName, colors: [RGB, RGB, RGB], weight: number, accent?: RGB): Plant => ({ sprite, colors, weight, accent });
const FLOWERS = [rgb('#f3e06a'), rgb('#f4f0e6'), rgb('#e88fb0'), rgb('#b8a0e8')];

export const DECOR: Partial<Record<Biome, BiomeDecor>> = {
  [Biome.Forest]: {
    plants: [P('oak', greens.oak, 3), P('broadleaf', greens.broad, 5), P('sapling', greens.broadLight, 2), P('berryBush', greens.scrub, 0.6, rgb('#c0394a'))],
    density: 0.55, spots: 3, clumping: 0.5, tuft: rgb('#36662b'), tuftChance: 0.3,
  },
  [Biome.Rainforest]: {
    plants: [P('oak', greens.jungle, 4), P('broadleaf', greens.jungleDeep, 4), P('palm', greens.palm, 1.5), P('bush', greens.jungle, 1)],
    density: 0.75, spots: 3, clumping: 0.25,
  },
  [Biome.TemperateRainforest]: {
    plants: [P('spruce', greens.spruceMoss, 5), P('pine', greens.spruceMoss, 3), P('broadleaf', greens.jungleDeep, 1.5)],
    density: 0.75, spots: 3, clumping: 0.25, tuft: rgb('#2f5a35'), tuftChance: 0.3,
  },
  [Biome.Taiga]: {
    plants: [P('pine', greens.pine, 5), P('spruce', greens.pine, 4), P('rock', stone, 0.3)],
    density: 0.5, spots: 3, clumping: 0.6, tuft: rgb('#4a6650'), tuftChance: 0.2,
  },
  [Biome.Woodland]: {
    plants: [P('broadleaf', greens.broadLight, 4), P('oak', greens.oak, 2), P('bush', greens.scrub, 2), P('sapling', greens.broadLight, 1)],
    density: 0.22, spots: 2, clumping: 0.8, tuft: rgb('#567f35'), tuftChance: 0.45, flowers: FLOWERS, flowerChance: 0.06,
  },
  [Biome.Grassland]: {
    plants: [P('tallGrass', grass.meadow, 30), P('broadleaf', greens.broadLight, 1), P('bush', greens.scrub, 1.5), P('sapling', greens.broadLight, 0.5)],
    density: 0.3, spots: 3, clumping: 0.9, tuft: rgb('#4f8a34'), tuftChance: 0.55, flowers: FLOWERS, flowerChance: 0.14,
  },
  [Biome.Savanna]: {
    plants: [P('tallGrass', grass.dry, 24), P('acacia', greens.acacia, 2), P('bush', greens.dryBush, 1.5)],
    density: 0.3, spots: 3, clumping: 0.7, tuft: rgb('#97893e'), tuftChance: 0.6,
  },
  [Biome.Shrubland]: {
    plants: [P('bush', greens.olive, 4), P('berryBush', greens.olive, 1, rgb('#b04a3a')), P('sapling', greens.olive, 1)],
    density: 0.22, spots: 2, clumping: 0.6, tuft: rgb('#76783e'), tuftChance: 0.45,
  },
  [Biome.Heath]: {
    plants: [P('heather', greens.heather, 5, rgb('#9c6aa8')), P('bush', greens.heather, 1), P('pine', greens.pineCold, 0.4)],
    density: 0.45, spots: 3, clumping: 0.4, tuft: rgb('#615a42'), tuftChance: 0.3,
  },
  [Biome.Steppe]: {
    plants: [P('tallGrass', grass.steppe, 20), P('bush', greens.dryBush, 1), P('pebble', stone, 0.6)],
    density: 0.25, spots: 3, clumping: 0.6, tuft: rgb('#8d8a4c'), tuftChance: 0.7, flowers: [rgb('#e8d070')], flowerChance: 0.03,
  },
  [Biome.Desert]: {
    plants: [P('cactus', greens.cactus, 1), P('pebble', redStone, 2), P('rock', redStone, 0.5)],
    density: 0.03, spots: 1, clumping: 0.4,
  },
  [Biome.Dunes]: { plants: [P('tuft', greens.dryBush, 1)], density: 0.06, spots: 1, clumping: 0.6 },
  [Biome.Badlands]: {
    plants: [P('rock', redStone, 3), P('deadTree', wood, 1), P('pebble', redStone, 2)],
    density: 0.06, spots: 1, clumping: 0.4,
  },
  [Biome.Marsh]: {
    plants: [P('reeds', greens.reed, 5), P('cattail', greens.reed, 3), P('broadleaf', greens.broad, 1)],
    density: 0.35, spots: 2, clumping: 0.5, tuft: rgb('#46653f'), tuftChance: 0.4,
  },
  [Biome.Bog]: {
    plants: [P('reeds', greens.reed, 4), P('deadTree', wood, 1), P('pine', greens.pineCold, 0.7)],
    density: 0.2, spots: 2, clumping: 0.5, tuft: rgb('#5b5f3c'), tuftChance: 0.4,
  },
  [Biome.Mangrove]: { plants: [P('mangrove', greens.mangrove, 1)], density: 0.6, spots: 2, clumping: 0.3 },
  [Biome.Tundra]: {
    plants: [P('tallGrass', grass.tundra, 6), P('rock', stone, 2), P('pebble', stone, 2), P('pine', greens.pineCold, 0.5)],
    density: 0.12, spots: 2, clumping: 0.5, tuft: rgb('#7f8873'), tuftChance: 0.45, flowers: [rgb('#f4f0e6'), rgb('#d8c8e8')], flowerChance: 0.03,
  },
  [Biome.AlpineMeadow]: {
    plants: [P('tallGrass', grass.alpine, 10), P('rock', stone, 2), P('pebble', stone, 2)],
    density: 0.2, spots: 3, clumping: 0.5, tuft: rgb('#6d8f4a'), tuftChance: 0.5, flowers: FLOWERS, flowerChance: 0.2,
  },
  [Biome.Mountain]: { plants: [P('rock', stone, 3), P('boulder', darkStone, 1), P('pebble', stone, 2)], density: 0.25, spots: 2, clumping: 0.5 },
  [Biome.Snow]: { plants: [P('rock', darkStone, 1)], density: 0.03, spots: 1, clumping: 0.5 },
  [Biome.Cliffs]: { plants: [P('boulder', darkStone, 2), P('rock', stone, 3)], density: 0.25, spots: 2, clumping: 0.4 },
  [Biome.Beach]: { plants: [P('pebble', stone, 1)], density: 0.02, spots: 1, clumping: 0.5 },
};

/** Warm beaches grow palms instead of bare sand. */
export const BEACH_PALM: Plant = P('palm', greens.palm, 1);

export const COLORS = {
  foam: rgb('#d6eef5'),
  wetSand: rgb('#b9a26a'),
  mud: rgb('#5e5238'),
  river: [rgb('#2b72a3'), rgb('#3584b3'), rgb('#57a3cf')] as [RGB, RGB, RGB],
  dirt: [rgb('#7a5c3e'), rgb('#8b6b4a'), rgb('#9c7c58')] as [RGB, RGB, RGB],
  coral: [rgb('#e88a8a'), rgb('#f2c46a'), rgb('#c86aa8'), rgb('#f4f0e6')] as RGB[],
  pool: [rgb('#2e5a6a'), rgb('#3a6e7e')] as [RGB, RGB],
  ripple: rgb('#f2e0b0'),
  crack: rgb('#4e4a46'),
  snowShadow: rgb('#c4d2e0'),
};

// ── Seasons ─────────────────────────────────────────────────────────────────

/** Sprites that lose their leaves (outside the tropics). */
export const DECIDUOUS = new Set<SpriteName>(['broadleaf', 'oak', 'sapling', 'bush', 'berryBush']);
/** What each sprite's density follows in the ecology: tree / shrub / grass cover, or nothing. */
export const PLANT_GROUP: Record<SpriteName, 0 | 1 | 2 | -1> = {
  broadleaf: 2, oak: 2, sapling: 2, pine: 2, spruce: 2, palm: 2, acacia: 2, mangrove: 2, deadTree: -1,
  bush: 1, berryBush: 1, heather: 1, cactus: 1,
  reeds: 0, cattail: 0, tallGrass: 0, tuft: 0,
  rock: -1, pebble: -1, boulder: -1,
};
export const LEAF = {
  yellow: [rgb('#f0d058'), rgb('#cfa232'), rgb('#946c1e')] as [RGB, RGB, RGB],
  orange: [rgb('#f0a050'), rgb('#cc6c2c'), rgb('#8e4620')] as [RGB, RGB, RGB],
  red: [rgb('#dc6048'), rgb('#a8382a'), rgb('#6e2418')] as [RGB, RGB, RGB],
  brown: [rgb('#b08a58'), rgb('#86643a'), rgb('#5e4428')] as [RGB, RGB, RGB],
  bud: [rgb('#a6d27a'), rgb('#7cb056'), rgb('#5a8a3e')] as [RGB, RGB, RGB],
  twig: rgb('#5e5248'),
  twigLight: rgb('#7a6e62'),
  litter: rgb('#6e6252'),
};
export const SNOW_COL = rgb('#eef3f7');
export const ICE = [rgb('#cfe3ee'), rgb('#b4d0e0'), rgb('#e6f0f6')] as [RGB, RGB, RGB];

/** How much of a biome's ground colour is living plants (browns when dormant/dry). */
export const GRASSY: Partial<Record<Biome, number>> = {
  [Biome.Grassland]: 0.9, [Biome.Savanna]: 0.8, [Biome.Steppe]: 0.7, [Biome.Woodland]: 0.7,
  [Biome.AlpineMeadow]: 0.8, [Biome.Tundra]: 0.5, [Biome.Heath]: 0.4, [Biome.Shrubland]: 0.5,
  [Biome.Forest]: 0.35, [Biome.Taiga]: 0.2, [Biome.TemperateRainforest]: 0.1, [Biome.Rainforest]: 0.05,
  [Biome.Marsh]: 0.6, [Biome.Bog]: 0.4, [Biome.Mangrove]: 0.2, [Biome.Dunes]: 0.1, [Biome.Cliffs]: 0.1,
};

/** Green → straw/tan, keeping brightness. */
export function straw(c: RGB): RGB {
  const l = (c[0] + c[1] + c[2]) / 3;
  return [l * 1.2 + 22, l * 1.02 + 8, l * 0.6];
}
export const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
