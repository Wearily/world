// The band's camps on the map: hearth (a ring of stones, with fire and smoke when lit),
// windbreaks of piled branches, grass beds; structures being built show faint. Abandoned
// camps leave an ash ring. The trodden ground around a camp comes from terrain.setCleared.
// Art is drawn in code (painter.ts), lit from the top-left with the usual dark outline.

import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import type { CampSnapshot } from '../sim/protocol';
import { hash2 } from '../sim/rng';
import { TILE } from './constants';
import { COL, Painter, hex } from './sprites/painter';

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

function flame(frame: number): Painter {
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
    const key = camps.map((c) => `${c.id}:${c.active ? 1 : 0}:${c.fire > 0 ? 1 : 0}:${Math.round(groundR(c) * 4)}:${c.structures.map((t) => Math.round(t.progress * 4)).join('')}`).join('|');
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
      for (const st of c.structures) {
        const px = st.x * TILE, py = (st.y + 0.5) * TILE;
        if (st.kind === 'hearth') {
          const lit = c.active && c.fire > 0;
          add(art(`hearth:${lit}`, () => hearth(lit)), px, py, -1e6 + py, st.progress >= 1 ? 1 : 0.4 + st.progress * 0.6);
          if (lit) {
            // before the stones are laid the carried embers burn as a small fire on bare ground
            const f = add(art('flame:0', () => flame(0)), px, py - (st.progress >= 1 ? 3 : 1), py + 1);
            if (st.progress < 1) f.scale.set(0.6);
            this.flames.push({ s: f, seed: c.id });
          }
        } else if (!c.active) {
          continue; // beds and windbreaks rot away once the camp is left
        } else if (st.kind === 'windbreak') {
          const vertical = Math.abs(Math.cos(st.angle)) > Math.abs(Math.sin(st.angle));
          const built = Math.max(0.15, st.progress);
          add(art(`wb:${vertical}:${Math.round(built * 6)}`, () => windbreak(vertical, Math.round(built * 6) / 6)), px, py, py, st.progress >= 1 ? 1 : 0.7);
        } else if (st.kind === 'leanto' || st.kind === 'tent') {
          const t = st.kind === 'tent' ? art('tent', tent) : art('leanto', leanto);
          add(t, px, py + 6, py + 6, st.progress >= 1 ? 1 : 0.25 + st.progress * 0.6);
        } else {
          add(art('bed', bed), px, py, -1e6 + py, st.progress >= 1 ? 1 : 0.35 + st.progress * 0.5);
        }
      }
    }
    return ground;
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
