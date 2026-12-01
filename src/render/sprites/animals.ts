// Animal sprites, drawn in code from a body plan per species (side view, facing right;
// left-facing is a mirrored sprite). One generator covers every quadruped: torso, four legs
// (far pair darker), neck, head, snout, ears, tail, horns/antlers, mane, hump, coat pattern.
// Tortoise and crocodile have their own shapes.
//
// Frames: stand, step A, step B (walk/run cycle = stand, A, stand, B), eat (head down),
// sleep (lying, eyes shut). Variants: male / female (antlers, manes), young (smaller,
// plain, fawn spots on deer).
//
// Light from the top-left, 1 px dark outline, soft ground shadow — like the people.

import { Texture } from 'pixi.js';
import { hash2 } from '../../sim/rng';

type Ears = 'long' | 'pointed' | 'round' | 'tufted' | 'none';
type Tail = 'puff' | 'short' | 'long' | 'bushy' | 'thin' | 'tufted' | 'thick' | 'curl' | 'none';
type Horns = 'antlers' | 'palmate' | 'curved' | 'straight' | 'hooks' | 'none';
type Pattern = 'spots' | 'rosettes' | 'sideStripe' | 'saddle' | 'none';

interface Plan {
  /** torso length/height, leg length (px) */
  body: [number, number];
  leg: number;
  legW?: number;
  /** neck reach (forward, up) from the shoulder to the head centre */
  neck: [number, number];
  head: [number, number];
  snout: number;
  ears: Ears;
  earLen?: number;
  tail: Tail;
  tailLen?: number;
  horns?: Horns;
  hornLen?: number;
  /** antlers/horns on both sexes */
  hornsBoth?: boolean;
  mane?: 'lion' | 'horse' | 'bristle' | 'ruff';
  hump?: boolean;
  beard?: boolean;
  tusks?: boolean;
  pattern?: Pattern;
  colors: { dark: string; base: string; light: string; belly?: string; accent?: string; pattern?: string; mane?: string; nose?: string; tip?: string; face?: string };
  special?: 'tortoise' | 'crocodile';
}

const PLANS: Record<string, Plan> = {
  rabbit: { body: [5, 4], leg: 1, neck: [1, 1], head: [3, 3], snout: 0, ears: 'long', earLen: 4, tail: 'puff', colors: { dark: '#6e5a48', base: '#94806a', light: '#b8a48c', belly: '#d8ccbc', tip: '#f0ece4' } },
  hare: { body: [6, 4], leg: 2, neck: [1, 1], head: [3, 3], snout: 0, ears: 'long', earLen: 5, tail: 'puff', colors: { dark: '#7a6c5c', base: '#a29482', light: '#c4b8a6', belly: '#e4dcd0', tip: '#f4f2ee', accent: '#2a2420' } },
  marmot: { body: [6, 4], leg: 1, neck: [1, 0], head: [3, 3], snout: 0, ears: 'round', tail: 'short', tailLen: 2, colors: { dark: '#7a5a34', base: '#a07a48', light: '#c49c64', belly: '#c8aa7c', nose: '#4a3a2a' } },
  tortoise: { body: [8, 4], leg: 1, neck: [1, 0], head: [2, 2], snout: 0, ears: 'none', tail: 'none', special: 'tortoise', colors: { dark: '#5a4a2a', base: '#7e6a3a', light: '#a8925a', accent: '#c8b47a', belly: '#8a8a5a' } },
  capybara: { body: [8, 5], leg: 2, neck: [1, 1], head: [4, 3], snout: 1, ears: 'round', tail: 'none', colors: { dark: '#6a4a30', base: '#8e6640', light: '#ae8458', belly: '#9a7650', nose: '#3a2a1e' } },
  deer: { body: [8, 4], leg: 4, neck: [2, 3], head: [4, 3], snout: 1, ears: 'pointed', tail: 'short', tailLen: 1, horns: 'antlers', hornLen: 5, colors: { dark: '#7a4a2a', base: '#a86a3e', light: '#c88c5a', belly: '#e0c8a8', accent: '#d8c4a0', tip: '#f0e8dc', nose: '#2a1e18' } },
  elk: { body: [10, 6], leg: 5, neck: [2, 2], head: [5, 3], snout: 2, ears: 'pointed', tail: 'short', tailLen: 1, horns: 'palmate', hornLen: 4, beard: true, colors: { dark: '#3e2a1e', base: '#5e4230', light: '#7e5a40', belly: '#4a3424', accent: '#c8b48c', nose: '#2a1e18' } },
  reindeer: { body: [9, 5], leg: 4, neck: [2, 2], head: [4, 3], snout: 1, ears: 'pointed', tail: 'short', tailLen: 1, horns: 'antlers', hornLen: 5, hornsBoth: true, mane: 'ruff', colors: { dark: '#5e544a', base: '#847a6c', light: '#a89e90', belly: '#e8e2d8', mane: '#ece6dc', accent: '#c8b48c', nose: '#2a2420' } },
  bison: { body: [11, 6], leg: 3, legW: 2, neck: [2, 0], head: [4, 4], snout: 1, ears: 'none', tail: 'tufted', tailLen: 3, horns: 'hooks', hornLen: 2, hornsBoth: true, hump: true, beard: true, colors: { dark: '#3a2618', base: '#5a3e28', light: '#7a5634', belly: '#4a3220', mane: '#2e1e14', accent: '#d8ccb4', nose: '#1e1410' } },
  horse: { body: [10, 5], leg: 5, neck: [3, 3], head: [5, 3], snout: 1, ears: 'pointed', tail: 'long', tailLen: 6, mane: 'horse', colors: { dark: '#6a4028', base: '#8e5a36', light: '#ae764a', belly: '#9a6640', mane: '#2a1e18', nose: '#3a2a20' } },
  antelope: { body: [8, 4], leg: 4, neck: [2, 3], head: [4, 2], snout: 1, ears: 'pointed', tail: 'short', tailLen: 2, horns: 'straight', hornLen: 5, hornsBoth: true, pattern: 'sideStripe', colors: { dark: '#5a4232', base: '#c48c4c', light: '#dcaa6a', belly: '#f0e8d8', pattern: '#3a2a1e', accent: '#8a7a64', nose: '#2a2018' } },
  goat: { body: [8, 5], leg: 3, neck: [2, 2], head: [3, 3], snout: 1, ears: 'pointed', tail: 'short', tailLen: 1, horns: 'curved', hornLen: 3, hornsBoth: true, beard: true, colors: { dark: '#b4aea0', base: '#dcd8ce', light: '#f4f2ec', belly: '#c8c4b8', accent: '#3a3632', nose: '#5a5450' } },
  tapir: { body: [10, 5], leg: 3, legW: 2, neck: [1, 0], head: [4, 3], snout: 2, ears: 'round', tail: 'none', pattern: 'saddle', colors: { dark: '#1e1e22', base: '#2e2e34', light: '#46464e', belly: '#2a2a30', pattern: '#e8e6e0', nose: '#141416' } },
  boar: { body: [9, 5], leg: 2, legW: 2, neck: [1, 0], head: [4, 4], snout: 2, ears: 'pointed', tail: 'thin', tailLen: 2, tusks: true, mane: 'bristle', colors: { dark: '#3e342c', base: '#5a4c40', light: '#766656', belly: '#4a3e34', mane: '#2a221c', accent: '#ece4d4', nose: '#2a221e' } },
  monkey: { body: [6, 4], leg: 3, neck: [1, 2], head: [3, 3], snout: 0, ears: 'round', tail: 'curl', tailLen: 6, colors: { dark: '#5a3e26', base: '#7e5836', light: '#9e744a', belly: '#b89870', face: '#e0c4a0', nose: '#3a2a1e' } },
  bear: { body: [11, 7], leg: 3, legW: 2, neck: [1, 1], head: [4, 4], snout: 1, ears: 'round', tail: 'none', hump: true, colors: { dark: '#4a3020', base: '#6a4630', light: '#8a6040', belly: '#5a3c28', nose: '#1e1410' } },
  fox: { body: [7, 3], leg: 2, neck: [2, 1], head: [3, 3], snout: 2, ears: 'pointed', tail: 'bushy', tailLen: 5, colors: { dark: '#a04a1a', base: '#d06a26', light: '#e88a40', belly: '#f4ece0', tip: '#f8f4ee', nose: '#2a1a14' } },
  lynx: { body: [7, 4], leg: 3, neck: [1, 1], head: [3, 3], snout: 1, ears: 'tufted', tail: 'short', tailLen: 1, pattern: 'spots', colors: { dark: '#8a7a5e', base: '#b0a07e', light: '#cabc9a', belly: '#e4dccc', pattern: '#6a5a44', accent: '#2a2420', nose: '#4a3a30' } },
  wolf: { body: [9, 4], leg: 3, neck: [2, 1], head: [4, 3], snout: 2, ears: 'pointed', tail: 'bushy', tailLen: 4, colors: { dark: '#5a5a5c', base: '#828284', light: '#a8a8a8', belly: '#d0ccc4', tip: '#3a3a3c', nose: '#1e1e20' } },
  lion: { body: [11, 5], leg: 3, legW: 2, neck: [1, 1], head: [4, 4], snout: 1, ears: 'round', tail: 'tufted', tailLen: 5, mane: 'lion', colors: { dark: '#a07a40', base: '#c89a56', light: '#e0b878', belly: '#e8d0a0', mane: '#6a4220', tip: '#4a2e18', nose: '#5a3a28' } },
  jaguar: { body: [10, 4], leg: 3, neck: [1, 1], head: [4, 3], snout: 1, ears: 'round', tail: 'thin', tailLen: 5, pattern: 'rosettes', colors: { dark: '#b0782a', base: '#d89a3a', light: '#eab85a', belly: '#f2e4c4', pattern: '#2a1e14', nose: '#4a2e1e' } },
  snowleopard: { body: [10, 4], leg: 3, neck: [1, 1], head: [3, 3], snout: 1, ears: 'round', tail: 'thick', tailLen: 7, pattern: 'rosettes', colors: { dark: '#a8a8a0', base: '#cccac2', light: '#e8e6e0', belly: '#f4f2ee', pattern: '#5a5a5a', nose: '#6a5a5a' } },
  crocodile: { body: [10, 3], leg: 1, neck: [1, 0], head: [6, 2], snout: 0, ears: 'none', tail: 'thick', tailLen: 8, special: 'crocodile', colors: { dark: '#3a4a2a', base: '#526238', light: '#6e7e4a', belly: '#9a9a6a', accent: '#2a3420', nose: '#2a3020' } },
};

export type Pose = 'stand' | 'stepA' | 'stepB' | 'eat' | 'sleep';
export const POSES: Pose[] = ['stand', 'stepA', 'stepB', 'eat', 'sleep'];

// pixel codes
const E = 0, O = 1, D = 2, B = 3, L = 4, W = 5, A = 6, Y = 7, N = 8, P = 9, S = 10, T = 11, M = 12, F = 13;
const SIZE = 48, GROUND = 40, X0 = 12;

class Canvas {
  c = new Uint8Array(SIZE * SIZE);
  set(x: number, y: number, v: number) {
    x = Math.round(x); y = Math.round(y);
    if (x >= 0 && y >= 0 && x < SIZE && y < SIZE) this.c[y * SIZE + x] = v;
  }
  get(x: number, y: number) { return x >= 0 && y >= 0 && x < SIZE && y < SIZE ? this.c[y * SIZE + x] : E; }
  ellipse(cx: number, cy: number, rx: number, ry: number, fn: (nx: number, ny: number, x: number, y: number) => number) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const nx = (x + 0.5 - cx - 0.5) / (rx + 0.25), ny = (y + 0.5 - cy - 0.5) / (ry + 0.25);
        if (nx * nx + ny * ny <= 1) { const v = fn(nx, ny, x, y); if (v) this.set(x, y, v); }
      }
    }
  }
  line(x0: number, y0: number, x1: number, y1: number, v: number, w = 1) {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2));
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n, y = y0 + ((y1 - y0) * i) / n;
      for (let k = 0; k < w; k++) this.set(Math.floor(x) + (w > 1 ? k - ((w - 1) >> 1) : 0), Math.floor(y), v);
    }
  }
}

/** Fur shading: light top-left, darker underside, belly colour low. */
const fur = (hasBelly: boolean) => (nx: number, ny: number) =>
  ny > 0.5 ? (hasBelly ? W : D) : ny < -0.35 || (nx < -0.4 && ny < 0.1) ? L : ny > 0.25 ? D : B;

function drawQuadruped(cv: Canvas, p: Plan, pose: Pose, male: boolean, young: boolean) {
  const [BL, BH] = p.body;
  const legLen = pose === 'sleep' ? 0 : p.leg;
  const lw = p.legW ?? 1;
  const tb = GROUND - legLen; // torso bottom row
  const cyT = tb - BH / 2 + 0.5; // torso centre
  const cxT = X0 + BL / 2;
  const tx0 = X0, tx1 = X0 + BL - 1;
  const belly = !!p.colors.belly;

  // legs: far pair first (darker), then near pair
  if (legLen > 0) {
    const fx = tx1 - Math.max(1, Math.round(BL * 0.15)), bx = tx0 + Math.max(1, Math.round(BL * 0.15));
    const sw = pose === 'stepA' ? 1.5 : pose === 'stepB' ? -1.5 : 0;
    const leg = (x: number, swing: number, far: boolean) => {
      const hipY = tb - 1;
      cv.line(x, hipY, x + swing, GROUND, far ? D : B, lw);
      cv.set(x + swing, GROUND, N);
      if (lw > 1) cv.set(x + swing - 1, GROUND, N);
    };
    leg(fx + 1, -sw, true); leg(bx + 1, sw, true);
    leg(fx, sw, false); leg(bx, -sw, false);
  }

  // tail (behind the torso)
  const tl = p.tailLen ?? 2;
  const tyy = cyT - BH * 0.25, txx = tx0;
  switch (p.tail) {
    case 'puff': cv.ellipse(txx - 0.5, tyy - 0.5, 1, 1, () => T); break;
    case 'short': cv.line(txx, tyy, txx - tl, tyy + tl * 0.6, p.colors.tip ? T : D); break;
    case 'long': cv.line(txx, tyy, txx - 1, tyy + 2, M, 2); cv.line(txx - 1, tyy + 2, txx - 2, tyy + tl, M, 2); break;
    case 'bushy':
      cv.line(txx, tyy, txx - tl * 0.8, tyy + tl * 0.7, B, 2);
      cv.line(txx - 1, tyy + 1, txx - tl * 0.8, tyy + tl * 0.7 + 1, D, 1);
      cv.set(txx - tl * 0.8 - 1, tyy + tl * 0.7 + 1, T);
      break;
    case 'thin': cv.line(txx, tyy, txx - 2, tyy + 2, D); cv.line(txx - 2, tyy + 2, txx - tl, tyy + 1, D); break;
    case 'tufted': cv.line(txx, tyy, txx - 1, tyy + tl, D); cv.set(txx - 1, tyy + tl + 1, T); cv.set(txx - 2, tyy + tl, T); break;
    case 'thick': cv.line(txx, tyy, txx - tl * 0.6, tyy + 2, B, 2); cv.line(txx - tl * 0.6, tyy + 2, txx - tl, tyy - 1, B, 2); break;
    case 'curl':
      cv.line(txx, tyy, txx - 2, tyy - 2, D); cv.line(txx - 2, tyy - 2, txx - 3, tyy - tl, D);
      cv.set(txx - 2, tyy - tl - 1, D); cv.set(txx - 1, tyy - tl, D);
      break;
  }

  // torso (+ hump)
  cv.ellipse(cxT - 0.5, cyT - 0.5, BL / 2, BH / 2, fur(belly));
  if (p.hump) cv.ellipse(tx1 - BL * 0.3, cyT - BH * 0.45, BL * 0.25, BH * 0.4, (_nx, ny) => (ny < -0.2 ? L : B));
  // coat pattern
  if (p.pattern && !(young && p.pattern === 'sideStripe')) {
    for (let y = Math.floor(cyT - BH / 2); y <= Math.ceil(cyT + BH / 2); y++) {
      for (let x = tx0; x <= tx1; x++) {
        const v = cv.get(x, y);
        if (v !== B && v !== L && v !== D) continue;
        const h = hash2(x, y, 77);
        if (p.pattern === 'spots' && h < 0.22) cv.set(x, y, P);
        if (p.pattern === 'rosettes' && (x + (y & 1)) % 3 === 0 && h < 0.7) cv.set(x, y, P);
        if (p.pattern === 'sideStripe' && y === Math.round(cyT + BH * 0.15)) cv.set(x, y, P);
        if (p.pattern === 'saddle' && x > tx0 + BL * 0.25 && x < tx0 + BL * 0.65) cv.set(x, y, P);
      }
    }
  }
  if (young && p.horns === 'antlers' && !p.hornsBoth) { // fawn spots
    for (let x = tx0 + 1; x < tx1; x += 2) cv.set(x, Math.round(cyT - BH * 0.15) + ((x >> 1) & 1), T);
  }
  // mane on the back (bristle) / ruff
  if (p.mane === 'bristle') cv.line(tx0 + 1, cyT - BH / 2, tx1, cyT - BH / 2 - 0.5, M);

  // head position
  const [HL, HH] = p.head;
  let hx: number, hy: number;
  if (pose === 'eat') { hx = tx1 + p.neck[0] + HL / 2 - 0.5; hy = GROUND - HH / 2 + 0.5; }
  else if (pose === 'sleep') { hx = tx1 + HL / 2; hy = GROUND - HH / 2 + 0.5; }
  else { hx = tx1 + p.neck[0] + HL / 2 - 1; hy = cyT - BH / 2 - p.neck[1] + HH / 2 - 0.5; }
  // neck
  if (pose !== 'sleep' && (p.neck[0] > 1 || p.neck[1] > 1 || pose === 'eat')) {
    const nw = Math.max(2, Math.min(HH, BH - 1));
    cv.line(tx1 - 1, cyT - BH * 0.2, hx - HL * 0.3, hy, B, nw);
    cv.line(tx1 - 1, cyT - BH * 0.35, hx - HL * 0.35, hy - HH * 0.3, L, 1);
    if (p.mane === 'horse') cv.line(tx1 - 2, cyT - BH / 2, hx - HL * 0.4, hy - HH / 2, M, 1);
    if (p.mane === 'ruff') cv.line(tx1 - 1, cyT + 0.5, hx - 0.5, hy + HH / 2, M, 2);
  }
  // lion mane behind the head
  if (p.mane === 'lion' && male && !young) cv.ellipse(hx - 1.2, hy - 0.5, HL / 2 + 1.5, HH / 2 + 1.5, () => M);
  // head
  cv.ellipse(hx - 0.5, hy - 0.5, HL / 2, HH / 2, fur(false));
  if (p.colors.face) cv.ellipse(hx + HL * 0.15, hy, Math.max(1, HL * 0.3), Math.max(1, HH * 0.3), () => F);
  // snout
  if (p.snout > 0) {
    const sy0 = Math.round(hy), sh = Math.max(1, Math.round(HH * 0.5));
    for (let k = 0; k < p.snout; k++) for (let r = 0; r < sh; r++) cv.set(hx + HL / 2 + k, sy0 + r - (sh > 1 ? 0 : 0), r === sh - 1 ? D : B);
    cv.set(hx + HL / 2 + p.snout - 1, sy0, N);
  } else cv.set(hx + HL / 2, hy, N);
  if (p.tusks) cv.set(hx + HL / 2, hy + 1, A);
  if (p.beard) { cv.set(hx, hy + HH / 2 + 0.5, M); cv.set(hx - 1, hy + HH / 2 + 0.5, M); }
  // eye
  if (pose === 'sleep') cv.set(hx + 0.5, hy - 0.5, D);
  else cv.set(hx + Math.max(0.5, HL * 0.15), hy - Math.max(0.5, HH * 0.2), Y);
  // ears
  const ex = hx - HL * 0.25, ey = hy - HH / 2;
  const el = p.earLen ?? 2;
  if (pose !== 'sleep' || p.ears === 'long') {
    switch (p.ears) {
      case 'long': {
        const lie = pose === 'sleep' ? 1 : 0;
        if (lie) cv.line(ex, ey, ex - el, ey + 0.5, B, 1);
        else { cv.line(ex - 1, ey, ex - 1.5, ey - el, B, 1); cv.line(ex, ey, ex - 0.5, ey - el + 0.5, L, 1); if (p.colors.accent) cv.set(ex - 1.5, ey - el, A); }
        break;
      }
      case 'pointed': cv.set(ex, ey - 0.5, B); cv.set(ex - 1, ey - 0.5, D); cv.set(ex - 0.5, ey - 1.5, D); break;
      case 'tufted': cv.set(ex, ey - 0.5, B); cv.set(ex - 1, ey - 0.5, D); cv.set(ex - 0.5, ey - 1.5, D); cv.set(ex - 0.5, ey - 2.5, A); break;
      case 'round': cv.set(ex - 0.5, ey - 0.5, D); break;
    }
  }
  // horns / antlers
  const horned = p.horns && p.horns !== 'none' && !young && (male || p.hornsBoth);
  if (horned && pose !== 'sleep') {
    const hl = p.hornLen ?? 3, bx = hx - HL * 0.1, by = hy - HH / 2;
    switch (p.horns) {
      case 'antlers':
        cv.line(bx, by, bx - 1.5, by - hl, A);
        cv.set(bx - 0.5, by - hl * 0.45, A); cv.set(bx + 0.5, by - hl * 0.5, A);
        cv.set(bx - 0.5, by - hl * 0.8, A); cv.set(bx + 0.5, by - hl * 0.85, A);
        cv.line(bx - 1, by, bx - 3, by - hl + 1, A);
        break;
      case 'palmate':
        cv.line(bx, by, bx - 1, by - 1, A);
        for (let k = 0; k < 4; k++) cv.line(bx - 3 + k, by - 1.5, bx - 3.5 + k, by - hl, A);
        break;
      case 'curved': cv.line(bx, by, bx - 1, by - hl + 1, A); cv.set(bx - 2, by - hl + 1, A); cv.set(bx - 2.5, by - hl + 2, A); break;
      case 'straight': for (let k = 0; k < hl; k++) cv.set(bx - (k * 1.5) / hl, by - 0.5 - k, k % 2 ? A : D); break;
      case 'hooks': cv.set(bx, by - 0.5, A); cv.set(bx - 0.5, by - 1.5, A); cv.set(bx + 1, by - 1, A); break;
    }
  }
}

function drawTortoise(cv: Canvas, p: Plan, pose: Pose) {
  const [BL, BH] = p.body;
  const legs = pose !== 'sleep';
  const base = GROUND - (legs ? 1 : 0);
  const cx = X0 + BL / 2;
  if (legs) {
    const sw = pose === 'stepA' ? 1 : pose === 'stepB' ? -1 : 0;
    for (const [x, s] of [[X0 + 1, sw], [X0 + BL - 2, -sw]] as const) { cv.set(x + s, GROUND, D); cv.set(x, GROUND - 1, D); }
  }
  // dome: upper half ellipse
  cv.ellipse(cx - 0.5, base, BL / 2, BH, (nx, ny, x, y) => {
    if (ny > 0) return 0;
    if (ny > -0.2) return D; // rim
    const plate = (x + y) % 3 === 0 || (x - y) % 4 === 0;
    return plate ? A : ny < -0.7 || nx < -0.4 ? L : B;
  });
  if (pose !== 'sleep') {
    const hx = X0 + BL + (pose === 'eat' ? 0 : 0), hy = pose === 'eat' ? GROUND : base - 1;
    cv.set(hx, hy, W); cv.set(hx + 1, hy, W); cv.set(hx + 1, hy - 1, W); cv.set(hx + 1, hy - 1, Y);
  }
}

function drawCrocodile(cv: Canvas, p: Plan, pose: Pose) {
  const [BL, BH] = p.body;
  const tl = p.tailLen ?? 8, HL = p.head[0];
  const base = GROUND - (pose === 'sleep' ? 0 : 1);
  const tx0 = X0, cy = base - BH / 2 + 0.5;
  // tail tapering to the left with a ridged top
  for (let k = 0; k < tl; k++) {
    const x = tx0 - k, th = Math.max(1, Math.round(BH * (1 - k / tl)));
    for (let r = 0; r < th; r++) cv.set(x, base - r, r === th - 1 ? (k % 2 ? A : L) : B);
  }
  // legs splayed
  if (pose !== 'sleep') {
    const sw = pose === 'stepA' ? 1 : pose === 'stepB' ? -1 : 0;
    for (const [x, s] of [[tx0 + 1, sw], [tx0 + BL - 2, -sw]] as const) { cv.set(x + s, GROUND, D); cv.set(x + s + 1, GROUND, D); }
  }
  // body
  cv.ellipse(tx0 + BL / 2 - 0.5, cy - 0.5, BL / 2, BH / 2, (_nx, ny, x) => (ny > 0.4 ? W : ny < -0.3 ? ((x & 1) ? A : L) : B));
  // long flat head and snout
  const hx0 = tx0 + BL - 1, hy = base - 1;
  for (let k = 0; k < HL; k++) {
    cv.set(hx0 + k, hy, k > HL - 2 ? N : B);
    cv.set(hx0 + k, hy - 1, k < 2 ? L : k === HL - 1 ? E : B);
  }
  cv.set(hx0 + 1, hy - 2, pose === 'sleep' ? D : Y); // eye bump
  if (pose === 'eat') { cv.set(hx0 + HL - 1, hy - 2, B); cv.set(hx0 + HL - 2, hy - 2, W); } // jaws open
}

function outline(cv: Canvas) {
  const src = cv.c.slice();
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    if (src[y * SIZE + x] !== E) continue;
    const solid = (xx: number, yy: number) => xx >= 0 && yy >= 0 && xx < SIZE && yy < SIZE && src[yy * SIZE + xx] !== E && src[yy * SIZE + xx] !== S;
    if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) cv.c[y * SIZE + x] = O;
  }
}

function shadow(cv: Canvas, p: Plan) {
  const w = p.special === 'crocodile' ? p.body[0] + 4 : p.body[0];
  for (let x = Math.floor(X0 + p.body[0] / 2 - w / 2); x <= X0 + p.body[0] / 2 + w / 2; x++) {
    const y = GROUND + 1;
    if (cv.get(x, y) === E) cv.set(x, y, S);
  }
}

const hex = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

export interface AnimalFrames {
  frames: Record<Pose, Texture>;
  /** sprite anchor: x of the body centre and the ground row, in the cropped frame (px) */
  ax: number;
  ay: number;
  w: number;
  h: number;
}

const cache = new Map<string, AnimalFrames>();

/** Frames for a species (by key), sex and age. Cached. */
export function animalFrames(key: string, male: boolean, young: boolean): AnimalFrames {
  const id = `${key}:${male ? 'm' : 'f'}:${young ? 'y' : 'a'}`;
  const hit = cache.get(id);
  if (hit) return hit;
  let p = PLANS[key];
  if (young) { // smaller and plainer
    const sc = (v: number) => Math.max(1, Math.round(v * 0.7));
    p = { ...p, body: [sc(p.body[0]), sc(p.body[1])], leg: sc(p.leg), neck: [sc(p.neck[0]), sc(p.neck[1])], head: [Math.max(2, sc(p.head[0])), Math.max(2, sc(p.head[1]))], snout: Math.max(0, p.snout - 1), tailLen: p.tailLen ? sc(p.tailLen) : undefined, legW: 1, hump: false, beard: false, tusks: false, mane: p.mane === 'bristle' ? undefined : p.mane };
  }
  const canvases = POSES.map((pose) => {
    const cv = new Canvas();
    if (p.special === 'tortoise') drawTortoise(cv, p, pose);
    else if (p.special === 'crocodile') drawCrocodile(cv, p, pose);
    else drawQuadruped(cv, p, pose, male, young);
    shadow(cv, p);
    outline(cv);
    return cv;
  });
  // common crop box across all poses so frames line up
  let minX = SIZE, minY = SIZE, maxX = 0, maxY = 0;
  for (const cv of canvases) for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    if (cv.c[y * SIZE + x] === E) continue;
    minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
  }
  const w = maxX - minX + 1, h = maxY - minY + 1;
  const col = p.colors;
  const pal: Record<number, [number, number, number, number]> = {
    [O]: [43, 29, 22, 255], [D]: [...hex(col.dark), 255], [B]: [...hex(col.base), 255], [L]: [...hex(col.light), 255],
    [W]: [...hex(col.belly ?? col.base), 255], [A]: [...hex(col.accent ?? col.light), 255], [Y]: [20, 14, 10, 255],
    [N]: [...hex(col.nose ?? col.dark), 255], [P]: [...hex(col.pattern ?? col.dark), 255], [S]: [0, 0, 0, 60],
    [T]: [...hex(col.tip ?? col.belly ?? col.light), 255], [M]: [...hex(col.mane ?? col.dark), 255], [F]: [...hex(col.face ?? col.light), 255],
  };
  const frames = {} as Record<Pose, Texture>;
  POSES.forEach((pose, k) => {
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(w, h);
    const cv = canvases[k];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const v = cv.c[(y + minY) * SIZE + x + minX];
      if (v === E) continue;
      const c = pal[v], o = (y * w + x) * 4;
      img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = c[3];
    }
    ctx.putImageData(img, 0, 0);
    const tex = Texture.from(canvas);
    tex.source.scaleMode = 'nearest';
    frames[pose] = tex;
  });
  const out = { frames, ax: X0 + p.body[0] / 2 - minX, ay: GROUND + 1 - minY, w, h };
  cache.set(id, out);
  return out;
}

export const ANIMAL_KEYS = Object.keys(PLANS);
