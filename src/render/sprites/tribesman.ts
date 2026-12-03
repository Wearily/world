// Tribe member sprite, 10×15 px, built from parts (head + body + legs + role prop)
// so one set of drawings covers every skin tone, hair style, outfit and role.
//
// Canvas rows:  0–1 headgear · 2–6 head · 7 chin · 8–11 body · 12–13 legs · 14 shadow
// Canvas cols:  0 and 9 are free for held props; the body lives in cols 1–8.

import type { Texture } from 'pixi.js';
import { gridToTexture, layer, mirror, rgb, shadeOf, type Grid, type Palette, type RGBA } from './pixelArt';

import { ROLES, type Role } from '../../sim/roles';

export type Dir = 'down' | 'up' | 'right' | 'left';
export type { Role };
export type HairStyle = 'short' | 'long';

export interface Look {
  skin: number; // index into SKINS
  hair: number; // index into HAIRS
  hairStyle: HairStyle;
  role: Role;
  /** stone-age clothing: an index into HIDES instead of the role's dyed tunic */
  hide?: number;
  /** band marker: an ochre headband in this colour (index into BAND_COLORS) */
  band?: number;
  /** goods worn: a shell necklace, ochre paint under the eyes */
  shells?: boolean;
  ochre?: boolean;
}

// ── Colours ─────────────────────────────────────────────────────────────
export const SKINS: RGBA[] = [rgb('#f0c8a2'), rgb('#d9a477'), rgb('#b07a50'), rgb('#7d5235')];
export const HAIRS: RGBA[] = [rgb('#2a201c'), rgb('#4a3020'), rgb('#6e4a2c'), rgb('#8c3c22'), rgb('#c9a055')];
const ELDER_HAIR = rgb('#b4b0aa');
/** undyed skins and furs worn before weaving and dye */
/** Band marker colours: ochres, chalk, charcoal, berry dye. */
export const BAND_COLORS: RGBA[] = [rgb('#c0442c'), rgb('#e0a030'), rgb('#e8e0cc'), rgb('#3a3634'), rgb('#7a3a6a'), rgb('#3a6a8a'), rgb('#6a8a3a'), rgb('#d0702a')];
export const HIDES: RGBA[] = [rgb('#8a6a48'), rgb('#9a7a55'), rgb('#7a5a3a'), rgb('#a68a62')];
const TUNIC: Record<Role, RGBA> = {
  villager: rgb('#9a7a55'), // plain hide
  gatherer: rgb('#5f8a4a'),
  hunter: rgb('#6a4a30'),
  farmer: rgb('#c2a46a'), // undyed linen
  crafter: rgb('#5d6a78'), // dyed blue-grey
  elder: rgb('#6a5a8c'),
  leader: rgb('#b33a2c'),
};

function palette(look: Look): Palette {
  const skin = SKINS[look.skin];
  const hair = look.role === 'elder' ? ELDER_HAIR : HAIRS[look.hair];
  const tunic = look.hide !== undefined ? HIDES[look.hide % HIDES.length] : TUNIC[look.role];
  return {
    O: rgb('#2b1d16'), // outline
    E: rgb('#1a1210'), // eyes
    S: skin, s: shadeOf(skin, 0.82),
    H: hair, h: shadeOf(hair, 0.72),
    C: tunic, c: shadeOf(tunic, 0.75),
    B: rgb('#5e4027'), // belt
    F: rgb('#3e2a1c'), // feet
    x: [0, 0, 0, 0.28], // ground shadow
    T: rgb('#a29c94'), t: rgb('#6f6a64'), // stone
    W: rgb('#8a5c34'), w: rgb('#5c3a1e'), // wood
    G: rgb('#c49a55'), g: rgb('#8e6a34'), // basket weave
    R: rgb('#d2452f'), Y: rgb('#e8b840'), K: rgb('#ece4d2'), k: rgb('#c8b89a'), // feathers, bone, shell
    Z: rgb('#f0dc98'), z: rgb('#a07c30'), // straw hat
    A: rgb('#6e4a2e'), // leather apron
    M: look.band !== undefined ? BAND_COLORS[look.band % BAND_COLORS.length] : rgb('#6e4a2e'), // band marker
  };
}

// ── Parts (8 px wide) ───────────────────────────────────────────────────
const HEAD: Record<'down' | 'up' | 'right', Record<HairStyle, Grid>> = {
  down: {
    short: ['..OOOO..', '.OHHHHO.', 'OHHHHHhO', 'OHSSSShO', 'OSESSEsO', '.OSSSsO.'],
    long: ['..OOOO..', '.OHHHHO.', 'OHHHHHhO', 'OHSSSShO', 'OHESSEhO', 'OHSSSshO'],
  },
  up: {
    short: ['..OOOO..', '.OHHHHO.', 'OHHHHHhO', 'OHHHHHhO', 'OhHHHHhO', '.OSSSsO.'],
    long: ['..OOOO..', '.OHHHHO.', 'OHHHHHhO', 'OHHHHHhO', 'OHHHHHhO', 'OhHHHHhO'],
  },
  right: {
    short: ['..OOOO..', '.OHHHHO.', 'OHHHHHSO', 'OHhSSSSO', 'OHhSSESO', '.OsSSSO.'],
    long: ['..OOOO..', '.OHHHHO.', 'OHHHHHSO', 'OHHhSSSO', 'OHHhSESO', 'OHhsSSO.'],
  },
};

const BODY: Record<'down' | 'up' | 'right', Grid> = {
  down: ['OCCCCCcO', 'SCCCCCcS', 'OBBBBBBO', '.OCCCcO.'],
  up: ['OCCCCCcO', 'SCCCCCcS', 'OBBBBBBO', '.OCCCcO.'],
  right: ['.OCCcCO.', '.OCCcCO.', '.OBBsBO.', '.OCCCcO.'],
};

// Walk cycle uses frames [stand, stepA, stand, stepB]
const LEGS: Record<'down' | 'up' | 'right', [Grid, Grid, Grid]> = {
  down: [['..s..s..', '..F..F..'], ['..s..F..', '..F.....'], ['..F..s..', '.....F..']],
  up: [['..s..s..', '..F..F..'], ['..s..F..', '..F.....'], ['..F..s..', '.....F..']],
  right: [['...ss...', '...FFF..'], ['..s..s..', '.FF..FF.'], ['...s.s..', '...FF.FF']],
};
const WALK = [0, 1, 0, 2] as const;

// ── Role props (full 10×15 overlays) ────────────────────────────────────
const blank = (): string[][] => Array.from({ length: 15 }, () => Array(10).fill('.'));
const toGrid = (a: string[][]): Grid => a.map((r) => r.join(''));
function draw(a: string[][], x: number, y: number, rows: string[]) {
  rows.forEach((r, dy) => [...r].forEach((ch, dx) => {
    if (ch !== '.' && a[y + dy] && x + dx >= 0 && x + dx < 10) a[y + dy][x + dx] = ch;
  }));
}

function prop(role: Role, dir: 'down' | 'up' | 'right'): Grid {
  const a = blank();
  const pole = (col: number, top: number, bottom: number, tip?: string[]) => {
    for (let y = top; y <= bottom; y++) a[y][col] = y % 3 === 0 ? 'w' : 'W';
    if (tip) draw(a, col, top - tip.length, tip);
  };
  switch (role) {
    case 'hunter': {
      const col = dir === 'down' ? 9 : dir === 'up' ? 0 : 8;
      pole(col, 3, 13, ['T', 't']);
      break;
    }
    case 'elder': {
      const col = dir === 'down' ? 9 : dir === 'up' ? 0 : 8;
      pole(col, 3, 13);
      a[2][col] = 'w';
      if (dir !== 'up') draw(a, dir === 'down' ? 3 : 4, 7, dir === 'down' ? ['hHHh'] : ['hHH']); // beard
      break;
    }
    case 'gatherer':
      if (dir === 'down') draw(a, 7, 9, ['OOO', 'GgG', 'gGg']);
      else if (dir === 'up') draw(a, 3, 8, ['OOOO', 'GgGg', 'gGgG']);
      else draw(a, 0, 8, ['OOO', 'GgG', 'gGg']);
      break;
    case 'farmer': {
      // straw hat with a wide brim + hoe
      if (dir === 'right') draw(a, 1, 1, ['..ZZZZ..', 'zZZZZZZZ']);
      else draw(a, 1, 1, ['..ZZZZ..', 'zZZZZZZz']);
      const col = dir === 'down' ? 9 : dir === 'up' ? 0 : 8;
      pole(col, 4, 13);
      if (dir === 'up') draw(a, 0, 3, ['tt']);
      else draw(a, col - 1, 3, ['tt']);
      break;
    }
    case 'crafter': {
      // leather apron + stone hammer
      if (dir === 'down') draw(a, 3, 9, ['AAAA', 'AAAA', 'AAAA']);
      if (dir === 'right') draw(a, 5, 9, ['AA', 'AA', 'AA']);
      const col = dir === 'down' ? 9 : dir === 'up' ? 0 : 8;
      if (dir !== 'up') { pole(col, 8, 12); draw(a, col - 1, 7, dir === 'down' ? ['tT'] : ['Tt']); }
      break;
    }
    case 'leader':
      if (dir === 'right') draw(a, 3, 0, ['R.Y.', 'RYRY']);
      else draw(a, 3, 0, ['.R..', 'RYYR'].map((r) => r.padEnd(4, '.')));
      if (dir === 'down') draw(a, 3, 8, ['KTKK']); // bone necklace
      break;
  }
  return toGrid(a);
}

// ── Assembly ────────────────────────────────────────────────────────────
const pad = (r: string) => `.${r}.`;

function compose(look: Look, dir: 'down' | 'up' | 'right', frame: number): Grid {
  const base: Grid = [
    '..........',
    '..........',
    ...HEAD[dir][look.hairStyle].map(pad),
    ...BODY[dir].map(pad),
    ...LEGS[dir][WALK[frame]].map(pad),
    '..xxxxxx..',
  ];
  return layer(base, prop(look.role, dir));
}

/**
 * Poses for work and rest (no walking): 'sit' = cross-legged at the fire or the knapping floor;
 * 'work' = crouched forward, hands at the ground (gathering, building, butchering, tending fire),
 * two frames so the work visibly goes on. Props are put aside while sitting or working.
 */
export type Pose = 'sit' | 'work';
const SIT_LEGS: Record<'down' | 'up' | 'right', Grid> = {
  down: ['OSFsSFSO', '.OOOOOO.'],
  up: ['OCFccFCO', '.OOOOOO.'],
  right: ['.OCCSSFO', '..OOOOO.'],
};
function composePose(look: Look, dir: 'down' | 'up' | 'right', pose: Pose, frame: number): Grid {
  const head = HEAD[dir][look.hairStyle].map(pad);
  const body = BODY[dir].map(pad);
  if (pose === 'sit') {
    return [
      '..........', '..........', '..........', '..........',
      ...head,
      body[0], body[1], body[2],
      ...SIT_LEGS[dir].map(pad),
      '.xxxxxxxx.',
    ];
  }
  // work: crouched, leaning toward the ground; the head bobs between the two frames
  const bob = frame === 1 ? 1 : 0;
  const top = Array.from({ length: 4 + bob }, () => '..........');
  const hands = dir === 'down' ? (frame === 1 ? '..S....S..' : '...S..S...') : dir === 'right' ? (frame === 1 ? '.......SS.' : '......SS..') : '..........';
  const legs = dir === 'right' ? ['..OsFFO...', '..OFF.....'] : ['.OsO..OsO.', '.OF....FO.'];
  const rows = [...top, ...head, body[0], body[1], body[2], hands, ...legs, '.xxxxxxxx.'];
  return rows.slice(rows.length - 15);
}

/** Paint the band's headband across the brow (third row of the head) if the look has one. */
function headband(g: Grid, look: Look): Grid {
  if (look.band === undefined) return g;
  const top = g.findIndex((r) => r.includes('OOOO'));
  if (top < 0) return g;
  const eyes = g.findIndex((r, y) => y > top && r.includes('E'));
  return g.map((r, y) => {
    if (y === top + 2) r = r.replace(/[Hh]/g, 'M');
    if (look.ochre && eyes > 0 && y === eyes + 1) r = [...r].map((ch, x) => (g[eyes][x] === 'E' && (ch === 'S' || ch === 's') ? 'R' : ch)).join('');
    if (look.shells && (y === top + 6 || y === top + 7)) { // a string of shells hanging in a U on the chest
      const a = [...r];
      for (const x of y === top + 6 ? [3, 6] : [4, 5]) if (a[x] === 'C' || a[x] === 'c') a[x] = x === 4 ? 'k' : 'K';
      r = a.join('');
    }
    return r;
  });
}

export type SpriteSet = Record<Dir, Texture[]> & { sit: Record<Dir, Texture>; work: Record<Dir, Texture[]> };

/** Bake all 16 frames (4 directions × 4 walk frames) for one look. */
export function bakeTribesman(look: Look): SpriteSet {
  const pal = palette(look);
  const set = { down: [], up: [], right: [], left: [], sit: {}, work: { down: [], up: [], right: [], left: [] } } as unknown as SpriteSet;
  for (const d of ['down', 'up', 'right'] as const) {
    const sit = headband(composePose(look, d, 'sit', 0), look);
    set.sit[d] = gridToTexture(sit, pal);
    if (d === 'right') set.sit.left = gridToTexture(mirror(sit), pal);
    for (let f = 0; f < 2; f++) {
      const g = headband(composePose(look, d, 'work', f), look);
      set.work[d].push(gridToTexture(g, pal));
      if (d === 'right') set.work.left.push(gridToTexture(mirror(g), pal));
    }
  }
  for (let f = 0; f < 4; f++) {
    set.down.push(gridToTexture(headband(compose(look, 'down', f), look), pal));
    set.up.push(gridToTexture(headband(compose(look, 'up', f), look), pal));
    const side = headband(compose(look, 'right', f), look);
    set.right.push(gridToTexture(side, pal));
    set.left.push(gridToTexture(mirror(side), pal));
  }
  return set;
}

export { ROLES };
const COMMON: Role[] = ['villager', 'villager', 'gatherer', 'hunter', 'farmer', 'crafter'];

export function randomLook(rand: () => number, role?: Role): Look {
  return {
    skin: Math.floor(rand() * SKINS.length),
    hair: Math.floor(rand() * HAIRS.length),
    hairStyle: rand() < 0.5 ? 'short' : 'long',
    role: role ?? COMMON[Math.floor(rand() * COMMON.length)],
  };
}

export const SPRITE_W = 10;
export const SPRITE_H = 15;
