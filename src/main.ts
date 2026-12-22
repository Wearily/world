// Main thread: Pixi rendering. Holds a read-only snapshot of the world;
// the worker owns the real state. Almost no HUD: a speed label top-right; Space toggles play/pause,
// the camera handles drag / WASD / wheel.

import { Application, Container } from 'pixi.js';
import type { FromSim, ToSim } from './sim/protocol';
import { DAYS_PER_YEAR, TICKS_PER_DAY } from './sim/clock';
import { DEFAULT_SIZE, type WorldData } from './sim/worldgen';
import { Camera } from './render/camera';
import { TILE } from './render/constants';
import { TerrainRenderer } from './render/terrain';
import { Atmosphere } from './render/atmosphere';
import { WildfireLayer } from './render/wildfire';
import { Heatmap } from './render/heatmap';
import { AnimalLayer } from './render/animals';
import { PeopleLayer, spriteSetCount } from './render/people';
import { CampLayer } from './render/camp';
import { TribeDemo, findCampSite } from './render/tribeDemo';
import { SettlementDemo } from './render/settlementDemo';
import { Hud } from './ui/hud';
import { TabIcon } from './render/favicon';
import { PersonCard } from './ui/personCard';
import { FarLayer } from './render/far';
import { LabelLayer } from './render/labels';
import { RoutesLayer, TerritoryLayer } from './render/territory';
import type { Era } from './sim/roles';
import { connectGlobal, serverUrl, type GlobalStatus } from './global';
import './style.css';

const MAP_SIZE = DEFAULT_SIZE; // tiles per side (16 px tiles)
const DEMO_ERA: Era = 3; // the old demo's village

const randomSeed = () => Math.random().toString(36).slice(2, 8);

/** How fast inventions come (Society.pace). Everyday life runs the same at every pace; only the eras move faster or slower. */
const PACES = [
  { name: 'Quick', pace: 2, tip: 'Discoveries come twice as fast: eras pass in decades.' },
  { name: 'Compressed', pace: 1, tip: 'History compressed: eras pass in a few generations.' },
  { name: 'Slow', pace: 0.35, tip: 'Discoveries come about three times slower: an era takes centuries.' },
  { name: 'Historical', pace: 0.03, tip: 'Close to real history: a people may live as foragers for thousands of years.' },
];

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
  // pace of history: ?pace=0..3, else the saved setting, else Compressed
  let paceIx = 1;
  try { const v = Number(localStorage.getItem('pace')); if (localStorage.getItem('pace') !== null && PACES[v]) paceIx = v; } catch { /* storage blocked */ }
  if (params.has('pace') && PACES[Number(params.get('pace'))]) paceIx = Number(params.get('pace'));
  // debug pages, loaded only when asked for (they stay out of the game's bundle)
  if (params.has('ui')) { (await import('./ui/kit')).showUiKit(); return; } // UI design kit (mock-up)
  if (params.has('sprites') || params.has('buildings') || params.has('animals') || params.has('houses')) {
    if (params.has('houses')) (await import('./render/buildingSheet')).showHouseSheet(app);
    else if (params.has('sprites')) (await import('./render/spriteSheet')).showSpriteSheet(app);
    else if (params.has('animals')) (await import('./render/animalSheet')).showAnimalSheet(app);
    else (await import('./render/buildingSheet')).showBuildingSheet(app);
    return;
  }

  // the global island's page (global/index.html: <html data-mode="global">, served at /global/,
  // and at / by the server): the island everyone shares, run by the server (src/global.ts); here only watched
  const GLOBAL = document.documentElement.dataset.mode === 'global';
  let liveStatus: GlobalStatus = { state: 'connecting' };

  // Phase 2 is nature only: the throwaway tribe/settlement demos show with ?humans=1
  const showHumans = params.get('humans') === '1';

  const worldLayer = new Container();
  app.stage.addChild(worldLayer);
  const groundLayer = new Container();
  const overlayLayer = new Container(); // debug heatmaps
  const entities = new Container({ sortableChildren: true }); // buildings + people, sorted by y
  const skyLayer = new Container(); // cloud shadows and tops
  worldLayer.addChild(groundLayer, overlayLayer, entities, skyLayer);
  const screenLayer = new Container(); // rain, snow, daylight
  app.stage.addChild(screenLayer);

  const camera = new Camera(app.canvas, worldLayer, MAP_SIZE * TILE, MAP_SIZE * TILE);
  let world: WorldData | null = null;
  let terrain: TerrainRenderer | null = null;
  let tribe: TribeDemo | null = null;
  let atmosphere: Atmosphere | null = null;
  let wildfire: WildfireLayer | null = null;
  let heatmap: Heatmap | null = null;
  let animals: AnimalLayer | null = null;
  let town: SettlementDemo | null = null;
  let people: PeopleLayer | null = null;
  let far: FarLayer | null = null;
  let labels: LabelLayer | null = null;
  const territory = new TerritoryLayer();
  const routes = new RoutesLayer();
  const tabIcon = new TabIcon(); // the browser tab shows a tiny map of the island
  // click a person to open their card; the card can follow them
  let selected = 0, following = false;
  const select = (uid: number) => { selected = uid; following = false; if (people) people.selected = uid; send({ type: 'select', uid }); };
  const card = new PersonCard({
    close: () => select(0),
    follow: (on) => { following = on; },
    following: () => following,
    tip: (a, l, f) => hud.showTip(a, l, f),
    untip: () => hud.hideTip(),
  });
  let downAt: { x: number; y: number } | null = null;
  app.canvas.addEventListener('pointerdown', (e) => { downAt = { x: e.clientX, y: e.clientY }; });
  app.canvas.addEventListener('pointerup', (e) => {
    if (!downAt) return;
    const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y);
    downAt = null;
    if (moved > 5) { following = false; return; } // a drag pans (and stops following)
    if (!people || camera.zoom < 0.5) return;
    const r = app.canvas.getBoundingClientRect();
    const w = camera.screenToWorld(e.clientX - r.left, e.clientY - r.top);
    select(people.pick(w.x, w.y, 12 / Math.min(1, camera.zoom)));
  });
  // the menu top-left and its modals (Knowledge, Chronicle, Bands, Settings)
  const hud = new Hud({
    viewTile: () => { const c = camera.center(); return { x: c.x / TILE, y: c.y / TILE }; },
    panTo: (x, y) => camera.panTo(x * TILE, y * TILE, 2),
    toggles: [
      { name: 'Day and night shading', icon: 'day', key: 'N', get: () => atmosphere?.daylight ?? true, set: (v) => { if (atmosphere) atmosphere.daylight = v; } },
      { name: 'Bubbles over heads', icon: 'talk', key: 'H', get: () => people?.bubbles ?? true, set: (v) => { if (people) people.bubbles = v; } },
      { name: 'Territory: the land each band claims', icon: 'map', key: 'T', get: () => territory.visible, set: (v) => { territory.visible = v; } },
      { name: 'Faith map: the land in the colour of the faith its band keeps', icon: 'shrine', key: 'F', get: () => territory.visible && territory.faith, set: (v) => { territory.faith = v; if (v) territory.visible = true; } },
      { name: 'Trade routes between camps', icon: 'market', key: 'R', get: () => routes.visible, set: (v) => { routes.visible = v; } },
    ],
    choices: GLOBAL ? [] : [{
      name: 'Pace of history', icon: 'idea', options: PACES.map((p) => ({ name: p.name, tip: p.tip })),
      get: () => paceIx, set: (k) => { paceIx = k; try { localStorage.setItem('pace', String(k)); } catch { /* private mode */ } send({ type: 'setPace', pace: PACES[k].pace }); },
    }],
  });
  let camps: CampLayer | null = null;
  let focused = false;
  // ?at=x,y[,zoom]: open looking at that tile instead of the band (to check something by screenshot)
  const lookAtRaw = params.get('at')?.split(',').map(Number).filter(Number.isFinite) ?? [];
  const lookAt = lookAtRaw.length >= 2 ? lookAtRaw : null;
  let started = false; // the worker is held at speed 0 until the first view is painted
  let dayProgress = 0.4;
  let speed = 1;
  let lastView = 0, viewKey = '';

  app.ticker.add((t) => {
    camera.update(t.deltaMS);
    tabIcon.tick(performance.now());
    if (following && selected && people) { const p = people.where(selected); if (p) camera.panTo(p.x, p.y - 8, 1); }
    tribe?.update(t.deltaMS * speed); // demo walkers follow the sim speed / pause
    if (terrain) {
      const sw = app.screen.width, sh = app.screen.height, z = camera.zoom;
      terrain.setView(camera.x, camera.y, camera.x + sw / z, camera.y + sh / z, z);
      terrain.update(12);
      routes.setZoom(z);
      atmosphere?.frame(t.deltaMS, camera.x, camera.y, z, sw, sh, speed > 0);
      animals?.frame(performance.now(), camera.x, camera.y, camera.x + sw / z, camera.y + sh / z, z);
      people?.frame(performance.now(), camera.x, camera.y, camera.x + sw / z, camera.y + sh / z, z);
      const night = Math.max(0, Math.min(1, (-(-Math.cos(2 * Math.PI * dayProgress)) - 0.15) / 0.55));
      camps?.frame(performance.now(), t.deltaMS, z, atmosphere && !atmosphere.daylight ? 0 : night);
      wildfire?.frame(performance.now(), t.deltaMS, z, atmosphere && !atmosphere.daylight ? 0 : night);
      far?.frame(z);
      labels?.frame(z);
      // screenshot script waits on this: set while everything in view is painted
      if (terrain.done) document.body.dataset.ready = '1';
      else delete document.body.dataset.ready;
      // the sim waits for the first painted view, so the opening (the band walking in) is seen
      if (!started && terrain.done && focused) { started = true; if (!GLOBAL) send({ type: 'setSpeed', speed: paused ? 0 : chosen }); }
      // the global server sends only what is on screen (and a margin)
      if (GLOBAL && performance.now() - lastView > 250) {
        lastView = performance.now();
        const v = { x0: Math.floor(camera.x / TILE), y0: Math.floor(camera.y / TILE), x1: Math.ceil((camera.x + sw / z) / TILE), y1: Math.ceil((camera.y + sh / z) / TILE) };
        const key = `${v.x0},${v.y0},${v.x1},${v.y1}`;
        if (key !== viewKey) { viewKey = key; send({ type: 'view', view: v }); }
      }
    }
  });
  window.addEventListener('resize', () => camera.apply());

  const onSim = (msg: FromSim) => {
    if (msg.type === 'world') {
      tabIcon.setWorld(msg.world);
      delete document.body.dataset.ready;
      terrain?.destroy();
      tribe?.destroy();
      atmosphere?.destroy();
      wildfire?.destroy();
      heatmap?.destroy();
      animals?.destroy();
      people?.destroy();
      camps?.destroy();
      focused = false;
      world = msg.world;
      territory.setWorld(msg.world);
      terrain = new TerrainRenderer(world);
      groundLayer.addChild(terrain.view);
      const w = world;
      atmosphere = new Atmosphere((wx, wy) => {
        const x = Math.min(w.width - 1, Math.max(0, Math.floor(wx / TILE))), y = Math.min(w.height - 1, Math.max(0, Math.floor(wy / TILE)));
        return w.temperature[y * w.width + x];
      });
      skyLayer.addChild(atmosphere.world);
      screenLayer.addChild(atmosphere.screen);
      heatmap = new Heatmap(world);
      overlayLayer.addChild(heatmap.sprite);
      animals = new AnimalLayer();
      entities.addChild(animals.view);
      camps = new CampLayer();
      people = new PeopleLayer();
      far = new FarLayer();
      labels = new LabelLayer();
      entities.addChild(camps.view, people.view);
      wildfire = new WildfireLayer(world.width);
      skyLayer.addChildAt(wildfire.view, 0);
      overlayLayer.addChild(territory.view, routes.view, far.view, labels.view);
      if (showHumans) {
        const camp = findCampSite(world);
        town = new SettlementDemo(world, terrain, entities, camp);
        tribe = new TribeDemo(world, entities, camp);
        town.setEra(DEMO_ERA);
        tribe.blocked = town.blocked;
        tribe.scatter();
      }
      camera.setWorldSize(world.width * TILE, world.height * TILE);
      camera.fit();
    } else if (msg.type === 'person') {
      card.set(msg.person);
    } else if (msg.type === 'detail') {
      hud.setDetail(msg.detail);
      tabIcon.setCamps(msg.detail.bands);
      camps?.setMarks(msg.detail.marks, msg.detail.day);
      if (msg.detail.paths) terrain?.setPaths(msg.detail.paths);
      territory.setBands(msg.detail.bands);
      if (msg.detail.territory) territory.setTerritory(msg.detail.territory);
      routes.setRoutes(msg.detail.routes);
    } else if (msg.type === 'time') {
      speed = msg.speed;
      if (GLOBAL) { dayNum = Math.floor(msg.time.tick / TICKS_PER_DAY) + 1; showSpeed(); }
      if (started) { paused = msg.speed === 0; if (msg.speed > 0) chosen = msg.speed; }
      actual = msg.actual ?? 0;
      dayNum = Math.floor(msg.time.tick / TICKS_PER_DAY) + 1; showSpeed();
      if (msg.weather) atmosphere?.setWeather(msg.weather);
      atmosphere?.setTime(msg.time.dayProgress, msg.seasonTemp);
      if (msg.fauna) animals?.setSnapshot(msg.fauna, performance.now());
      dayProgress = msg.time.dayProgress;
      if (msg.weather) { camps?.setWind(msg.weather.windAngle); wildfire?.setWind(msg.weather.windAngle); }
      wildfire?.setFires(msg.fires);
      if (msg.society && world) {
        people?.setSnapshot(msg.society, performance.now());
        far?.setCamps(msg.society.camps); labels?.setCamps(msg.society.camps); far?.setPeople(msg.society);
        (window as unknown as { __camps: unknown }).__camps = msg.society.camps.map((c) => [c.id, +c.x.toFixed(2), +c.y.toFixed(2)]);
        const ground = camps?.setCamps(msg.society.camps, world.width, world.height);
        if (ground && !showHumans) terrain?.setCleared(ground);
        // start the camera on the band
        const home = msg.society.camps.find((c) => c.active);
        if (!focused && home) { focused = true; if (lookAt) camera.focus(lookAt[0] * TILE, lookAt[1] * TILE, lookAt[2] || 2); else camera.focus(home.x * TILE, home.y * TILE, 2); }
      }
    } else if (msg.type === 'nature') {
      tabIcon.setSnow(msg.nature.snow);
      terrain?.setNature(msg.nature);
      town?.setSnow(msg.nature.snow);
      heatmap?.setNature(msg.nature);
    }
  };
  let send: (msg: ToSim) => void;
  if (GLOBAL) {
    send = connectGlobal(serverUrl(params), onSim, (st) => { liveStatus = st; queueMicrotask(() => showSpeed()); });
  } else {
    const sim = new Worker(new URL('./sim/sim.worker.ts', import.meta.url), { type: 'module' });
    send = (msg: ToSim) => sim.postMessage(msg);
    sim.onmessage = (e: MessageEvent<FromSim>) => onSim(e.data);
  }

  // debug handle for scripts and the console (e.g. screenshots that focus on an animal)
  (window as unknown as { __game: unknown }).__game = { app, camera, spriteSetCount, get animals() { return animals; }, get tribe() { return tribe; }, get people() { return people; } };

  // Speed: one bare label top-right (no background). Click or '.' = faster, ',' = slower, Shift+'.' = MAX, Shift+',' = 1x,
  // Space = pause (the label turns red while paused).
  // MAX: the worker runs as many ticks as fit (it reports how fast that is)
  const MAX = 100000;
  const SPEEDS = [1, 2, 4, 8, 16, 32, 64, 128, MAX];
  let actual = 0;
  let dayNum = 1;
  /** "Year 3, Day 12": the day counted within the year (DAYS_PER_YEAR days a year) */
  const dateLabel = () => `Year ${Math.floor((dayNum - 1) / DAYS_PER_YEAR) + 1}, Day ${((dayNum - 1) % DAYS_PER_YEAR) + 1}`;
  let chosen = 1; // the speed to run at when not paused
  let paused = false;
  const speedEl = document.createElement('div');
  Object.assign(speedEl.style, {
    position: 'fixed', top: '10px', right: '14px', font: 'bold 15px ui-monospace, Menlo, Consolas, monospace',
    color: '#f4f1e8', textShadow: '1px 1px 0 #1a1210, -1px 0 0 #1a1210, 0 -1px 0 #1a1210', cursor: 'pointer',
    userSelect: 'none', letterSpacing: '1px',
  });
  document.body.appendChild(speedEl);
  const showSpeed = () => {
    if (GLOBAL) {
      // the global island runs on its own clock: no speed, no pause
      const yr = liveStatus.yearSeconds ? ` • a year an ${liveStatus.yearSeconds === 3600 ? 'hour' : `${Math.round(liveStatus.yearSeconds / 60)} min`}` : '';
      speedEl.textContent = liveStatus.state === 'live' ? `${dateLabel()} • live${yr}` : liveStatus.state === 'offline' ? `${dateLabel()} • reconnecting…` : `${liveStatus.state[0].toUpperCase()}${liveStatus.state.slice(1)}…`;
      speedEl.style.color = liveStatus.state === 'offline' ? '#e2483a' : '#f4f1e8';
      speedEl.style.cursor = 'default';
      return;
    }
    speedEl.textContent = chosen === MAX ? (paused || actual <= 0 ? `${dateLabel()} • MAX` : `${dateLabel()} • MAX (${Math.round(actual)}x)`)
      : `${dateLabel()} • ${chosen}x${!paused && actual > 0 && actual < chosen * 0.85 ? ` (~${Math.round(actual)}x)` : ''}`; speedEl.style.color = paused ? '#e2483a' : '#f4f1e8'; };
  const applySpeed = () => { send({ type: 'setSpeed', speed: paused ? 0 : chosen }); showSpeed(); };
  const stepSpeed = (d: number) => { chosen = SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, SPEEDS.indexOf(chosen) + d))]; applySpeed(); };
  speedEl.onclick = () => {
    if (GLOBAL) return;
    chosen = SPEEDS[(SPEEDS.indexOf(chosen) + 1) % SPEEDS.length]; applySpeed(); };
  showSpeed();

  window.addEventListener('keydown', (e) => {
    if (GLOBAL && (e.code === 'Space' || e.key === '.' || e.key === ',' || e.key === '>' || e.key === '<')) return;
    if (e.code === 'Space') {
      e.preventDefault();
      paused = !paused;
      applySpeed();
    }
    // Shift+. ('>') jumps to max, Shift+, ('<') back to 1x (e.code keeps it layout-proof)
    if (e.shiftKey && (e.key === '>' || e.code === 'Period')) { chosen = MAX; applySpeed(); }
    else if (e.shiftKey && (e.key === '<' || e.code === 'Comma')) { chosen = 1; applySpeed(); }
    else if (e.key === '.') stepSpeed(1);
    else if (e.key === ',') stepSpeed(-1);
    if (e.key === 'v' || e.key === 'V') heatmap?.cycle(); // debug: ecology heatmaps
    if ((e.key === 'n' || e.key === 'N') && atmosphere) atmosphere.daylight = !atmosphere.daylight; // visual only
    if ((e.key === 'h' || e.key === 'H') && people) people.bubbles = !people.bubbles; // bubbles over heads
    if (e.key === 'l' || e.key === 'L') labels?.toggle(); // place names
    if (e.key === 't' || e.key === 'T') { territory.visible = !territory.visible || territory.faith; territory.faith = false; } // who claims the land
    if (e.key === 'f' || e.key === 'F') { territory.visible = !territory.visible || !territory.faith; territory.faith = territory.visible; } // what they believe
    if (e.key === 'r' || e.key === 'R') routes.visible = !routes.visible; // where the traders walk
    if (e.key === 'p' || e.key === 'P') {
      // pan to the nearest person; press again to hop on to the next one out
      const c = camera.center();
      const t = people?.nearest(c.x, c.y, 1.5 * TILE);
      if (t) camera.panTo(t.x, t.y, 2);
    }
  });

  if (GLOBAL) return;
  const seed = params.get('seed') || randomSeed();
  // ?day=N fast-forwards the nature sim N days (e.g. ?day=25 for autumn)
  const startDay = Math.max(0, Math.min(400, Number(params.get('day')) || 0));
  history.replaceState(null, '', `?seed=${encodeURIComponent(seed)}${startDay ? `&day=${startDay}` : ''}${showHumans ? '&humans=1' : ''}${lookAt ? `&at=${lookAt.join(',')}` : ''}`);
  const cap = Number(params.get('cap')); // ?cap=1500: population cap (docs/SCALE.md)
  send({ type: 'generate', seed, size: MAP_SIZE, startDay, pace: PACES[paceIx].pace, cap: cap >= 50 && cap <= 5000 ? cap : undefined });
}

start();
