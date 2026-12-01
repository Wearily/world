// Main thread: Pixi rendering. Holds a read-only snapshot of the world;
// the worker owns the real state. No HUD for now: Space toggles play/pause,
// the camera handles drag / WASD / wheel.

import { Application, Container } from 'pixi.js';
import type { FromSim, ToSim } from './sim/protocol';
import { DEFAULT_SIZE, type WorldData } from './sim/worldgen';
import { Camera } from './render/camera';
import { TILE } from './render/constants';
import { TerrainRenderer } from './render/terrain';
import { TribeDemo, findCampSite } from './render/tribeDemo';
import { SettlementDemo } from './render/settlementDemo';
import { showSpriteSheet } from './render/spriteSheet';
import { showBuildingSheet } from './render/buildingSheet';
import type { Era } from './sim/roles';
import './style.css';

const MAP_SIZE = DEFAULT_SIZE; // tiles per side (16 px tiles)
const DEMO_ERA: Era = 2;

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
  document.getElementById('app')!.appendChild(app.canvas);

  // ?sprites / ?buildings → debug sheets instead of the map
  const params = new URLSearchParams(location.search);
  if (params.has('sprites') || params.has('buildings')) {
    if (params.has('sprites')) showSpriteSheet(app);
    else showBuildingSheet(app);
    return;
  }

  // Phase 2 is nature only: the throwaway tribe/settlement demos show with ?humans=1
  const showHumans = params.get('humans') === '1';

  const worldLayer = new Container();
  app.stage.addChild(worldLayer);
  const groundLayer = new Container();
  const entities = new Container({ sortableChildren: true }); // buildings + people, sorted by y
  worldLayer.addChild(groundLayer, entities);

  const camera = new Camera(app.canvas, worldLayer, MAP_SIZE * TILE, MAP_SIZE * TILE);
  let world: WorldData | null = null;
  let terrain: TerrainRenderer | null = null;
  let tribe: TribeDemo | null = null;
  let speed = 1;

  app.ticker.add((t) => {
    camera.update(t.deltaMS);
    tribe?.update(t.deltaMS * speed); // demo walkers follow the sim speed / pause
    if (terrain) {
      const sw = app.screen.width, sh = app.screen.height, z = camera.zoom;
      terrain.setView(camera.x, camera.y, camera.x + sw / z, camera.y + sh / z, z);
      terrain.update(12);
      // screenshot script waits on this: set while everything in view is painted
      if (terrain.done) document.body.dataset.ready = '1';
      else delete document.body.dataset.ready;
    }
  });
  window.addEventListener('resize', () => camera.apply());

  const sim = new Worker(new URL('./sim/sim.worker.ts', import.meta.url), { type: 'module' });
  const send = (msg: ToSim) => sim.postMessage(msg);

  sim.onmessage = (e: MessageEvent<FromSim>) => {
    const msg = e.data;
    if (msg.type === 'world') {
      delete document.body.dataset.ready;
      terrain?.destroy();
      tribe?.destroy();
      world = msg.world;
      terrain = new TerrainRenderer(world);
      groundLayer.addChild(terrain.view);
      if (showHumans) {
        const camp = findCampSite(world);
        const town = new SettlementDemo(world, terrain, entities, camp);
        tribe = new TribeDemo(world, entities, camp);
        town.setEra(DEMO_ERA);
        tribe.blocked = town.blocked;
        tribe.scatter();
      }
      camera.setWorldSize(world.width * TILE, world.height * TILE);
      camera.fit();
    } else if (msg.type === 'time') {
      speed = msg.speed;
    }
  };

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      send({ type: 'setSpeed', speed: speed === 0 ? 1 : 0 });
    }
  });

  const seed = params.get('seed') || randomSeed();
  history.replaceState(null, '', `?seed=${encodeURIComponent(seed)}`);
  send({ type: 'generate', seed, size: MAP_SIZE });
}

start();
