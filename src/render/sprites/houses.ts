// Houses drawn from parts: plan (round, oval, long-sided) × wall (daub, timber, dry stone, reed,
// mud brick, turf) × roof (thatch, turf, reed, flat, shingles). A band's form comes from its land
// (src/sim/culture.ts), so a stony coast, a forest, a marsh and dry country each build differently.
// 3/4 top-down, lit from the top-left, dark outline (docs/ART-GUIDE.md).

import { hash2 } from '../../sim/rng';
import { COL, Painter, hex } from './painter';
import type { RGBA } from './pixelArt';

type C = RGBA;
const WALLS: [C, C, C][] = [
  [hex('#dcc49a'), hex('#c9ae82'), hex('#a88c62')], // daub
  [hex('#a47a4c'), hex('#8a6238'), hex('#6a4828')], // timber
  [hex('#a8a39a'), hex('#8e8980'), hex('#6e6a63')], // dry stone
  [hex('#c8b870'), hex('#ad9c58'), hex('#8a7c40')], // reed
  [hex('#d2a874'), hex('#bf9260'), hex('#9c744a')], // mud brick
  [hex('#7f8a48'), hex('#68723a'), hex('#4f582c')], // turf
];
const ROOFS: [C, C, C, C][] = [
  [hex('#d0ae62'), hex('#b8954c'), hex('#8a6c34'), hex('#6e5428')], // thatch
  [hex('#8a9a50'), hex('#6f7e3e'), hex('#55622e'), hex('#424c22')], // turf
  [hex('#d6c886'), hex('#bcae6a'), hex('#968a4c'), hex('#776c38')], // reed
  [hex('#c89a68'), hex('#b08454'), hex('#8e6a42'), hex('#6e5232')], // flat (packed earth over poles)
  [hex('#8a7a68'), hex('#6e6050'), hex('#55493c'), hex('#40372e')], // shingles
];
const DOOR = hex('#2a1c12'), GLOW = hex('#c8702a'), GLOW2 = hex('#8a4a20'), POST = hex('#5e4027');

/** The colour of wall material `m` at (x, y), with t = 0 (lit left) … 1 (shaded right). */
function wallAt(m: number, x: number, y: number, t: number): C {
  const [L, M, D] = WALLS[m] ?? WALLS[0];
  let c = t < 0.25 ? L : t < 0.75 ? M : D;
  switch (m) {
    case 1: // logs laid flat: a dark seam every 3 rows, knots
      if (y % 3 === 0) c = D; else if (hash2(x, y, 201) < 0.05) c = D;
      break;
    case 2: { // dry stone: irregular blocks with dark joints
      const row = Math.floor(y / 2), off = row % 2 ? 2 : 0;
      if (y % 2 === 0 || (x + off) % 4 === 0) c = D; else if (hash2(Math.floor((x + off) / 4), row, 202) < 0.35) c = t < 0.5 ? L : M;
      break;
    }
    case 3: // reed bundles standing upright, tied at the middle
      if (x % 2 === 0) c = t < 0.5 ? M : D;
      break;
    case 4: // mud brick, smoothly plastered, darker at the foot where rain splashes
      if (hash2(x, y, 204) < 0.06) c = D;
      break;
    case 5: // turf blocks: stripes of earth and grass
      if (y % 3 === 1) c = hex('#6a5034'); else if (hash2(x, y, 205) < 0.15) c = L;
      break;
    default: // daub: cracks and patches
      if (hash2(x, 3, 111) < 0.25 && hash2(x, y, 112) < 0.2) c = D;
  }
  return c;
}

/** The colour of roof material `m` at (x, y), shaded by t (0 lit … 1 dark). */
function roofAt(m: number, x: number, y: number, t: number): C {
  const [L, M, D, DD] = ROOFS[m] ?? ROOFS[0];
  let c = t < 0.28 ? L : t < 0.7 ? M : D;
  switch (m) {
    case 1: if (hash2(x, y, 211) < 0.12) c = (y & 1) ? D : hex('#9aae5e'); break; // grass on the turf
    case 4: if (y % 2 === 0) c = t < 0.5 ? D : DD; else if (x % 3 === y % 3) c = D; break; // overlapping rows
    case 3: if (hash2(x, y, 213) < 0.08) c = D; break;
    default: if ((x * 3 + y * 7) % 5 === 0) c = t < 0.5 ? M : DD; // straw lines
  }
  return c;
}

/** A house (or a long hall when `long`), from its encoded form. */
export function houseArt(style: number, long: boolean, lived: boolean, variant = 0): Painter {
  const plan = style & 3, wall = (style >> 2) & 7, roof = (style >> 5) & 7, upper = (style & 256) !== 0;
  v = variant;
  if (plan === 1 || long) return rectHouse(wall, roof, long, lived, plan !== 1, upper);
  return roundHouse(wall, roof, plan === 2, lived);
}
/** small differences between houses of one village (0..3): a little wider or taller, the door off centre, a patch */
let v = 0;

/** Round or oval: a short cylinder of wall under a cone (thatch, reed, shingles), a dome (turf) or a flat cap. */
function roundHouse(wall: number, roof: number, oval: boolean, lived: boolean): Painter {
  const W = oval ? 36 : 30, H = 30;
  const p = new Painter(W, H);
  const cx = Math.floor(W / 2), rx = (oval ? 15 : 12) - (v & 1);
  // a reed hut is one beehive of bundles from the ground up
  if (wall === 3 && roof === 2) {
    for (let y = 4; y <= 27; y++) {
      const f = (y - 4) / 23, half = Math.sqrt(Math.max(0, 1 - (1 - f) ** 2)) * rx;
      for (let x = Math.round(cx - half); x <= Math.round(cx + half); x++) {
        const t = (x - (cx - half)) / Math.max(1, 2 * half);
        let c = roofAt(2, x, y, t);
        if (y % 6 === 0) c = hex('#776c38'); // the ties round each course
        p.set(x, y, c);
      }
    }
    p.rect(cx - 2, 20, 5, 8, DOOR);
    if (lived) p.set(cx, 27, GLOW);
    p.outline(COL.outline);
    return p;
  }
  const wallTop = (roof === 1 ? 16 : roof === 3 ? 13 : 18) + (v >> 1), wallBot = 26;
  for (let x = cx - rx; x <= cx + rx; x++) {
    const t = (x - (cx - rx)) / (2 * rx);
    const curve = Math.round(Math.sqrt(Math.max(0, 1 - ((x - cx) / rx) ** 2)) * 2.5);
    for (let y = wallTop; y <= wallBot + curve; y++) p.set(x, y, wallAt(wall, x, y, t));
  }
  const dc = cx + (v === 1 ? -3 : v === 2 ? 2 : 0);
  const dTop = Math.max(wallTop + 2, wallBot - 7);
  p.rect(dc - 2, dTop, 5, wallBot - dTop + 1, DOOR);
  p.hline(dc - 3, dc + 3, dTop - 1, POST);
  if (wall === 2 || wall === 4) { p.rect(cx - 8, wallTop + 3, 2, 2, DOOR); p.rect(cx + 7, wallTop + 3, 2, 2, DOOR); } // small windows in stone and brick
  if (lived) { p.set(dc, wallBot, GLOW); p.set(dc - 1, wallBot - 1, GLOW2); }
  const [, , , DD] = ROOFS[roof] ?? ROOFS[0];
  if (roof === 3) {
    // a flat roof of packed earth on poles, a low parapet, pole ends sticking out
    p.rect(cx - rx, wallTop - 3, 2 * rx + 1, 3, ROOFS[3][1]);
    p.hline(cx - rx, cx + rx, wallTop - 3, ROOFS[3][0]);
    p.hline(cx - rx, cx + rx, wallTop, ROOFS[3][2]);
    for (let x = cx - rx + 3; x < cx + rx; x += 5) p.set(x, wallTop + 1, POST);
  } else if (roof === 1) {
    // a low dome of turf
    const top = 5, eave = wallTop + 1;
    for (let y = top; y <= eave; y++) {
      const f = (y - top) / (eave - top), half = Math.sqrt(Math.max(0, 1 - (1 - f) ** 2)) * (rx + 1.5);
      for (let x = Math.round(cx - half); x <= Math.round(cx + half); x++) p.set(x, y, roofAt(1, x, y, (x - (cx - half)) / Math.max(1, 2 * half)));
    }
    p.hline(cx - rx - 1, cx + rx + 1, eave + 1, DD);
    p.set(cx, top, hex('#3a2a1a')); // smoke hole
  } else {
    // a cone overhanging the wall
    const apexY = 1, eaveY = wallTop + 2;
    for (let y = apexY; y <= eaveY; y++) {
      const f = (y - apexY) / (eaveY - apexY), half = 1 + f * (rx + 1.5);
      for (let x = Math.round(cx - half); x <= Math.round(cx + half); x++) p.set(x, y, roofAt(roof, x, y, (x - (cx - half)) / Math.max(1, 2 * half)));
    }
    p.hline(cx - rx - 1, cx + rx + 1, eaveY + 1, DD);
  }
  p.outline(COL.outline);
  return p;
}

/**
 * Long-sided: a front wall under a ridged roof (thatch, reed, shingles, turf) or a flat roof.
 * `long` gives a hall twice the length with two doors; `hipped` rounds the roof ends (a long round
 * people's hall) instead of showing gables.
 */
function rectHouse(wall: number, roof: number, long: boolean, lived: boolean, hipped: boolean, upper = false): Painter {
  // an upper storey adds a floor of wall (UP px) under the same roof: the sprite grows downward and
  // the ground floor keeps its doors; the floor between shows as a beam
  const UP = upper ? 9 : 0;
  const W = long ? 48 : 30, H = 30 + UP;
  const p = new Painter(W, H);
  const x0 = 3 + (v & 1), x1 = W - 4 - (v === 2 ? 1 : 0), wallBot = 27 + UP;
  const wallTop = (roof === 3 ? 16 : roof === 1 ? 19 : 20) + (v === 3 ? 1 : 0), groundTop = wallTop + UP;
  for (let x = x0; x <= x1; x++) {
    const t = (x - x0) / (x1 - x0);
    for (let y = wallTop; y <= wallBot; y++) p.set(x, y, wallAt(wall, x, y, t));
    if (wall === 0 && (x - x0) % 7 === 0) p.vline(x, wallTop, wallBot, POST); // posts in the daub
    if (wall === 1 && (x === x0 || x === x1)) p.vline(x, wallTop, wallBot, POST); // corner posts
  }
  const doors = long ? [Math.round(W * 0.33), Math.round(W * 0.6)] : [Math.round(W / 2) - 1];
  const dTop = Math.max(groundTop + 2, wallBot - 6);
  for (const dx of doors) { p.rect(dx, dTop, 3, wallBot - dTop + 1, DOOR); p.hline(dx - 1, dx + 3, dTop - 1, POST); }
  if (wall === 2 || wall === 4 || wall === 1) for (const wx of long ? [x0 + 5, W - 10] : [x0 + 4]) p.rect(wx, groundTop + 3, 2, 2, DOOR);
  if (upper) {
    // the floor beam, and a row of windows upstairs
    p.hline(x0, x1, groundTop - 1, POST);
    for (let wx = x0 + 3; wx <= x1 - 4; wx += 6) { p.rect(wx, wallTop + 3, 2, 3, DOOR); p.set(wx, wallTop + 2, POST); p.set(wx + 1, wallTop + 2, POST); }
  }
  if (lived) { p.set(doors[0] + 1, wallBot, GLOW); p.set(doors[0], wallBot - 1, GLOW2); }
  const [, , , DD] = ROOFS[roof] ?? ROOFS[0];
  if (roof === 3) {
    // flat: a slab with a parapet; the pole ends (vigas) show under it
    p.rect(x0 - 1, wallTop - 4, x1 - x0 + 3, 4, ROOFS[3][1]);
    p.hline(x0 - 1, x1 + 1, wallTop - 4, ROOFS[3][0]);
    p.hline(x0 - 1, x1 + 1, wallTop - 1, ROOFS[3][2]);
    for (let x = x0 + 2; x < x1; x += 4) p.set(x, wallTop, POST);
    if (long) { p.rect(x1 - 8, wallTop - 7, 5, 3, ROOFS[3][1]); p.hline(x1 - 8, x1 - 4, wallTop - 7, ROOFS[3][0]); } // a raised room at one end
  } else {
    // ridged: the near slope from ridge to eave; hipped ends slope in, a gabled house shows its end wall
    const ridgeY = roof === 1 ? 8 : hipped ? 3 : 6, eaveY = wallTop + 1;
    const rx0 = hipped ? x0 + 9 : x0 - 1, rx1 = hipped ? x1 - 9 : x1 - 6;
    for (let y = ridgeY; y <= eaveY; y++) {
      const f = (y - ridgeY) / (eaveY - ridgeY);
      const a = hipped ? Math.round(rx0 - f * (rx0 - (x0 - 2))) : x0 - 2;
      const b = hipped ? Math.round(rx1 + f * (x1 + 2 - rx1)) : rx1 + Math.round(f * 2);
      for (let x = a; x <= b; x++) {
        const end = hipped && (x < rx0 || x > rx1);
        const t = end ? (x < rx0 ? 0.1 : 0.9) : f < 0.2 ? 0.1 : 0.5;
        p.set(x, y, y === eaveY ? DD : roofAt(roof, x, y, t));
      }
      if (!hipped) {
        // the gable end: a triangle of wall widening down to the eave, under a dark barge board
        const g1 = Math.min(x1 + 1, b + Math.round(f * (x1 + 1 - b)) + Math.round(f * 3));
        for (let x = b + 1; x <= g1; x++) p.set(x, y, wallAt(wall, x, y, 0.85));
        p.set(b + 1, y, DD);
      }
    }
    p.hline(rx0, rx1, ridgeY, DD);
    p.rect(Math.round(W / 2) - 1, ridgeY + 1, 2, 1, hex('#3a2a1a')); // smoke hole
  }
  p.outline(COL.outline);
  return p;
}

const MOSS = hex('#6f8a3e'), MOSS2 = hex('#58702f'), FLOOR = hex('#5a5236'), FLOOR2 = hex('#4a4430');

/**
 * A house whose roof has fallen in: the walls stand roofless and broken, highest at the corners,
 * grass on the floor inside. `h` is how much stands (1 just fallen … 0 almost gone): stone and brick
 * ruins (src/sim/people.ts `durable`) stand for centuries, daub and turf slump in a few years.
 */
export function ruinArt(style: number, long: boolean, variant: number, h: number): Painter {
  const plan = style & 3, wall = (style >> 2) & 7;
  const rect = plan === 1 || long;
  const W = long ? 48 : rect ? 30 : plan === 2 ? 36 : 30, H = 30;
  const p = new Painter(W, H);
  const seed = variant * 7 + 3;
  const full = Math.max(2, Math.round((rect ? 9 : 10) * Math.max(0.15, Math.min(1, h))));
  // how high the wall stands at column x (jagged; low at breaches and the old door)
  const height = (x: number, k: number) => {
    const r = hash2(x >> 1, k, seed);
    if (r < 0.12) return 0; // a breach
    return Math.max(1, Math.round(full * (0.45 + 0.55 * hash2(x >> 2, k + 5, seed))));
  };
  const shade = (t: number) => (t < 0.3 ? 0.1 : t < 0.7 ? 0.5 : 0.9);
  if (rect) {
    const x0 = 3 + (variant & 1), x1 = W - 4, back = 17, front = 26;
    // the floor, grassed over
    for (let y = back; y <= front; y++) for (let x = x0; x <= x1; x++) p.set(x, y, hash2(x, y, seed + 1) < 0.3 ? MOSS2 : hash2(x, y, seed + 2) < 0.5 ? FLOOR : FLOOR2);
    // the back wall (its inner face, in shade) and the two end walls
    for (let x = x0; x <= x1; x++) { const hh = height(x, 1); for (let y = back - hh; y <= back; y++) p.set(x, y, wallAt(wall, x, y, 0.95)); }
    for (const [ex, t] of [[x0, 0.05], [x1, 0.95]] as const) for (let y = back; y <= front; y++) { const hh = Math.max(height(ex, 2 + y), Math.round(full * 0.8)); for (let k = 0; k < hh; k++) p.set(ex, y - k, wallAt(wall, ex, y - k, t)); }
    // the front wall, lower than it stood, the doorway a gap
    const door = Math.round(W / 2) - 1;
    for (let x = x0; x <= x1; x++) {
      if (x >= door && x <= door + 2) continue;
      const hh = Math.max(1, Math.round(height(x, 3) * 0.6));
      for (let y = front - hh; y <= front + 1; y++) p.set(x, y, wallAt(wall, x, y, (x - x0) / (x1 - x0)));
    }
  } else {
    const cx = Math.floor(W / 2), rx = plan === 2 ? 15 : 12, cy = 21, ry = 5;
    // the floor inside the ring
    p.ellipse(cx, cy, rx - 1, ry, FLOOR);
    for (let y = cy - ry; y <= cy + ry; y++) for (let x = cx - rx; x <= cx + rx; x++) if (p.alpha(x, y) && hash2(x, y, seed + 1) < 0.35) p.set(x, y, MOSS2);
    // the ring of wall: the far half shows its inner face, the near half its outer
    for (let x = cx - rx; x <= cx + rx; x++) {
      const dx = (x - cx) / rx, off = Math.round(Math.sqrt(Math.max(0, 1 - dx * dx)) * ry);
      const t = (x - (cx - rx)) / (2 * rx);
      const hb = height(x, 1);
      for (let y = cy - off - hb; y <= cy - off; y++) p.set(x, y, wallAt(wall, x, y, 0.95));
      if (Math.abs(x - cx) <= 2) continue; // the doorway
      const hf = Math.max(1, Math.round(height(x, 3) * 0.6));
      for (let y = cy + off - hf; y <= cy + off + 1; y++) p.set(x, y, wallAt(wall, x, y, shade(t) * 0.8));
    }
  }
  // fallen stones and grass along the foot of the walls
  for (let k = 0; k < 7; k++) {
    const x = 2 + Math.floor(hash2(k, 11, seed) * (W - 4)), y = 25 + Math.floor(hash2(k, 12, seed) * 4);
    if (y < H) p.set(x, y, hash2(k, 13, seed) < 0.5 ? wallAt(wall, x, y, 0.5) : MOSS);
  }
  p.outline(COL.outline);
  return p;
}

/**
 * The stone buildings of a fallen town (temple, castle, market, smithy, well…): a broken stone
 * footprint, a few columns or wall stubs still standing, rubble and grass. `w` is its width in px.
 */
export function ruinBlock(w: number, columns: boolean, variant: number): Painter {
  const H = 30, p = new Painter(w, H);
  const [L, M, D] = WALLS[2];
  const x0 = 2, x1 = w - 3, back = 17, front = 26;
  // the paved floor, cracked and grassing over
  for (let y = back; y <= front; y++) for (let x = x0; x <= x1; x++) {
    const joint = (y - back) % 3 === 0 || (x + ((y - back) / 3 | 0) * 2) % 5 === 0;
    p.set(x, y, hash2(x >> 1, y >> 1, variant + 1) < 0.28 ? (hash2(x, y, variant) < 0.5 ? MOSS2 : MOSS) : joint ? D : M);
  }
  // the near edge: one low course, broken
  for (let x = x0; x <= x1; x++) if (hash2(x >> 1, 1, variant + 2) > 0.2) { p.set(x, front, L); p.set(x, front + 1, D); }
  if (columns) {
    // a row of columns along the back, some fallen to stumps; whole ones keep their capital
    const n = Math.max(2, Math.floor((x1 - x0) / 7));
    for (let k = 0; k < n; k++) {
      const x = x0 + 1 + Math.round((k * (x1 - x0 - 4)) / Math.max(1, n - 1));
      const r = hash2(k, 7, variant);
      const top = r < 0.25 ? back - 2 : r < 0.6 ? back - 6 - Math.round(hash2(k, 8, variant) * 4) : 2;
      for (let y = top; y <= back; y++) { p.set(x, y, L); p.set(x + 1, y, M); p.set(x + 2, y, D); }
      if (top <= 2) { p.hline(x - 1, x + 3, top, L); p.hline(x - 1, x + 3, top + 1, D); }
      else p.set(x + 1, top, D); // a broken top
    }
  } else {
    // stubs of the old walls: the back wall standing to different heights, the ends higher
    for (let x = x0; x <= x1; x++) {
      const end = x - x0 < 3 || x1 - x < 3;
      const hh = hash2(x >> 2, 3, variant) < 0.2 ? 1 : Math.round((end ? 10 : 3) + hash2(x >> 1, 4, variant) * (end ? 4 : 7));
      for (let y = back - hh; y <= back; y++) p.set(x, y, (y + (x >> 2)) % 3 === 0 ? D : x - x0 < 3 ? L : M);
    }
  }
  // fallen blocks in the grass in front
  for (let k = 0; k < 5; k++) { const x = x0 + Math.floor(hash2(k, 9, variant) * (x1 - x0)); p.set(x, front + 3, hash2(k, 10, variant) < 0.6 ? M : MOSS); p.set(x + 1, front + 3, D); }
  p.outline(COL.outline);
  return p;
}
