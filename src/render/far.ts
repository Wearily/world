// The far view: below the zoom where sprites are drawn (0.5), settlements and people would vanish
// into the overview map. Here they become simple shapes at world scale: each house a block in its
// roof colour, fields as patches, lit hearths glowing, people as dots in their band colour. Shapes
// grow a little as you zoom out further so a village still reads at the whole-island view.

import { Container, Graphics } from 'pixi.js';
import type { CampSnapshot, SocietySnapshot } from '../sim/protocol';
import { TILE } from './constants';
import { BAND_COLORS } from './sprites/tribesman';

/** what stands as a ruin when a home is left (stone and brick shells; see `durable` in people.ts) */
const RUINS = new Set(['house', 'longhouse', 'temple', 'castle', 'monastery', 'market', 'smithy', 'shrine', 'well', 'mill', 'harbour', 'kiln']);

const SHOW_BELOW = 0.5;
/** roof colours by roof material (culture.ts Roof), and the walls under them */
const ROOF = [0xb8954c, 0x6f7e3e, 0xbcae6a, 0xb08454, 0x6e6050];
const WALL = [0xc9ae82, 0x8a6238, 0x8e8980, 0xad9c58, 0xbf9260, 0x68723a];
const OUTLINE = 0x2a1e16;

export class FarLayer {
  readonly view = new Container();
  private built = new Graphics();
  private folk = new Graphics();
  private key = '';
  private camps: CampSnapshot[] = [];
  private scale = 1;

  constructor() {
    this.view.addChild(this.built, this.folk);
    this.view.visible = false;
  }

  setCamps(camps: CampSnapshot[]) {
    this.camps = camps;
    // rebuild only when something visible changed (a house finished, a field sown, a camp moved)
    let k = `${this.scale}|`;
    for (const c of camps) k += `${c.id}:${c.active ? 1 : 0}:${c.fire > 0 ? 1 : 0}:${c.structures.length}:${c.structures.reduce((a, t) => a + Math.round(t.progress * 3) + Math.round((t.grow ?? 0) * 3), 0)};`;
    if (k === this.key) return;
    this.key = k;
    this.drawBuilt();
  }

  private drawBuilt() {
    const g = this.built, k = this.scale;
    g.clear();
    for (const c of this.camps) {
      // fields and pens first (underneath)
      for (const t of c.structures) {
        const x = t.x * TILE, y = (t.y + 0.5) * TILE;
        if (t.kind === 'field') {
          const ripe = t.grow ?? 0;
          g.rect(x - 22, y - 14, 44, 28).fill(ripe > 0.6 ? 0xc8a850 : t.progress > 0 ? 0x7a9a48 : 0x8a6a48);
        } else if (t.kind === 'pen') {
          g.rect(x - 20, y - 10, 40, 20).stroke({ width: 3 * k, color: 0x6a4a2c });
        } else if ((t.kind === 'palisade' || t.kind === 'wall') && t.progress > 0.5) {
          g.circle(x, y, (t.radius ?? 6) * TILE).stroke({ width: (t.kind === 'wall' ? 5 : 3) * k, color: t.kind === 'wall' ? 0x8a857c : 0x5e4027 });
        } else if (t.kind === 'wall' && !c.active && t.progress >= 0.2) {
          g.circle(x, y, (t.radius ?? 6) * TILE).stroke({ width: 3 * k, color: 0x8a857c, alpha: 0.6 }); // a fallen town wall

        }
      }
      if (!c.active && !c.structures.some((t) => t.kind === 'house' || t.kind === 'longhouse' || t.kind === 'pithouse' || RUINS.has(t.kind))) continue;
      for (const t of c.structures) {
        const x = t.x * TILE, y = (t.y + 0.5) * TILE;
        if (t.progress < 0.5) {
          // ruins: roofless walls, an outline of grey stone
          if (!c.active && t.progress >= 0.2 && RUINS.has(t.kind)) {
            const big = t.kind === 'temple' || t.kind === 'castle' || t.kind === 'monastery' ? 2 : 1;
            const w = (t.kind === 'longhouse' ? 36 : t.kind === 'house' ? 22 : 12 * big) * k, h = (t.kind === 'house' || t.kind === 'longhouse' ? 10 : 12 * big) * k;
            g.rect(x - w / 2, y - h, w, h).stroke({ width: 3 * k, color: 0x8a857c });
          }
          continue;
        }
        if (t.kind === 'house' || t.kind === 'longhouse') {
          const st = t.style ?? 0, wall = (st >> 2) & 7, roof = (st >> 5) & 7;
          const w = (t.kind === 'longhouse' ? 36 : 22) * k, h = 16 * k;
          g.rect(x - w / 2, y - h, w, h).fill(c.active ? WALL[wall] : 0x7a7064).stroke({ width: 2, color: OUTLINE });
          g.rect(x - w / 2, y - h, w, h * 0.55).fill(c.active ? ROOF[roof] : 0x6a6056);
        } else if (t.kind === 'pithouse') {
          g.ellipse(x, y - 5 * k, 10 * k, 6 * k).fill(0x6f7a3a).stroke({ width: 2, color: OUTLINE });
        } else if (c.active && (t.kind === 'tent' || t.kind === 'leanto')) {
          g.poly([x - 7 * k, y, x + 7 * k, y, x, y - 11 * k]).fill(t.kind === 'tent' ? 0xb89a70 : 0x6a7a3a).stroke({ width: 2, color: OUTLINE });
        } else if (t.kind === 'granary' || t.kind === 'kiln' || t.kind === 'well' || t.kind === 'shrine' || t.kind === 'smithy' || t.kind === 'temple' || t.kind === 'market' || t.kind === 'mill' || t.kind === 'windmill' || t.kind === 'castle' || t.kind === 'monastery' || t.kind === 'harbour') {
          const col = t.kind === 'granary' ? 0xd0ae62 : t.kind === 'kiln' ? 0xa8603a : t.kind === 'well' ? 0x4a7ab0 : t.kind === 'shrine' || t.kind === 'temple' ? 0xe8e0cc : t.kind === 'market' ? 0xc0442c : t.kind === 'castle' ? 0x9a948a : t.kind === 'monastery' ? 0xd8d0bc : t.kind === 'harbour' ? 0x7a5230 : t.kind === 'mill' || t.kind === 'windmill' ? 0xe0d6c0 : 0x8a8a92;
          const big = t.kind === 'temple' || t.kind === 'castle' || t.kind === 'monastery' ? 2 : 1;
          g.rect(x - 6 * k * big, y - 12 * k * big, 12 * k * big, 12 * k * big).fill(col).stroke({ width: 2, color: OUTLINE });
        } else if (t.kind === 'hearth' && c.active && c.fire > 0) {
          g.circle(x, y - 2, 6 * k).fill(0xe8902a);
        }
      }
    }
  }

  /** People as dots in their band's colour (redrawn with every snapshot, only while visible). */
  setPeople(snap: SocietySnapshot) {
    if (!this.view.visible) return;
    const g = this.folk, r = 5 * this.scale;
    g.clear();
    for (let k = 0; k < snap.count; k++) {
      const [cr, cg, cb] = BAND_COLORS[(snap.band[k] & 7) % BAND_COLORS.length];
      g.circle(snap.x[k] * TILE, snap.y[k] * TILE - r, (snap.flags[k] & 2 ? 0.7 : 1) * r).fill((cr << 16) | (cg << 8) | cb);
    }
  }

  frame(zoom: number) {
    const on = zoom < SHOW_BELOW;
    this.view.visible = on;
    if (!on) return;
    // further out, shapes grow (a step at a time) so a village still reads
    const k = zoom < 0.1 ? 5 : zoom < 0.18 ? 3 : zoom < 0.3 ? 2 : 1;
    if (k !== this.scale) { this.scale = k; this.key = ''; this.setCamps(this.camps); }
  }
}
