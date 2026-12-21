// Debug page (?buildings): every building by era on a 16 px tile grid (so the
// footprint sizes are visible), plus construction stages and farm growth.

import { Application, Container, Graphics, Sprite, Text } from 'pixi.js';
import { BUILDINGS, CONSTRUCTION_STAGES, type ConstructionStage } from '../sim/buildingTypes';
import { ERA_NAMES, type Era } from '../sim/roles';
import { TILE } from './constants';
import { FARM_STAGES, buildingTexture } from './sprites/buildings';
import { bakeTribesman } from './sprites/tribesman';
import { houseArt, ruinArt, ruinBlock } from './sprites/houses';

const S = 3; // display scale
const PAGE_W = 1400;

export function showBuildingSheet(app: Application) {
  const root = new Container();
  const bg = new Graphics();
  root.addChild(bg);
  app.stage.addChild(root);

  const text = (t: string, x: number, y: number, size = 13, fill = '#f4f1e8') => {
    const o = new Text({ text: t, style: { fill, fontFamily: 'monospace', fontSize: size } });
    o.position.set(x, y);
    root.addChild(o);
    return o;
  };

  let y = 16;
  text('BUILDINGS · drawn in code · grid = 1 tile (16 px) · shown at 3×', 20, y, 18);
  y += 30;
  text('A tribe member for scale is placed next to each era.', 20, y, 13, '#c9d6c0');
  y += 30;

  const person = bakeTribesman({ skin: 1, hair: 0, hairStyle: 'short', role: 'villager' });

  const place = (tex: ReturnType<typeof buildingTexture>, x: number, bottom: number) => {
    const s = new Sprite(tex);
    s.scale.set(S);
    s.anchor.set(0, 1);
    s.position.set(x, bottom);
    root.addChild(s);
  };

  const rowOf = (items: { tex: ReturnType<typeof buildingTexture>; label: string[] }[], title: string) => {
    text(title, 20, y, 15, '#ffe9a8');
    y += 26;
    // wrap into lines
    const G = TILE * S; // snap to the grid so footprints line up with grid squares
    const snap = (v: number) => Math.ceil(v / G) * G;
    let x = G, lineH = 0;
    const lines: { x: number; it: (typeof items)[number] }[][] = [[]];
    for (const it of items) {
      const w = it.tex.width * S;
      if (x + w > PAGE_W - 20) { lines.push([]); x = G; }
      lines[lines.length - 1].push({ x, it });
      x = snap(x + Math.max(w, 130) + 20);
    }
    for (const line of lines) {
      lineH = Math.max(...line.map((l) => l.it.tex.height * S));
      const bottom = snap(y + lineH);
      for (const { x, it } of line) {
        place(it.tex, x, bottom);
        it.label.forEach((l, k) => text(l, x, bottom + 6 + k * 15, 12, k ? '#c9d6c0' : '#f4f1e8'));
      }
      y = bottom + 6 + 15 * Math.max(...line.map((l) => l.it.label.length)) + 22;
    }
  };

  for (const era of [1, 3, 4] as Era[]) {
    const items = BUILDINGS.filter((b) => b.era === era).map((b) => ({
      tex: buildingTexture(b.id, 3),
      label: [
        b.name,
        `${b.footprint.w}×${b.footprint.h} · ${b.category}`,
        b.workers.length ? `jobs: ${b.workers.join('/')}` : b.housing ? `sleeps ${b.housing}` : '—',
      ],
    }));
    items.unshift({ tex: person.down[0], label: ['(scale)'] });
    rowOf(items, `ERA ${era} · ${ERA_NAMES[era].toUpperCase()}`);
  }

  // Construction stages
  for (const id of ['round_hut', 'house', 'granary']) {
    const b = BUILDINGS.find((x) => x.id === id)!;
    rowOf(
      ([0, 1, 2, 3] as ConstructionStage[]).map((s) => ({ tex: buildingTexture(id, s), label: [`${b.name}`, CONSTRUCTION_STAGES[s]] })),
      id === 'round_hut' ? 'CONSTRUCTION STAGES (generated from the finished drawing)' : '',
    );
  }
  rowOf(
    ([0, 1, 2, 3] as ConstructionStage[]).map((s) => ({ tex: buildingTexture('farm_plot', s), label: ['Farm Plot', FARM_STAGES[s]] })),
    'FARM GROWTH (follows the seasons)',
  );

  // background: grass with a faint tile grid
  const h = y + 20;
  bg.rect(0, 0, PAGE_W, h).fill('#5b8f3c');
  for (let gx = 0; gx < PAGE_W; gx += TILE * S) bg.moveTo(gx, 0).lineTo(gx, h);
  for (let gy = 0; gy < h; gy += TILE * S) bg.moveTo(0, gy).lineTo(PAGE_W, gy);
  bg.stroke({ color: 0x000000, alpha: 0.08, width: 1 });

  app.resizeTo = null as unknown as HTMLElement;
  app.renderer.resize(PAGE_W, h);
  document.documentElement.style.overflow = 'auto';
  document.body.style.overflow = 'auto';
  document.body.style.height = 'auto';
  document.body.dataset.ready = '1';
}

/** Debug page (?houses): every house form a people can build (plan × wall × roof), house and hall, at 3×. */
export function showHouseSheet(app: Application) {
  const root = new Container();
  const bg = new Graphics().rect(0, 0, 1800, 1700).fill('#5b8f3c');
  root.addChild(bg);
  app.stage.addChild(root);
  const pairs: [number, number, string][] = [[0, 0, 'daub / thatch'], [1, 0, 'timber / thatch'], [1, 4, 'timber / shingles'], [2, 1, 'stone / turf'], [2, 0, 'stone / thatch'], [3, 2, 'reed / reed'], [4, 3, 'mud brick / flat'], [5, 1, 'turf / turf']];
  let y = 20;
  for (const [wall, roof, name] of pairs) {
    const t = new Text({ text: name, style: { fill: '#fff', fontFamily: 'monospace', fontSize: 14 } });
    t.position.set(10, y + 40); root.addChild(t);
    let x = 170;
    // the last two: a town house and a hall with an upper storey (a city's)
    for (const [plan, long, up] of [[0, false, 0], [2, false, 0], [1, false, 0], [0, true, 0], [1, true, 0], [1, false, 256], [1, true, 256]] as const) {
      for (const vr of [0]) {
        const tex = houseArt(plan | (wall << 2) | (roof << 5) | up, long, true, vr).toTexture();
        const sp = new Sprite(tex); sp.scale.set(S); sp.position.set(x, y + (39 - tex.height) * S); root.addChild(sp);
        x += tex.width * S + 12;
      }
    }
    y += 39 * S + 14;
  }
  // ruins: stone and mud brick houses as their walls fall (1 … 0), then a fallen town's stone buildings
  const label = (text: string, ty: number) => { const t = new Text({ text, style: { fill: '#fff', fontFamily: 'monospace', fontSize: 14 } }); t.position.set(10, ty + 40); root.addChild(t); };
  for (const [wall, name] of [[2, 'stone ruins'], [4, 'brick ruins']] as const) {
    label(name, y);
    let x = 170;
    for (const [plan, long] of [[0, false], [2, false], [1, false], [1, true]] as const) for (const h of [1, 0.5, 0]) {
      const tex = ruinArt(plan | (wall << 2), long, 1, h).toTexture();
      const sp = new Sprite(tex); sp.scale.set(S); sp.position.set(x, y + (39 - tex.height) * S); root.addChild(sp);
      x += tex.width * S + 8;
    }
    y += 39 * S + 14;
  }
  label('town ruins', y);
  let x = 170;
  for (const [w, cols] of [[42, true], [42, false], [28, true], [28, false], [16, false]] as const) {
    const tex = ruinBlock(w, cols, 1).toTexture();
    const sp = new Sprite(tex); sp.scale.set(S); sp.position.set(x, y + (39 - tex.height) * S); root.addChild(sp);
    x += tex.width * S + 12;
  }
  document.body.dataset.ready = '1';
}
