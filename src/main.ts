// Main thread: Pixi rendering + HUD. Holds a read-only snapshot of the world;
// the worker owns the real state.

import { Application, Container } from 'pixi.js';
import { BIOMES } from './sim/biomes';
import type { GameTime } from './sim/clock';
import type { FromSim, ToSim } from './sim/protocol';
import type { WorldData } from './sim/worldgen';
import { Camera } from './render/camera';
import { TILE } from './render/constants';
import { TerrainRenderer } from './render/terrain';
import { TribeDemo, findCampSite } from './render/tribeDemo';
import { SettlementDemo } from './render/settlementDemo';
import { showSpriteSheet } from './render/spriteSheet';
import { showBuildingSheet } from './render/buildingSheet';
import { ERA_NAMES, type Era } from './sim/roles';
import './style.css';

const MAP_SIZE = 320; // tiles per side (16 px tiles → 5120 px world)
const SPEEDS = [0, 1, 2, 4, 8];

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const seedInput = $<HTMLInputElement>('seed');
const statusEl = $('status');
const timeEl = $('time');
const inspectEl = $('inspect');
const speedBtns = $('speeds');
const eraBtns = $('eras');
const paintEl = $('paint');

const randomSeed = () => Math.random().toString(36).slice(2, 8);

async function start() {
  const app = new Application();
  await app.init({
    resizeTo: window,
    background: '#183c5e',
    antialias: false,
    roundPixels: true,
    autoDensity: true,
    resolution: window.devicePixelRatio || 1,
  });
  $('app').appendChild(app.canvas);

  // ?sprites / ?buildings → debug sheets instead of the map
  const params = new URLSearchParams(location.search);
  if (params.has('sprites') || params.has('buildings')) {
    document.querySelectorAll('.hud').forEach((el) => el.remove());
    if (params.has('sprites')) showSpriteSheet(app);
    else showBuildingSheet(app);
    return;
  }

  const worldLayer = new Container();
  app.stage.addChild(worldLayer);
  const groundLayer = new Container();
  const entities = new Container({ sortableChildren: true }); // buildings + people, sorted by y
  worldLayer.addChild(groundLayer, entities);

  const camera = new Camera(app.canvas, worldLayer, MAP_SIZE * TILE, MAP_SIZE * TILE);
  let tribe: TribeDemo | null = null;
  let town: SettlementDemo | null = null;
  let era: Era = 2;
  app.ticker.add((t) => {
    camera.update(t.deltaMS);
    tribe?.update(t.deltaMS * speed); // demo walkers follow the sim speed / pause
    if (terrain && !terrain.done) {
      terrain.update(12);
      paintEl.textContent = terrain.done ? '' : `painting terrain ${terrain.painted}/${terrain.chunksX * terrain.chunksY}`;
      if (terrain.done) document.body.dataset.ready = '1';
    }
  });
  window.addEventListener('resize', () => camera.apply());

  const sim = new Worker(new URL('./sim/sim.worker.ts', import.meta.url), { type: 'module' });
  const send = (msg: ToSim) => sim.postMessage(msg);

  let world: WorldData | null = null;
  let terrain: TerrainRenderer | null = null;
  let speed = 1;

  sim.onmessage = (e: MessageEvent<FromSim>) => {
    const msg = e.data;
    if (msg.type === 'world') {
      delete document.body.dataset.ready;
      terrain?.destroy();
      tribe?.destroy();
      world = msg.world;
      terrain = new TerrainRenderer(world);
      groundLayer.addChild(terrain.view);
      const camp = findCampSite(world);
      town = new SettlementDemo(world, terrain, entities, camp);
      tribe = new TribeDemo(world, entities, camp);
      setEra(era);
      camera.setWorldSize(world.width * TILE, world.height * TILE);
      camera.fit();
      const s = world.stats;
      statusEl.textContent =
        `seed "${world.seed}" · ${world.width}×${world.height} tiles · land ${(s.landFraction * 100).toFixed(0)}% · ` +
        `${s.riverTiles} river tiles · ${s.lakeTiles} lake tiles · gen ${s.genMs}ms`;
    } else if (msg.type === 'time') {
      renderTime(msg.time, msg.speed);
    }
  };

  function renderTime(t: GameTime, s: number) {
    speed = s;
    timeEl.textContent = `Year ${t.year} · ${t.season} · Day ${t.day}`;
    speedBtns.querySelectorAll('button').forEach((b) => b.classList.toggle('on', Number(b.dataset.speed) === s));
  }

  function generate(seed: string) {
    seedInput.value = seed;
    history.replaceState(null, '', `?seed=${encodeURIComponent(seed)}`);
    statusEl.textContent = 'Generating…';
    send({ type: 'generate', seed, size: MAP_SIZE });
  }

  // HUD wiring
  $('generate').onclick = () => generate(seedInput.value.trim() || randomSeed());
  $('random').onclick = () => generate(randomSeed());
  const findTribe = () => tribe && camera.focus(tribe.homePx.x, tribe.homePx.y, 3);
  $('tribe').onclick = findTribe;
  function setEra(e: Era) {
    era = e;
    if (town && tribe) {
      town.setEra(e);
      tribe.blocked = town.blocked;
      tribe.scatter();
    }
    eraBtns.querySelectorAll('button').forEach((b) => b.classList.toggle('on', Number(b.dataset.era) === e));
  }
  for (const e of [1, 2, 3] as Era[]) {
    const b = document.createElement('button');
    b.dataset.era = String(e);
    b.textContent = ERA_NAMES[e];
    b.onclick = () => setEra(e);
    eraBtns.appendChild(b);
  }
  seedInput.onkeydown = (e) => { if (e.key === 'Enter') generate(seedInput.value.trim() || randomSeed()); };
  for (const s of SPEEDS) {
    const b = document.createElement('button');
    b.dataset.speed = String(s);
    b.textContent = s === 0 ? '❚❚' : `${s}×`;
    b.onclick = () => send({ type: 'setSpeed', speed: s });
    speedBtns.appendChild(b);
  }
  window.addEventListener('keydown', (e) => {
    if ((e.target as HTMLElement).tagName === 'INPUT') return;
    if (e.code === 'Space') { e.preventDefault(); send({ type: 'setSpeed', speed: speed === 0 ? 1 : 0 }); }
    if (e.key === 't') findTribe();
    const n = Number(e.key);
    if (n >= 1 && n <= 4) send({ type: 'setSpeed', speed: SPEEDS[n] });
  });

  // Tile inspector (hover)
  app.canvas.addEventListener('pointermove', (e) => {
    if (!world) return;
    const p = camera.screenToWorld(e.offsetX, e.offsetY);
    const tx = Math.floor(p.x / TILE), ty = Math.floor(p.y / TILE);
    if (tx < 0 || ty < 0 || tx >= world.width || ty >= world.height) { inspectEl.textContent = ''; return; }
    const i = ty * world.width + tx;
    const b = BIOMES[world.biome[i] as keyof typeof BIOMES];
    const river = world.river[i] ? (world.river[i] === 2 ? ' · big river' : ' · stream') : '';
    inspectEl.textContent =
      `(${tx}, ${ty}) ${b.name}${river} · elev ${world.elevation[i].toFixed(2)} · ` +
      `moist ${(world.moisture[i] * 100).toFixed(0)}% · temp ${(world.temperature[i] * 100).toFixed(0)}%`;
  });

  generate(new URLSearchParams(location.search).get('seed') || randomSeed());
}

start();
