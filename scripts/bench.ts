// Population benchmark (docs/SCALE.md, stage 0): seeds N people into settled villages with houses,
// then times each system per tick, the daily spike and memory.
//
//   npm run bench -- [seed] [N...]          e.g. npm run bench -- adrian 400 1500
import { START_TICK, TICKS_PER_DAY } from '../src/sim/clock.ts';
import { createWeather, updateWeather } from '../src/sim/climate.ts';
import { stepFire } from '../src/sim/wildfire.ts';
import { createEcology, stepEcology } from '../src/sim/ecology.ts';
import { createFauna, stepFauna } from '../src/sim/fauna.ts';
import { _test, addPerson, bandSize, TASK_NAMES, computeFamilies, createSociety, livingCount, setPeopleCap, setProfile, settleIn, stepSociety } from '../src/sim/people.ts';
import { generateWorld } from '../src/sim/worldgen.ts';

const args = process.argv.slice(2);
const seed = args.find((a) => isNaN(Number(a))) ?? 'adrian';
const sizes = args.filter((a) => !isNaN(Number(a))).map(Number);
const WARM_DAYS = 6, MEASURE_DAYS = 3;
const world = generateWorld(seed);

for (const N of sizes.length ? sizes : [400, 1500]) {
  setPeopleCap(Math.max(400, Math.ceil(N * 1.15)));
  const wx = createWeather(world), eco = createEcology(world), fauna = createFauna(world);
  const s = createSociety(world, eco, fauna);
  settleIn(s, world);
  const c0 = _test.campOf(s, s.bands[0])!;
  // families: a couple and 0–3 children each, until N
  let k = 0;
  while (livingCount(s) < N) {
    const at = () => [c0.x + (s.rng() - 0.5) * 4, c0.y + (s.rng() - 0.5) * 4];
    const [mx, my] = at(), [fx, fy] = at();
    const m = addPerson(s, mx, my, 0, (18 + (k % 25)) * 40), f = addPerson(s, fx, fy, 1, (20 + (k % 25)) * 40);
    if (m < 0 || f < 0) break;
    s.partner[m] = f; s.partner[f] = m;
    for (let c = 0; c < k % 4 && livingCount(s) < N; c++) { const ch = addPerson(s, mx, my, c % 2, (1 + c * 4) * 40); if (ch >= 0) s.mother[ch] = m; }
    k++;
  }
  computeFamilies(s);
  // split into villages of ~60 (the daughters walk off to camps of their own)
  const target = Math.max(1, Math.round(N / 60));
  let day = 100, tick = START_TICK;
  const step = () => { tick++; updateWeather(wx, tick); stepEcology(eco, world, wx, tick); stepFire(eco, world, wx, tick); stepFauna(fauna, world, eco, tick); stepSociety(s, world, eco, fauna, tick); };
  // a benchmark of the cost, not of survival: keep stores and people fed while the villages form
  const feed = () => {
    for (const b of s.bands) { const c = _test.campOf(s, b); if (c) c.food = Math.max(c.food, 40 * bandSize(s, b.id)); }
    for (let i = 0; i < s.n; i++) if (s.alive[i]) { s.energy[i] = Math.max(s.energy[i], 0.7); s.thirst[i] = Math.min(s.thirst[i], 0.3); }
  };
  // in rounds: bands still walking to their new camp can't split again until they arrive
  for (let round = 0; round < 8; round++) {
    for (let tries = 0; tries < target; tries++) {
      const live = s.bands.filter((b) => bandSize(s, b.id) > 0 && !b.move && bandSize(s, b.id) > 90);
      if (s.bands.filter((b) => bandSize(s, b.id) > 0).length >= target || !live.length) break;
      const big = live.reduce((a, b) => (bandSize(s, b.id) > bandSize(s, a.id) ? b : a));
      day += 21; _test.useBand(s, big);
      _test.maybeSplit(s, world, eco, fauna, big, day, true);
    }
    if (s.bands.filter((b) => bandSize(s, b.id) > 0).length >= target) break;
    feed();
    for (let t = 0; t < 2 * TICKS_PER_DAY; t++) step();
  }
  for (const b of s.bands) b.founded = -1000;
  for (let d = 0; d < WARM_DAYS; d++) { feed(); for (let t = 0; t < TICKS_PER_DAY; t++) step(); }
  // settle every band: a base camp with food in store and a house per family
  for (const b of s.bands) {
    const c = _test.campOf(s, b);
    if (!c || bandSize(s, b.id) === 0) continue;
    c.base = true; c.food = 40 * bandSize(s, b.id);
    const fams = [...new Set([...Array(s.n).keys()].filter((i) => s.alive[i] && s.band[i] === b.id).map((i) => s.family[i]))];
    fams.forEach((f, q) => { const a = (q / fams.length) * Math.PI * 2, r = 4 + Math.sqrt(fams.length); c.structures.push({ kind: 'house', x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r, progress: 1, angle: 0, owner: f }); });
  }
  // measure
  const ms = { weather: 0, ecology: 0, fauna: 0, society: 0 };
  let worst = 0, worstDaily = 0;
  const daily: Record<string, number> = {};
  setProfile(daily);
  const ticks = MEASURE_DAYS * TICKS_PER_DAY;
  for (let t = 0; t < ticks; t++) {
    tick++;
    let a = performance.now(); updateWeather(wx, tick);
    let b = performance.now(); ms.weather += b - a; a = b; stepEcology(eco, world, wx, tick); stepFire(eco, world, wx, tick);
    b = performance.now(); ms.ecology += b - a; a = b; stepFauna(fauna, world, eco, tick);
    b = performance.now(); ms.fauna += b - a; a = b; stepSociety(s, world, eco, fauna, tick);
    b = performance.now(); ms.society += b - a;
    if (tick % TICKS_PER_DAY === Math.floor(TICKS_PER_DAY * 0.25)) worstDaily = Math.max(worstDaily, b - a); else worst = Math.max(worst, b - a);
  }
  setProfile(null);
  const all = (ms.weather + ms.ecology + ms.fauna + ms.society) / ticks;
  const bands = s.bands.filter((b) => bandSize(s, b.id) > 0).map((b) => bandSize(s, b.id));
  global.gc?.();
  const mem = process.memoryUsage();
  console.log(`N ${N} (alive ${livingCount(s)}, ${bands.length} bands: ${bands.join(' ')}): ${all.toFixed(2)} ms/tick = ` +
    `weather ${(ms.weather / ticks).toFixed(2)} + ecology ${(ms.ecology / ticks).toFixed(2)} + fauna ${(ms.fauna / ticks).toFixed(2)} + society ${(ms.society / ticks).toFixed(2)}; ` +
    `worst society tick ${worst.toFixed(1)} ms, day tick ${worstDaily.toFixed(1)} ms; MAX ~${Math.round(1000 / all / 10)}x; heap ${Math.round(mem.heapUsed / 1e6)} MB, arrays ${Math.round(mem.arrayBuffers / 1e6)} MB`);
  // a fingerprint of the end state: the same seed and code must give the same one (parity checks between versions)
  let h = 0;
  for (let i = 0; i < s.n; i++) if (s.alive[i]) h = (Math.imul(h, 31) + Math.round(s.x[i] * 100) + Math.round(s.y[i] * 100) * 7 + Math.round(s.energy[i] * 1e4) + Math.round(s.mood[i] * 1e4) * 3 + s.band[i] * 11 + s.task[i]) | 0;
  console.log(`  state ${(h >>> 0).toString(16)}, births ${s.births}, deaths ${s.deaths.join('/')}, events ${s.eventsTotal}`);
  // stage B: how many are stepped coarsely at home, and what the rest are doing
  const rest: Record<string, number> = {};
  let home = 0, alive = 0;
  for (let i = 0; i < s.n; i++) if (s.alive[i]) { alive++; if (s.homeDay[i]) home++; else rest[TASK_NAMES[s.task[i]]] = (rest[TASK_NAMES[s.task[i]]] ?? 0) + 1; }
  console.log(`  at home (stepped every 5 ticks): ${Math.round((home / Math.max(1, alive)) * 100)}%; the rest: ${Object.entries(rest).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  console.log(`  daily (ms per day): ${Object.entries(daily).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => `${k} ${(v / MEASURE_DAYS).toFixed(1)}`).join(', ')}`);
}
