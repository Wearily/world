// The band's camps on the map: hearth (a ring of stones, with fire and smoke when lit),
// windbreaks of piled branches, grass beds; structures being built show faint. Abandoned
// camps leave an ash ring. The trodden ground around a camp comes from terrain.setCleared.
// Art is drawn in code (painter.ts), lit from the top-left with the usual dark outline.

import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import type { CampSnapshot } from '../sim/protocol';
import { hash2 } from '../sim/rng';
import { TILE } from './constants';
import { COL, Painter, hex } from './sprites/painter';
import { animalFrames } from './sprites/animals';
import { buildingTexture } from './sprites/buildings';
import { houseArt, ruinArt, ruinBlock } from './sprites/houses';

// ── art ─────────────────────────────────────────────────────────────────────
const tex = new Map<string, Texture>();
function art(key: string, draw: () => Painter): Texture {
  let t = tex.get(key);
  if (!t) { t = draw().toTexture(); tex.set(key, t); }
  return t;
}

const stoneA = hex('#9a948c'), stoneB = hex('#7a756f'), stoneC = hex('#5c5853');
const ash = hex('#4a4644'), ashLight = hex('#6a6460'), ember = hex('#c8502a');

function hearth(lit: boolean): Painter {
  const p = new Painter(14, 9);
  // ash bed
  for (let y = 2; y < 7; y++) for (let x = 3; x < 11; x++) {
    if (((x - 7) / 4) ** 2 + ((y - 4.5) / 2.5) ** 2 <= 1) p.set(x, y, hash2(x, y, 3) < 0.3 ? ashLight : ash);
  }
  if (lit) for (const [x, y] of [[6, 4], [8, 5], [7, 3]]) p.set(x, y, ember);
  // ring of stones
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2;
    const x = Math.round(7 + Math.cos(a) * 5.4), y = Math.round(4.5 + Math.sin(a) * 3.2);
    p.set(x, y, k < 4 ? stoneA : stoneB); p.set(x + 1, y, stoneB); p.set(x, y + 1, stoneC);
  }
  p.outline(COL.outline);
  return p;
}

export function flame(frame: number): Painter {
  const p = new Painter(8, 10);
  const yellow = hex('#f4d04a'), orange = hex('#e8822c'), red = hex('#c4402a');
  const sway = [0, 1, -1][frame];
  for (let y = 0; y < 10; y++) {
    const half = Math.max(0, Math.round((y / 10) * 3.2 - (y < 2 ? 1 : 0)));
    const cx = 4 + (y < 5 ? sway : 0);
    for (let x = cx - half; x <= cx + half; x++) {
      const edge = x === cx - half || x === cx + half;
      p.set(x, y, edge ? red : y > 6 || Math.abs(x - cx) < 1 ? yellow : orange);
    }
  }
  return p;
}

function windbreak(vertical: boolean, built: number): Painter {
  const W = vertical ? 12 : 30, H = vertical ? 30 : 16;
  const p = new Painter(W, H);
  const wood = [hex('#8a6a48'), hex('#6a4a2e'), hex('#4a3220')];
  const leaf = [hex('#7a8a48'), hex('#5c6a36'), hex('#8a7a4a')];
  const n = Math.round(14 * built);
  for (let k = 0; k < n; k++) {
    const t = (k + 0.5) / 14;
    if (!vertical) {
      const bx = 2 + t * (W - 4), by = H - 3 - Math.sin(t * Math.PI) * 3;
      const lean = (hash2(k, 1, 7) - 0.5) * 6;
      for (let s = 0; s < 10; s++) p.set(bx + (lean * s) / 10, by - s, wood[(k + s) % 3]);
      if (hash2(k, 2, 7) < 0.7) for (let s = 0; s < 3; s++) p.set(bx + lean * 0.9 + s - 1, by - 9 - (s & 1), leaf[(k + s) % 3]);
    } else {
      const by = 2 + t * (H - 4), bx = 3 + Math.sin(t * Math.PI) * 3;
      for (let s = 0; s < 7; s++) p.set(bx + s, by - s * 0.6, wood[(k + s) % 3]);
      if (hash2(k, 2, 7) < 0.7) p.set(bx + 7, by - 4, leaf[k % 3]);
    }
  }
  p.outline(COL.outline);
  return p;
}

function bed(): Painter {
  const p = new Painter(14, 8);
  const straw = [hex('#c8b06a'), hex('#a88e50'), hex('#e0cc8a')];
  const hide = [hex('#8a6a48'), hex('#6e5236')];
  for (let y = 1; y < 7; y++) for (let x = 1; x < 13; x++) {
    if (((x - 6.5) / 6) ** 2 + ((y - 4) / 3) ** 2 > 1) continue;
    p.set(x, y, straw[Math.floor(hash2(x, y, 5) * 3)]);
  }
  for (let y = 3; y < 6; y++) for (let x = 4; x < 10; x++) p.set(x, y, hide[(x + y) & 1]);
  p.outline(COL.outline);
  return p;
}

/** Lean-to: boughs laid on a sloping frame, seen from the front-left; the open side in shade. */
function leanto(): Painter {
  const p = new Painter(24, 16);
  const pole = [hex('#8a6a48'), hex('#5e4228')];
  const leaf = [hex('#76904a'), hex('#5c743a'), hex('#8ea052'), hex('#7a6a40'), hex('#4c6232')];
  const top = 2, bot = 13;
  // the open gable end (right): a dark triangle under the roof, poles showing
  for (let y = top; y <= bot; y++) {
    const xr = 21, xl = Math.round(21 - ((y - top) / (bot - top)) * 6);
    for (let x = xl; x <= xr; x++) p.set(x, y, y > bot - 1 ? hex('#3a2c20') : hex('#281e16'));
  }
  p.line(21, top, 21, bot, pole[1]);
  p.line(21, top, 15, bot, pole[1]);
  // the sloping bough roof: a parallelogram leaning down toward the front-left
  for (let y = top; y <= bot; y++) {
    const shift = Math.round(((y - top) / (bot - top)) * 6);
    for (let x = 7 - shift; x <= 21 - shift; x++) {
      const band = (y - top) % 3 === 2; // layered rows of boughs
      const k = Math.floor(hash2(x, y, 13) * 3);
      let c = band ? leaf[4] : leaf[k];
      if (y === top) c = leaf[2]; // lit edge
      if (hash2(x, y, 17) < 0.08) c = leaf[3]; // dead leaves
      p.set(x, y, c);
    }
  }
  // ridge pole sticking out both ends
  p.line(5, top, 23, top, pole[0]);
  p.outline(COL.outline);
  return p;
}

/**
 * A domed hut: a frame of bent saplings covered in what the land gives. style 1 = bark slabs
 * (forest), 2 = bundled reeds, taller (marsh and shore), 3 = grass thatch (open country).
 * Low doorway facing the viewer; lit from the top-left.
 */
function dome(style: number): Painter {
  const W = 22, H = style === 2 ? 19 : 16;
  const p = new Painter(W, H);
  const pal = style === 1 ? [hex('#8a6a48'), hex('#6e5236'), hex('#a08058'), hex('#4e3a26')]
    : style === 2 ? [hex('#b8a860'), hex('#968a48'), hex('#d0c27a'), hex('#6e6436')]
    : [hex('#c8b06a'), hex('#a88e50'), hex('#e0cc8a'), hex('#7e6a3a')];
  const cx = 11, base = H - 2, rx = 10, ry = style === 2 ? 16 : 13;
  for (let y = 0; y <= base; y++) for (let x = 0; x < W; x++) {
    const nx = (x - cx) / rx, ny = (base - y) / ry;
    if (nx * nx + ny * ny > 1) continue;
    let c: number = 0;
    if (style === 1) c = (Math.floor((y + (x % 7 < 3 ? 1 : 0)) / 3) + (x >> 2)) % 2 === 0 ? 0 : 1; // overlapping bark slabs
    else if (style === 2) c = x % 3 === 0 ? 1 : 0; // vertical reed bundles
    else c = (y + Math.floor(hash2(x, y, 41) * 2)) % 3 === 0 ? 1 : 0; // shaggy thatch rows
    if (nx < -0.35 && ny > 0.3) c = 2; // lit side
    if (nx > 0.45) c = c === 0 ? 1 : 3; // shade side
    p.set(x, y, pal[c]);
  }
  // bindings round reed huts and thatch
  if (style !== 1) for (const yy of [base - 4, base - 9]) for (let x = 0; x < W; x++) if (p.alpha(x, yy) > 0) p.set(x, yy, pal[3]);
  // doorway
  for (let y = base - 5; y <= base; y++) for (let x = cx - 2; x <= cx + 2; x++) {
    if ((x - cx) ** 2 / 6 + ((y - (base - 1)) / 4.5) ** 2 <= 1) p.set(x, y, hex('#2a1e16'));
  }
  if (style === 2) { p.set(cx, 0, pal[3]); p.set(cx, 1, pal[1]); } // tied-off top
  p.outline(COL.outline);
  return p;
}

/** Hide tent: scraped hides stitched over a cone of poles, door flap at the front. */
function tent(): Painter {
  const p = new Painter(18, 22);
  const hideL = hex('#c8a878'), hide = hex('#a8885c'), hideD = hex('#86683f'), seam = hex('#6e5434');
  const pole = hex('#5a3e26');
  const apex = 4, base = 19;
  for (let y = apex; y <= base; y++) {
    const half = ((y - apex) / (base - apex)) * 8;
    for (let x = Math.round(9 - half); x <= Math.round(9 + half); x++) {
      const t = (x - (9 - half)) / Math.max(1, half * 2); // 0 left .. 1 right
      let c = t < 0.3 ? hideL : t < 0.7 ? hide : hideD;
      // stitched seams running up to the top, and a patch or two
      if (Math.abs((x - 9) - (y - apex) * 0.42 * (x < 9 ? -1 : 1)) < 0.5 && y > apex + 2) c = seam;
      if (hash2(x >> 1, y >> 1, 21) < 0.06) c = hideD;
      p.set(x, y, c);
    }
  }
  // door flap, a dark triangle at the bottom, one side pinned back
  for (let y = 12; y <= base; y++) {
    const h = (y - 12) * 0.45;
    for (let x = Math.round(9 - h); x <= Math.round(9 + h * 0.6); x++) p.set(x, y, hex('#2c2018'));
  }
  // smoke flap and poles sticking out at the top
  p.line(9, apex, 6, 0, pole); p.line(9, apex, 12, 0, pole); p.line(9, apex, 9, 0, pole);
  p.hline(5, 13, base + 1, hex('#5c4a34'));
  p.outline(COL.outline);
  return p;
}

/** Firewood stacked by the hearth: more armfuls, a bigger pile. */
function woodpile(n: number): Painter {
  const p = new Painter(16, 10);
  const bark = [hex('#7a5638'), hex('#5e4228'), hex('#8e6a48')];
  const end = hex('#c8a878');
  const rows = [Math.min(4, n), Math.min(3, Math.max(0, n - 4)), Math.min(2, Math.max(0, n - 7))];
  rows.forEach((k, r) => {
    for (let j = 0; j < k; j++) {
      const y = 7 - r * 2, x0 = 1 + r * 1.5 + j * 0.5;
      p.hline(Math.round(x0), Math.round(x0) + 12 - r * 2, y - (j & 1), bark[(j + r) % 3]);
      p.set(Math.round(x0) + 12 - r * 2, y - (j & 1), end);
    }
  });
  p.outline(COL.outline);
  return p;
}

/** The food store: baskets of roots and berries, and meat when there is plenty. */
function foodStore(level: number): Painter {
  const p = new Painter(16, 10);
  const weave = (x: number, y: number) => ((x + y) & 1 ? hex('#c49a55') : hex('#8e6a34'));
  const fill = [hex('#a0343c'), hex('#6f8a44'), hex('#c8a060'), hex('#7a4a8c')];
  for (let b = 0; b < Math.min(3, level); b++) {
    const x = 1 + b * 5;
    p.rect(x, 4, 4, 5, weave);
    for (let k = 0; k < 4; k++) p.set(x + k, 3, fill[(k + b) % 4]);
  }
  if (level >= 4) { p.ellipse(12, 2, 3, 1.5, hex('#9c3c30')); p.hline(10, 14, 1, hex('#c05a48')); }
  p.outline(COL.outline);
  return p;
}

/** Hides pegged out on a pole frame to dry. */
function hideFrame(n: number): Painter {
  const p = new Painter(14, 15);
  const pole = hex('#5e4228');
  p.line(1, 2, 2, 14, pole); p.line(12, 2, 11, 14, pole); p.hline(1, 12, 2, pole);
  const hide = [hex('#c8a878'), hex('#a8885c')];
  for (let k = 0; k < Math.min(2, n); k++) {
    const x0 = 3 + k * 4;
    for (let y = 3; y < 12; y++) for (let x = x0; x < x0 + 4 - (y > 9 ? 1 : 0); x++) p.set(x, y, hide[(x + y + k) % 5 === 0 ? 1 : 0]);
    p.vline(x0 + 1, 4, 10, hex('#86683f'));
  }
  p.outline(COL.outline);
  return p;
}

/** The knapping floor: a sitting stone and a spread of sharp flakes that grows with use. */
function knapFloor(level: number): Painter {
  const p = new Painter(16, 9);
  const flake = [hex('#c8c4bc'), hex('#9a948c'), hex('#7a756f'), hex('#5a5652')];
  p.ellipse(8, 5, 3, 2, (_x, y) => (y < 5 ? hex('#a29c94') : hex('#7a756f')));
  const n = 4 + Math.round(level * 26);
  for (let k = 0; k < n; k++) p.set(Math.floor(hash2(k, 1, 31) * 16), 2 + Math.floor(hash2(k, 2, 31) * 7), flake[k % 4]);
  return p;
}

/** Drying rack: two forked posts and a crossbar, hung with strips of meat (more as the store grows). */
function rack(level: number): Painter {
  const p = new Painter(16, 16);
  const post = hex('#5e4228'), bar = hex('#7a5638');
  p.vline(1, 3, 15, post); p.vline(14, 3, 15, post); p.set(0, 2, post); p.set(2, 2, post); p.set(13, 2, post); p.set(15, 2, post);
  p.hline(1, 14, 3, bar); p.hline(1, 14, 8, bar);
  const strip = [hex('#7a2e24'), hex('#8e3a2c'), hex('#5e2a20')];
  const n = Math.min(12, Math.round(level * 12));
  for (let k = 0; k < n; k++) {
    const row = k < 6 ? 4 : 9, x = 3 + (k % 6) * 2;
    for (let y = 0; y < 4 - (k % 2); y++) p.set(x, row + y, strip[(k + y) % 3]);
  }
  p.outline(COL.outline);
  return p;
}

/** A haunch on a green-wood spit over the fire, while someone roasts. */
function spit(): Painter {
  const p = new Painter(18, 9);
  const stick = hex('#6a4a2e');
  p.line(1, 8, 3, 2, stick); p.line(16, 8, 14, 2, stick); p.hline(2, 15, 3, stick);
  p.ellipse(9, 4, 3, 2, (_x, y) => (y < 4 ? hex('#a8582c') : hex('#7a3a1c')));
  p.set(8, 3, hex('#d08048'));
  p.outline(COL.outline);
  return p;
}

/** Graves by custom: 0 a cairn of stones, 1 an earth mound, 2 a mound marked with ochre. */
function grave(style: number): Painter {
  // a low mound of earth over the dead: stones on it (style 0), a stick (1), or red ochre and a stick (2)
  const p = new Painter(9, 6);
  p.ellipse(4.5, 4, 4, 1.7, (_x, y) => (y < 4 ? hex('#7e6248') : hex('#664c36')));
  if (style === 0) for (const [x, y] of [[3, 3], [5, 3], [4, 2], [6, 4]] as const) p.set(x, y, hash2(x, y, 61) < 0.5 ? stoneA : stoneB);
  else {
    if (style === 2) { p.set(3, 3, hex('#b8442c')); p.set(5, 4, hex('#a8342a')); }
    p.vline(4, 0, 3, hex('#5e4228'));
  }
  return p;
}

/** A pit house: a low turf-covered mound over a dug floor, poles at the smoke hole, a ramp door. */
export function pithouse(lived: boolean): Painter {
  const p = new Painter(26, 16);
  const turf = hex('#6f7a3a'), turfL = hex('#8a9450'), turfD = hex('#55602c'), earth = hex('#7a5c3e'), earthD = hex('#5a4430');
  // the earth rim thrown up round the pit
  p.ellipse(13, 12, 12.5, 3.6, (x, y) => (hash2(x, y, 81) < 0.3 ? earthD : earth));
  // the turf roof: a low dome
  for (let y = 3; y <= 12; y++) {
    const half = Math.sqrt(Math.max(0, 1 - ((12 - y) / 9.5) ** 2)) * 11;
    for (let x = Math.round(13 - half); x <= Math.round(13 + half); x++) {
      const t = (x - (13 - half)) / Math.max(1, half * 2);
      let c = t < 0.3 ? turfL : t < 0.75 ? turf : turfD;
      if (hash2(x, y, 82) < 0.12) c = (y & 1) ? turfD : turfL;
      p.set(x, y, c);
    }
  }
  // poles at the smoke hole, and the doorway ramp on the near side
  const pole = hex('#5a3e26');
  p.line(12, 3, 10, 0, pole); p.line(14, 3, 16, 0, pole); p.set(13, 3, hex('#2c2018'));
  p.rect(10, 9, 5, 4, hex('#2c2018'));
  p.hline(10, 14, 13, earthD);
  if (lived) p.set(12, 10, hex('#c8702a'));
  p.outline(COL.outline);
  return p;
}

/** A wattle-and-daub roundhouse: clay-plastered wall under a tall cone of thatch, door to the front. */
export function house(lived: boolean): Painter {
  const W = 30, H = 30;
  const p = new Painter(W, H);
  const daub = hex('#c9ae82'), daubL = hex('#dcc49a'), daubD = hex('#a88c62');
  const thatch = hex('#b8954c'), thatchL = hex('#d0ae62'), thatchD = hex('#8a6c34'), thatchDD = hex('#6e5428');
  const cx = 15, wallTop = 18, wallBot = 26, rx = 12;
  // wall: a short cylinder (front face), shaded from the left
  for (let x = cx - rx; x <= cx + rx; x++) {
    const t = (x - (cx - rx)) / (2 * rx);
    const curve = Math.round(Math.sqrt(Math.max(0, 1 - ((x - cx) / rx) ** 2)) * 2.5);
    for (let y = wallTop; y <= wallBot + curve; y++) p.set(x, y, t < 0.3 ? daubL : t < 0.75 ? daub : daubD);
    if (hash2(x, 3, 111) < 0.25) p.set(x, wallTop + 2 + Math.floor(hash2(x, 4, 112) * 5), daubD); // cracks and patches
  }
  // door: a dark opening with a lintel, a little off centre
  p.rect(cx - 2, wallTop + 2, 5, wallBot - wallTop + 1, hex('#2a1c12'));
  p.hline(cx - 3, cx + 3, wallTop + 1, hex('#6a4a2c'));
  if (lived) { p.set(cx, wallBot, hex('#c8702a')); p.set(cx - 1, wallBot - 1, hex('#8a4a20')); }
  // the roof: a cone of thatch overhanging the wall, apex near the top
  const apexY = 1, eaveY = wallTop + 2;
  for (let y = apexY; y <= eaveY; y++) {
    const f = (y - apexY) / (eaveY - apexY);
    const half = 1 + f * (rx + 1.5);
    const sag = f > 0.85 ? 1 : 0;
    for (let x = Math.round(cx - half); x <= Math.round(cx + half); x++) {
      const t = (x - (cx - half)) / Math.max(1, 2 * half);
      let c = t < 0.28 ? thatchL : t < 0.7 ? thatch : thatchD;
      if ((x * 3 + y * 7) % 5 === 0) c = t < 0.5 ? thatch : thatchDD; // straw lines
      p.set(x, y + sag * (Math.abs(x - cx) > half - 2 ? 1 : 0), c);
    }
  }
  p.hline(cx - rx - 1, cx + rx + 1, eaveY + 1, thatchDD); // the shadowed eave edge
  p.set(cx, apexY, thatchDD); p.set(cx, apexY - 1 < 0 ? 0 : apexY, thatchDD);
  p.outline(COL.outline);
  return p;
}

/**
 * A Neolithic longhouse: a long, low wall of wattle (woven hazel) daubed with clay, the daub fallen
 * away here and there to show the weave, under a big hipped roof of thatch with a smoke hole at
 * the ridge; doors at the front.
 */
export function longhouse(lived: boolean): Painter {
  const W = 48, H = 30;
  const p = new Painter(W, H);
  const daub = hex('#c9ae82'), daubL = hex('#dcc49a'), daubD = hex('#a88c62');
  const wattle = hex('#7a5a36'), wattleL = hex('#9a7448'), post = hex('#5e4027');
  const thatch = hex('#b8954c'), thatchL = hex('#d0ae62'), thatchD = hex('#8a6c34'), thatchDD = hex('#6e5428');
  const x0 = 3, x1 = 44, wallTop = 20, wallBot = 27;
  // the wall: daub over wattle, posts every few feet, lighter at the left
  for (let x = x0; x <= x1; x++) {
    const t = (x - x0) / (x1 - x0);
    for (let y = wallTop; y <= wallBot; y++) p.set(x, y, t < 0.2 ? daubL : t < 0.8 ? daub : daubD);
    if ((x - x0) % 7 === 0) p.vline(x, wallTop, wallBot, post);
  }
  // patches where the daub has fallen away: the woven hazel shows through
  for (const [px, py, pw, ph] of [[8, 22, 4, 3], [33, 23, 5, 3], [23, 21, 3, 2]] as const)
    for (let y = py; y < py + ph; y++) for (let x = px; x < px + pw; x++) p.set(x, y, (x + y) % 2 ? wattle : wattleL);
  // two doors with lintels
  for (const dx of [16, 29]) { p.rect(dx, wallTop + 2, 3, wallBot - wallTop - 1, hex('#2a1c12')); p.hline(dx - 1, dx + 3, wallTop + 1, post); }
  if (lived) { p.set(17, wallBot, hex('#c8702a')); p.set(30, wallBot - 1, hex('#8a4a20')); }
  // the hipped roof: long ridge, sloping ends; front slope lit, ends shaded
  const ridgeY = 3, eaveY = wallTop + 1, rx0 = 13, rx1 = 34;
  for (let y = ridgeY; y <= eaveY; y++) {
    const f = (y - ridgeY) / (eaveY - ridgeY);
    const a = Math.round(rx0 - f * (rx0 - (x0 - 2))), b = Math.round(rx1 + f * ((x1 + 2) - rx1));
    for (let x = a; x <= b; x++) {
      const leftHip = x < rx0 - f * 1 && x < rx0, rightHip = x > rx1;
      let c = leftHip ? thatchL : rightHip ? thatchD : f < 0.15 ? thatchL : thatch;
      if ((x * 3 + y * 7) % 5 === 0) c = rightHip ? thatchDD : thatchD; // straw lines
      if (y === eaveY) c = thatchDD;
      p.set(x, y, c);
    }
  }
  p.hline(rx0, rx1, ridgeY, thatchDD); // the ridge
  p.rect(23, ridgeY + 1, 2, 1, hex('#3a2a1a')); // smoke hole
  p.outline(COL.outline);
  return p;
}

/** One stretch of dry-stone wall (seen in a ring round a town). */
function wallSeg(): Painter {
  const p = new Painter(10, 9);
  for (let y = 1; y <= 7; y++) for (let x = 0; x <= 9; x++) {
    const row = y >> 1, off = row % 2 ? 2 : 0;
    p.set(x, y, y === 1 ? hex('#b0aaa0') : (x + off) % 5 === 0 || y % 2 === 0 ? hex('#6e6a63') : hash2(Math.floor((x + off) / 5), row, 9) < 0.4 ? hex('#9a958c') : hex('#8a857c'));
  }
  p.outline(COL.outline);
  return p;
}

/** A domed clay kiln with a dark firing mouth. */
function kiln(): Painter {
  const p = new Painter(16, 16);
  for (let y = 3; y <= 13; y++) { const h = Math.sqrt(Math.max(0, 1 - ((13 - y) / 10.5) ** 2)) * 6.5; p.hline(Math.round(8 - h), Math.round(7 + h), y, y < 7 ? hex('#c07a4a') : y % 3 ? hex('#a8603a') : hex('#8a4a2a')); }
  p.rect(6, 1, 4, 2, hex('#8a4a2a'));
  p.ellipse(8, 11, 2, 2, hex('#2b1d16'));
  p.hline(2, 13, 14, hex('#6a4a30'));
  p.outline(COL.outline);
  return p;
}

/** A raised granary: a small thatched store on four posts, out of the damp and the mice. */
export function granary(): Painter {
  const p = new Painter(18, 22);
  const post = hex('#5a3e26'), wall = hex('#a07a4a'), wallD = hex('#7e5c36'), thatch = hex('#c4a058'), thatchD = hex('#8a6c34');
  for (const x of [3, 14]) p.vline(x, 13, 20, post);
  for (const x of [6, 11]) p.vline(x, 14, 19, hex('#46301e'));
  p.rect(2, 8, 14, 6, wall);
  for (let x = 2; x < 16; x++) if (x % 3 === 0) p.vline(x, 8, 13, wallD);
  p.hline(2, 15, 13, wallD);
  for (let y = 1; y <= 8; y++) { const half = 2 + y * 1.1; for (let x = Math.round(9 - half); x <= Math.round(9 + half); x++) p.set(x, y, x < 9 ? thatch : thatchD); }
  p.outline(COL.outline);
  return p;
}

/** A pen of woven wattle fencing, an oval with a gate (the beasts are separate sprites). */
export function pen(): Painter {
  const W = 56, H = 34;
  const p = new Painter(W, H);
  const wattle = hex('#8a6a42'), wattleL = hex('#a8865a'), stake = hex('#5a3e26'), floor = hex('#7e7444');
  const cx = W / 2, cy = H / 2 + 2, rx = W / 2 - 2, ry = H / 2 - 5;
  // trodden floor inside
  p.ellipse(cx, cy, rx - 1, ry - 1, (x, y) => (hash2(x, y, 121) < 0.25 ? hex('#6e6438') : floor));
  // the fence ring: back half thin, front half tall (seen from above and in front)
  for (let a = 0; a < Math.PI * 2; a += 0.02) {
    const x = Math.round(cx + Math.cos(a) * rx), y = Math.round(cy + Math.sin(a) * ry);
    const front = Math.sin(a) > 0;
    if (front && Math.abs(Math.cos(a)) < 0.12 && Math.sin(a) > 0.9) continue; // the gate
    const h = front ? 4 : 2;
    for (let k = 0; k < h; k++) p.set(x, y - k, (x + k) % 2 ? wattle : wattleL);
    if (Math.round(a * 50) % 9 === 0) p.vline(x, y - h, y, stake);
  }
  p.outline(COL.outline);
  return p;
}

/** A small field: worked rows of earth; the crop comes up green, ripens gold, then stubble.
 *  `sown` 0..1 = how much of it is worked; `grow` 0..1 = the crop; `fallow`: resting, old furrows under weeds. */
export function field(sown: number, grow: number, stubble: boolean, fallow = false): Painter {
  const W = 44, H = 30;
  const p = new Painter(W, H);
  const soil = hex('#7a5a3c'), soilD = hex('#5e4430'), soilL = hex('#8e6c48');
  const green = hex('#6a9a34'), greenL = hex('#8ab848'), gold = hex('#d8b450'), goldD = hex('#b08a34'), straw = hex('#c8b07a');
  const rows = Math.max(1, Math.round(sown * 7));
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    // a slightly rounded plot with a ragged edge
    const ex = Math.min(x, W - 1 - x), ey = Math.min(y, H - 1 - y);
    if (ex + ey < 3 || hash2(x, y, 101) < (ex < 2 || ey < 2 ? 0.25 : 0)) continue;
    const row = Math.floor((y - 1) / 4);
    if (row >= rows) { p.set(x, y, hash2(x, y, 102) < 0.5 ? hex('#6f8a3a') : hex('#7a9644')); continue; } // not yet cleared
    const furrow = (y - 1) % 4;
    if (fallow) {
      // the furrows still show, half grown over: weeds, a few flowers, bare patches
      const h = hash2(x, y, 105);
      p.set(x, y, h < 0.45 ? (furrow === 0 ? hex('#5f7a34') : hex('#71903e')) : h < 0.55 ? hex('#8aa24c') : furrow === 0 ? soilD : soil);
      if (h > 0.985) p.set(x, y, hash2(x, y, 106) < 0.5 ? hex('#e8d86a') : hex('#d8e0e8'));
      continue;
    }
    p.set(x, y, furrow === 0 ? soilD : furrow === 3 ? soilL : soil);
    if (furrow === 1 || furrow === 2) {
      if (stubble) { if ((x + row) % 3 === 0) p.set(x, y, straw); }
      else if (grow > 0.05) {
        const tall = grow > 0.5 ? 2 : 1;
        if ((x + row * 2) % 2 === 0 && furrow === 2) {
          const c = grow > 0.8 ? (hash2(x, y, 103) < 0.5 ? gold : goldD) : hash2(x, y, 104) < 0.5 ? green : greenL;
          for (let k = 0; k < tall + (grow > 0.8 ? 1 : 0); k++) if (y - k >= 1) p.set(x, y - k, c);
        }
      }
    }
  }
  return p;
}

/** A run of palisade stakes: three sharpened logs side by side, lashed. */
export function stakes(): Painter {
  const p = new Painter(7, 13);
  const wood = hex('#6e5034'), woodL = hex('#8e6c48'), woodD = hex('#4e3624');
  for (let k = 0; k < 3; k++) {
    const x = 1 + k * 2, top = 1 + (k === 1 ? 0 : 1);
    p.set(x, top, woodL);
    for (let y = top + 1; y < 12; y++) p.set(x, y, y < top + 2 ? woodL : hash2(x, y, 141) < 0.2 ? woodD : wood);
  }
  p.hline(1, 5, 6, woodD);
  p.outline(COL.outline);
  return p;
}

/** A standing stone over the ancestors: a tall weathered slab, lichen on it, worn ground at its foot. */
export function standingStone(style: number): Painter {
  const W = 14, H = 24;
  const p = new Painter(W, H);
  p.ellipse(7, 21, 6, 2, (x, y) => (hash2(x, y, 151) < 0.4 ? hex('#6e6a50') : hex('#7e7858')));
  const lean = style === 1 ? 1 : style === 2 ? -1 : 0, wide = style === 2 ? 3 : 2;
  for (let y = 2; y < 21; y++) {
    const t = (y - 2) / 19, half = wide + (y < 5 ? -1 : 0) + (t > 0.7 ? 1 : 0);
    const cx = 7 + Math.round(lean * (1 - t) * 1.5);
    for (let x = cx - half; x <= cx + half; x++) {
      const lit = x < cx ? stoneA : x === cx ? stoneB : stoneC;
      p.set(x, y, hash2(x, y, 152) < 0.12 ? hex('#8a9a6a') : lit);
    }
  }
  p.outline(COL.outline);
  return p;
}

/** A midden: a low dark patch of earth and ash where an old camp threw its rubbish, a few bones showing. */
function midden(): Painter {
  const p = new Painter(14, 7);
  p.ellipse(7, 3.5, 6.5, 3, (x, y) => (hash2(x, y, 71) < 0.35 ? ashLight : hash2(x, y, 73) < 0.5 ? hex('#5a4634') : hex('#6a5440')));
  for (let k = 0; k < 5; k++) p.set(3 + Math.floor(hash2(k, 1, 72) * 8), 2 + Math.floor(hash2(k, 2, 72) * 3), hex('#e0d6c0'));
  return p;
}

/** Radius (tiles) of trodden ground: a fresh camp is a small scuffed patch that spreads with use. */
const groundR = (c: CampSnapshot) => (c.active ? Math.min(2.6, 0.9 + c.age * 0.22) : Math.min(1.2, 0.6 + c.age * 0.1));

// ── layer ───────────────────────────────────────────────────────────────────

interface Smoke { x: number; y: number; age: number; life: number; drift: number }

export class CampLayer {
  /** ground-level things (ash, beds, hearths) sort under people; set zIndex per sprite */
  readonly view = new Container({ sortableChildren: true });
  private sprites: Sprite[] = [];
  private flames: { s: Sprite; seed: number }[] = [];
  private smokeG = new Graphics();
  private glowG = new Graphics();
  private smoke: Smoke[] = [];
  private fires: { x: number; y: number; strength: number }[] = [];
  private key = '';
  private windX = 0.4;

  constructor() {
    this.glowG.zIndex = -1e9 + 1;
    this.smokeG.zIndex = 1e9;
    this.view.addChild(this.glowG, this.smokeG);
  }

  /** Rebuild when the camps change (cheap: a handful of sprites). Returns the trodden-ground tiles. */
  setCamps(camps: CampSnapshot[], width: number, height: number): Uint8Array | null {
    const key = camps.map((c) => `${c.id}:${c.active ? 1 : 0}:${c.fire > 0 ? 1 : 0}:${Math.round(groundR(c) * 4)}:${Math.min(9, Math.round(c.wood))}:${Math.min(4, Math.ceil(c.food / 4))}:${Math.min(2, Math.floor(c.hides))}:${c.cooking ? 1 : 0}:${Math.min(4, Math.ceil(c.dried / 2))}:${c.meat > 0.5 ? 1 : 0}:${c.structures.map((t) => t.kind.slice(0, 2) + Math.round(t.progress * 4) + (t.grow !== undefined ? Math.round(t.grow * 5) : '') + (t.fallow ? 'f' : '')).join('')}:${c.herd ? c.herd.key + Math.min(10, c.herd.n) : ''}`).join('|');
    this.fires = camps.filter((c) => c.active && c.fire > 0).map((c) => ({ x: c.x * TILE, y: (c.y + 0.3) * TILE, strength: c.fire }));
    if (key === this.key) return null;
    this.key = key;
    for (const s of this.sprites) s.destroy();
    this.sprites = [];
    this.flames = [];
    const ground = new Uint8Array(width * height);
    const add = (t: Texture, x: number, y: number, z: number, alpha = 1) => {
      const s = new Sprite(t);
      s.anchor.set(0.5, 1);
      s.position.set(Math.round(x), Math.round(y));
      s.zIndex = z;
      s.alpha = alpha;
      this.view.addChild(s);
      this.sprites.push(s);
      return s;
    };
    for (const c of camps) {
      const r = groundR(c);
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
        const tx = Math.floor(c.x) + dx, ty = Math.floor(c.y) + dy;
        if (tx < 0 || ty < 0 || tx >= width || ty >= height || Math.hypot(dx, dy) > r) continue;
        ground[ty * width + tx] = 1;
      }
      if (c.active) {
        // the camp's stores, round the hearth: firewood, food, hides drying
        const hx = c.x * TILE, hy = (c.y + 0.5) * TILE;
        const wood = Math.min(9, Math.round(c.wood));
        if (wood > 0) add(art(`wood:${wood}`, () => woodpile(wood)), hx - 26, hy + 12, hy + 12);
        const food = Math.min(4, Math.ceil(c.food / 4)) + (c.meat > 0.5 && c.food < 12 ? 1 : 0);
        if (food > 0) add(art(`food:${food}`, () => foodStore(food)), hx + 24, hy - 8, hy - 8);
        const hides = Math.min(2, Math.floor(c.hides));
        if (hides > 0) add(art(`hides:${hides}`, () => hideFrame(hides)), hx + 30, hy + 16, hy + 16);
        if (c.cooking && c.fire > 0) add(art('spit', spit), hx, hy - 1, hy + 2);
      }
      for (const st of c.structures) {
        const px = st.x * TILE, py = (st.y + 0.5) * TILE;
        if (st.kind === 'rack') {
          const lv = Math.min(4, Math.ceil(c.dried / 2)) / 4;
          add(art(`rack:${lv}`, () => rack(lv)), px, py + 4, py + 4, st.progress >= 1 ? 1 : 0.3 + st.progress * 0.6);
          continue;
        }
        if (st.kind === 'knap') {
          const lv = Math.round(st.progress * 4) / 4;
          add(art(`knap:${lv}`, () => knapFloor(lv)), px, py + 4, -1e6 + py);
          continue;
        }
        if (st.kind === 'hearth') {
          const lit = c.active && c.fire > 0;
          add(art(`hearth:${lit}`, () => hearth(lit)), px, py, -1e6 + py, st.progress >= 1 ? 1 : 0.4 + st.progress * 0.6);
          if (lit) {
            // before the stones are laid the carried embers burn as a small fire on bare ground
            const f = add(art('flame:0', () => flame(0)), px, py - (st.progress >= 1 ? 3 : 1), py + 1);
            if (st.progress < 1) f.scale.set(0.6);
            this.flames.push({ s: f, seed: c.id });
          }
        } else if (st.kind === 'field') {
          const g = Math.round((st.grow ?? 0) * 5) / 5, sown = Math.round(st.progress * 7) / 7;
          const fallow = !!st.fallow;
          const stubble = !fallow && st.progress === 0 && g === 0 && c.age > 20;
          add(art(`field:${sown}:${g}:${stubble}:${fallow}`, () => field(st.progress === 0 && (stubble || fallow) ? 1 : sown, g, stubble, fallow)), px, py + 16, -1e6 + py - 1);
        } else if ((st.kind === 'house' || st.kind === 'longhouse') && !c.active && st.progress <= 0.55) {
          // fallen in: the roof gone, the walls standing as high as is left of them
          const long = st.kind === 'longhouse', vr = Math.floor(hash2(Math.round(st.x * 4), Math.round(st.y * 4), 77) * 4);
          const h = Math.round(Math.max(0, Math.min(1, (st.progress - 0.2) / 0.3)) * 4) / 4;
          add(art(`ruin:${st.style ?? 0}:${long}:${vr}:${h}`, () => ruinArt(st.style ?? 0, long, vr, h)), px, py + 8, py + 8);
        } else if (st.kind === 'wall' && !c.active && st.progress <= 0.55) {
          // a fallen wall: the ring still there, broken through in many places
          const R = (st.radius ?? 6) * TILE, n = Math.max(14, Math.round((Math.PI * 2 * R) / 9));
          for (let k = 0; k < n; k++) {
            if (hash2(c.id, k, 141) < 0.35 + (0.5 - st.progress)) continue;
            const a = (k / n) * Math.PI * 2;
            add(art('wallseg', wallSeg), px + Math.cos(a) * R, py + Math.sin(a) * R * 0.8, py + Math.sin(a) * R * 0.8, 0.85);
          }
        } else if (!c.active && st.progress <= 0.55 && (st.kind === 'temple' || st.kind === 'castle' || st.kind === 'monastery' || st.kind === 'market' || st.kind === 'harbour' || st.kind === 'smithy' || st.kind === 'mill' || st.kind === 'shrine' || st.kind === 'well')) {
          // the stone buildings of a fallen town: a broken footprint, columns and stubs of wall
          const big = st.kind === 'temple' || st.kind === 'castle' || st.kind === 'monastery';
          const wpx = big ? 42 : st.kind === 'shrine' || st.kind === 'well' ? 16 : 28;
          const cols = st.kind === 'temple' || st.kind === 'market' || st.kind === 'monastery';
          add(art(`ruinb:${wpx}:${cols}:${c.id % 4}`, () => ruinBlock(wpx, cols, c.id % 4)), px, py + 8, py + 8);
        } else if (st.kind === 'house' || st.kind === 'longhouse') {
          // the band's own form (from its land); old houses without one keep the first daubed roundhouse
          const long = st.kind === 'longhouse', vr = Math.floor(hash2(Math.round(st.x * 4), Math.round(st.y * 4), 77) * 4);
          const t = st.style ? art(`h:${st.style}:${long}:${c.active}:${vr}`, () => houseArt(st.style!, long, c.active, vr))
            : long ? art(`longhouse:${c.active}`, () => longhouse(c.active)) : art(`house:${c.active}`, () => house(c.active));
          const sp = add(t, px, py + 8, py + 8, st.progress >= 1 ? 1 : 0.3 + st.progress * 0.6);
          if (vr === 3 && !long) sp.scale.x = -1; // some face the other way
        } else if (st.kind === 'wall') {
          // a ring of dry-stone wall round the houses, one gap for the gate
          const R = (st.radius ?? 6) * TILE, n = Math.max(14, Math.round((Math.PI * 2 * R) / 9));
          for (let k = 0; k < n; k++) {
            const a = (k / n) * Math.PI * 2;
            if (k / n > st.progress) break;
            const da = Math.atan2(Math.sin(a - st.angle), Math.cos(a - st.angle));
            if (Math.abs(da) < 11 / R) continue; // the gate
            const sx = px + Math.cos(a) * R, sy = py + Math.sin(a) * R * 0.8;
            add(art('wallseg', wallSeg), sx, sy, sy);
          }
        } else if (st.kind === 'well' || st.kind === 'shrine' || st.kind === 'smithy' || st.kind === 'temple' || st.kind === 'market' || st.kind === 'mill' || st.kind === 'windmill' || st.kind === 'castle' || st.kind === 'monastery' || st.kind === 'harbour') {
          // village and town buildings come from the building catalog art (stage follows the work done)
          const id = st.kind === 'smithy' ? 'workshop' : st.kind === 'market' ? 'market_stall' : st.kind === 'mill' ? 'watermill' : st.kind;
          const stage = (st.progress >= 1 ? 3 : st.progress > 0.6 ? 2 : st.progress > 0.2 ? 1 : 0) as 0 | 1 | 2 | 3;
          add(buildingTexture(id, stage), px, py + 8, py + 8, st.progress >= 1 ? 1 : 0.5 + st.progress * 0.5);
          if (st.kind === 'smithy' && c.active && st.progress >= 1) { const f = add(art('flame:0', () => flame(0)), px + 6, py + 2, py + 9); f.scale.set(0.5); this.flames.push({ s: f, seed: c.id + 7 }); }
        } else if (st.kind === 'kiln') {
          add(art('kiln', kiln), px, py + 6, py + 6, st.progress >= 1 ? 1 : 0.3 + st.progress * 0.6);
          if (c.active && st.progress >= 1) { const f = add(art('flame:0', () => flame(0)), px, py + 4, py + 7); f.scale.set(0.45); this.flames.push({ s: f, seed: c.id + 3 }); }
        } else if (st.kind === 'granary') {
          add(art('granary', granary), px, py + 6, py + 6, st.progress >= 1 ? 1 : 0.3 + st.progress * 0.6);
        } else if (st.kind === 'pen') {
          add(art('pen', pen), px, py + 14, -1e6 + py, st.progress >= 1 ? 1 : 0.3 + st.progress * 0.6);
          // the herd, standing about in the pen (or near it)
          if (c.active && c.herd) {
            const n = Math.min(10, c.herd.n);
            for (let k = 0; k < n; k++) {
              const young = k >= 2 && hash2(c.id, k, 131) < 0.3;
              const fr = animalFrames(c.herd.key, hash2(c.id, k, 132) < 0.3, young);
              const ax = px + (hash2(c.id, k, 133) - 0.5) * 36, ay = py + 1 + (hash2(c.id, k, 134) - 0.5) * 12; // inside the fence (its floor is centred ~3 px above py)
              const sp = add(fr.frames[hash2(c.id, k, 135) < 0.5 ? 'eat' : 'stand'], ax, ay, ay);
              sp.anchor.set(fr.ax / fr.w, fr.ay / fr.h);
              if (hash2(c.id, k, 136) < 0.5) sp.scale.x = -1;
            }
          }
        } else if (st.kind === 'palisade') {
          // a ring of stakes round the houses, one gap for the gate (toward the wind-sheltered side)
          const R = (st.radius ?? 6) * TILE, built = st.progress, n = Math.max(12, Math.round((Math.PI * 2 * R) / 6));
          for (let k = 0; k < n; k++) {
            const a = (k / n) * Math.PI * 2;
            if (k / n > built) break;
            const da = Math.atan2(Math.sin(a - st.angle), Math.cos(a - st.angle));
            if (Math.abs(da) < 9 / R) continue; // the gate
            const sx = px + Math.cos(a) * R, sy = py + Math.sin(a) * R * 0.8;
            add(art('stakes', stakes), sx, sy, sy);
          }
        } else if (st.kind === 'pithouse') {
          add(art(`pit:${c.active}`, () => pithouse(c.active)), px, py + 6, py + 6, st.progress >= 1 ? 1 : 0.3 + st.progress * 0.6);
        } else if (!c.active) {
          continue; // beds and windbreaks rot away once the camp is left
        } else if (st.kind === 'windbreak') {
          const vertical = Math.abs(Math.cos(st.angle)) > Math.abs(Math.sin(st.angle));
          const built = Math.max(0.15, st.progress);
          add(art(`wb:${vertical}:${Math.round(built * 6)}`, () => windbreak(vertical, Math.round(built * 6) / 6)), px, py, py, st.progress >= 1 ? 1 : 0.7);
        } else if (st.kind === 'leanto' || st.kind === 'tent') {
          const style = st.style ?? 0;
          const t = st.kind === 'tent' ? art('tent', tent) : style === 0 ? art('leanto', leanto) : art(`dome:${style}`, () => dome(style));
          add(t, px, py + 6, py + 6, st.progress >= 1 ? 1 : 0.25 + st.progress * 0.6);
        } else {
          add(art('bed', bed), px, py, -1e6 + py, st.progress >= 1 ? 1 : 0.35 + st.progress * 0.5);
        }
      }
    }
    return ground;
  }

  /** Graves and middens: ground marks that stay as long as the world does. */
  private markSprites: Sprite[] = [];
  private markCount = -1;
  /** Middens grass over in about two years; graves sink over about fifteen (then are gone from the map); standing stones stay. */
  setMarks(marks: { kind: 'grave' | 'midden' | 'stone'; x: number; y: number; style: number; day: number }[], today: number) {
    const key = marks.length * 1000 + Math.floor(today / 10);
    if (key === this.markCount) return;
    this.markCount = key;
    for (const m of this.markSprites) m.destroy();
    this.markSprites = [];
    for (const m of marks) {
      const age = (today - m.day) / 40;
      const life = m.kind === 'stone' ? 1e9 : m.kind === 'grave' ? 15 : 2;
      if (age > life) continue;
      const t = m.kind === 'stone' ? art(`stone:${m.style}`, () => standingStone(m.style)) : m.kind === 'grave' ? art(`grave:${m.style}`, () => grave(m.style)) : art('midden', midden);
      const sp = new Sprite(t);
      sp.anchor.set(0.5, 1);
      sp.position.set(Math.round(m.x * TILE), Math.round((m.y + 0.5) * TILE));
      sp.zIndex = (m.kind === 'stone' ? 0 : -1e6) + (m.y + 0.5) * TILE;
      sp.alpha = Math.min(1, 1.15 - age / life);
      this.view.addChild(sp);
      this.markSprites.push(sp);
    }
  }

  setWind(angle: number) { this.windX = Math.cos(angle) * 0.6; }

  frame(now: number, dtMs: number, zoom: number, night: number) {
    this.view.visible = zoom >= 0.5;
    if (!this.view.visible) return;
    // flicker
    for (const f of this.flames) {
      const frame = Math.floor((now / 140 + f.seed) % 3);
      f.s.texture = art(`flame:${frame}`, () => flame(frame));
    }
    // glow at night
    this.glowG.clear();
    for (const fire of this.fires) {
      const r = 26 + Math.sin(now / 180) * 2;
      this.glowG.circle(fire.x, fire.y, r).fill({ color: 0xffa040, alpha: 0.05 + night * 0.12 });
      this.glowG.circle(fire.x, fire.y, r * 0.55).fill({ color: 0xffc060, alpha: 0.04 + night * 0.1 });
    }
    // smoke: grey puffs rising and drifting downwind
    const dt = dtMs / 1000;
    for (const fire of this.fires) {
      if (Math.random() < dt * 6 * fire.strength) this.smoke.push({ x: fire.x + (Math.random() - 0.5) * 3, y: fire.y - 8, age: 0, life: 2 + Math.random() * 2, drift: (Math.random() - 0.5) * 4 });
    }
    const g = this.smokeG;
    g.clear();
    for (const p of this.smoke) {
      p.age += dt;
      p.y -= 9 * dt;
      p.x += (this.windX * 10 + p.drift) * dt;
      const k = p.age / p.life;
      const size = 2 + k * 4;
      g.rect(Math.round(p.x - size / 2), Math.round(p.y - size / 2), Math.round(size), Math.round(size)).fill({ color: 0xc8c8c8, alpha: 0.45 * (1 - k) });
    }
    this.smoke = this.smoke.filter((p) => p.age < p.life);
  }

  destroy() { this.view.destroy({ children: true }); }
}
