// Headless run of the founding band: prints the band's chronicle (events) and a status line
// each half-season: people alive, food store, fire, camp, what people are doing.
//
//   npm run bandsim -- <seed> [years] [--why] [--pace=1] [--cap=1500]
import { DAYS_PER_SEASON, TICKS_PER_DAY, timeFromTick } from '../src/sim/clock.ts';
import { START_TICK } from '../src/sim/clock.ts';
import { createWeather, updateWeather } from '../src/sim/climate.ts';
import { stepFire } from '../src/sim/wildfire.ts';
import { createEcology, stepEcology } from '../src/sim/ecology.ts';
import { createFauna, stepFauna } from '../src/sim/fauna.ts';
import { ALL_KNOWLEDGE } from '../src/sim/knowledge.ts';
import { TASK_NAMES, setPeopleCap, bandEra, bandSize, landKnownShare, personKnows, createSociety, livingCount, settleIn, stepSociety } from '../src/sim/people.ts';
import { generateWorld } from '../src/sim/worldgen.ts';

const seed = process.argv[2] ?? 'adrian';
const years = Number(process.argv[3] ?? 2);
const capArg = process.argv.find((a) => a.startsWith('--cap='));
if (capArg) setPeopleCap(Number(capArg.slice(6)));
const world = generateWorld(seed);
const wx = createWeather(world), eco = createEcology(world), fauna = createFauna(world);
const soc = createSociety(world, eco, fauna);
const paceArg = process.argv.find((a) => a.startsWith('--pace='));
if (paceArg) soc.pace = Number(paceArg.slice(7));
settleIn(soc, world);
let shown = 0;
const share: Record<string, number> = {};
let lastIn = 0, lastField = 0, lastEat = 0;
const deathWhy = new Map<string, number>();
const t0 = performance.now();
const ticks = years * 4 * DAYS_PER_SEASON * TICKS_PER_DAY;
for (let tick = START_TICK + 1; tick <= START_TICK + ticks; tick++) {
  updateWeather(wx, tick);
  stepEcology(eco, world, wx, tick); stepFire(eco, world, wx, tick);
  stepFauna(fauna, world, eco, tick);
  // who is about to die of thirst or hunger, and what were they doing (tallied when they do)
  const brink = new Map<number, string>();
  for (let i = 0; i < soc.n; i++) {
    if (!soc.alive[i]) continue;
    const thirst = soc.thirst[i] > 0.97, starve = soc.energy[i] < 0.03, freezing = soc.health[i] < 0.15 && soc.cold[i] > 0.05;
    if (!thirst && !starve && !freezing) continue;
    const ti = Math.floor(soc.y[i]) * world.width + Math.floor(soc.x[i]);
    const wd = ti >= 0 && ti < fauna.waterDist.length ? fauna.waterDist[ti] : -1;
    const age = soc.age[i] < 3 * 40 ? 'baby' : soc.age[i] < 15 * 40 ? 'child' : soc.age[i] > 55 * 40 ? 'elder' : 'adult';
    const camp = soc.camps[soc.bands[soc.band[i]]?.camp ?? -1];
    const store = camp ? (camp.food + camp.dried).toFixed(0) : '-';
    if (freezing && !thirst && !starve) {
      const dc = camp ? Math.hypot(camp.x - soc.x[i], camp.y - soc.y[i]) : -1;
      const roofs = camp ? [...new Set(camp.structures.filter((t) => ['leanto', 'tent', 'pithouse', 'house', 'longhouse'].includes(t.kind) && t.progress >= 1).map((t) => t.kind))].join('+') || 'no roof' : 'no camp';
      let fuel = 0, nf = 0;
      if (camp) for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) { const t = (Math.floor(camp.y) + dy) * world.width + Math.floor(camp.x) + dx; if (t >= 0 && t < eco.trees.length) { fuel += eco.trees[t] + eco.shrub[t] * 0.5; nf++; } }
      const fuelWord = !nf ? '' : fuel / nf < 0.05 ? ' no fuel near' : fuel / nf < 0.2 ? ' little fuel near' : ' fuel near';
      brink.set(i, `cold: ${TASK_NAMES[soc.task[i]]} ${age} ${dc < 0 ? '' : dc < 4 ? 'at camp' : 'away'} fire ${camp && camp.fire > 0 ? 'lit' : 'out'} ${roofs}${camp?.base ? ' base' : ''}${fuelWord}`);
      continue;
    }
    const ct = camp ? Math.floor(camp.y) * world.width + Math.floor(camp.x) : -1;
    const cwd = ct >= 0 ? fauna.waterDist[ct] : -1, dc = camp ? Math.hypot(camp.x - soc.x[i], camp.y - soc.y[i]) : -1;
    const where = !camp ? 'no camp' : `${dc < 4 ? 'at camp' : dc < 12 ? 'near camp' : 'far from camp'}${cwd > 3 ? ` (camp water ${cwd})` : ''}`;
    brink.set(i, thirst ? `thirst: ${TASK_NAMES[soc.task[i]]} "${soc.why[i]}" ${age} water ${wd < 0 ? '?' : wd <= 1 ? 'at hand' : wd < 6 ? 'near' : wd < 15 ? 'far' : 'very far'}${soc.stuck[i] > 0 ? ' stuck' : ''}, ${where}${soc.visiting[i] >= 0 ? ' visiting' : ''}` : `starved: ${age}${soc.captive[i] >= 0 ? ' captive' : ''} ${TASK_NAMES[soc.task[i]]} store ${Number(store) > 5 ? 'full' : 'empty'}`);
  }
  stepSociety(soc, world, eco, fauna, tick);
  for (const [i, why] of brink) if (!soc.alive[i]) deathWhy.set(why, (deathWhy.get(why) ?? 0) + 1);
  for (let i = 0; i < soc.n; i++) if (soc.alive[i] && soc.age[i] > 15 * 40) share[TASK_NAMES[soc.task[i]]] = (share[TASK_NAMES[soc.task[i]]] ?? 0) + 1;
  // print what was logged since last tick (the list keeps the latest 60)
  for (let k = Math.max(0, soc.events.length - (soc.eventsTotal - shown)); k < soc.events.length; k++) console.log(`  day ${String(soc.events[k].day).padStart(3)}: ${soc.events[k].text}`);
  shown = soc.eventsTotal;
  if (tick % (TICKS_PER_DAY * DAYS_PER_SEASON / 2) === 0) {
    const t = timeFromTick(tick), c = soc.camps[soc.camp];
    const tasks: Record<string, number> = {};
    for (let i = 0; i < soc.n; i++) if (soc.alive[i]) tasks[TASK_NAMES[soc.task[i]]] = (tasks[TASK_NAMES[soc.task[i]]] ?? 0) + 1;
    let e = 0, n = 0; for (let i = 0; i < soc.n; i++) if (soc.alive[i]) { e += soc.energy[i]; n++; }
    const known = ALL_KNOWLEDGE.filter((_, k) => [...Array(soc.n).keys()].some((i) => soc.alive[i] && personKnows(soc, i, k))).map((d) => d.key);
    const bands = ` [bands: ${soc.bands.filter((b) => bandSize(soc, b.id) > 0).map((b) => `${b.name} ${bandSize(soc, b.id)} (land ${Math.round(landKnownShare(world, b) * 100)}%, stress ${(b.stress ?? 0).toFixed(2)}${b.party ? ', scouts out' : ''}, era ${bandEra(soc, b)}, mood ${(b.mood ?? 0).toFixed(2)}${b.chief ? ' chief' : ''}${b.polity ? ' ' + b.polity : ''}${(b.grudge ?? []).some((g) => g >= 0.8) ? ' feud' : ''}${[...Array(soc.n).keys()].filter((i) => soc.alive[i] && soc.band[i] === b.id && soc.captive[i] >= 0).length ? ' captives' : ''}${soc.camps[b.camp]?.goods ? `, f${Math.round(soc.camps[b.camp].goods!.stone)}/s${Math.round(soc.camps[b.camp].goods!.shells)}/o${Math.round(soc.camps[b.camp].goods!.ochre)}` : ''})`).join(', ')}]`;
    console.log(`Y${t.year} ${t.season.padEnd(6)} d${t.day}: ${livingCount(soc)} alive${bands}, forage ${soc.forage.toFixed(2)}, energy ${(e / Math.max(1, n)).toFixed(2)}, food ${c.food.toFixed(1)}, meat ${c.meat.toFixed(1)}, dried ${c.dried.toFixed(1)}, wood ${c.wood.toFixed(1)}, hides ${c.hides.toFixed(1)}, shelters ${c.structures.filter((t) => (t.kind === 'leanto' || t.kind === 'tent' || t.kind === 'pithouse' || t.kind === 'house') && t.progress >= 1).map((t) => t.kind).join('+') || '-'}, fields ${c.structures.filter((t) => t.kind === 'field').length}, herd ${c.herd ? c.herd.n : 0}, granary ${c.structures.some((t) => t.kind === 'granary') ? 1 : 0}, fire ${c.fire.toFixed(2)}, paths ${[1, 2, 3].map((l) => [...soc.worn].filter((t) => soc.path[t] === l).length).join("/")}, camp #${c.id} ${['open', 'overhang', 'cave'][c.shelter]} | ${Object.entries(tasks).map(([k, v]) => `${k} ${v}`).join(', ')} | knows: ${known.join(' ')}`);
    // once a year: how the bands feel about each other (pairs of living bands: min / mean / max affinity, and how many are hostile)
    if (t.season === 'Spring' && t.day === 1) {
      const live = soc.bands.filter((b) => bandSize(soc, b.id) > 0);
      const aff: number[] = [];
      for (const a of live) for (const b of live) if (a.id < b.id) aff.push(((a.affinity[b.id] ?? 0) + (b.affinity[a.id] ?? 0)) / 2);
      if (aff.length) console.log(`    relations: ${aff.length} pairs, affinity min ${Math.min(...aff).toFixed(2)} mean ${(aff.reduce((x, y) => x + y, 0) / aff.length).toFixed(2)} max ${Math.max(...aff).toFixed(2)}, hostile (<-0.3) ${aff.filter((x) => x < -0.3).length}, grudges ${live.reduce((n, b) => n + (b.grudge ?? []).filter((g) => g >= 0.5).length, 0)}`);
    }
    if (process.argv.includes('--why') && t.season === 'Spring' && t.day === 1) {
      // who could have children: women 16–40, how many are paired, nursing a child under 2½, pregnant;
      // and the single men, and single women with no unrelated single man near their age in the band
      let w = 0, paired = 0, nurse = 0, preg = 0, men = 0, kids = 0, elders = 0;
      for (let i = 0; i < soc.n; i++) {
        if (!soc.alive[i]) continue;
        const a = soc.age[i] / 40;
        if (a < 15) kids++; else if (a > 50) elders++;
        if (soc.sex[i] !== 0 && a >= 16 && soc.partner[i] < 0) men++;
        if (soc.sex[i] !== 0 || a < 16 || a >= 40) continue;
        w++;
        if (soc.partner[i] >= 0) paired++;
        if (soc.pregnant[i] > 0) preg++;
        for (let j = 0; j < soc.n; j++) if (soc.alive[j] && soc.mother[j] === i && soc.age[j] < 2.5 * 40) { nurse++; break; }
      }
      console.log(`    people: ${kids} children, ${elders} over 50; women 16–40: ${w}, paired ${paired}, nursing ${nurse}, pregnant ${preg}; single men ${men}`);
    }
    if (process.argv.includes('--why')) {
      const tot = Object.values(share).reduce((a, b) => a + b, 0) || 1;
      console.log(`    adult time: ${Object.entries(share).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${(100 * v / tot).toFixed(0)}%`).join(', ')}`);
      console.log(`    food in ${(soc.foodIn - lastIn).toFixed(1)}, eaten in field ${(soc.foodField - lastField).toFixed(1)}, eaten from store ${(soc.foodEaten - lastEat).toFixed(1)}`);
      lastIn = soc.foodIn; lastField = soc.foodField; lastEat = soc.foodEaten;
      for (const k in share) delete share[k];
    }
  }
}
console.log(`births ${soc.births}, deaths ${soc.deaths.join('/')} (starved/thirst/cold/age/predator/illness/fight), camps ${soc.camps.length}, ${((performance.now() - t0) / ticks).toFixed(3)} ms/tick`);
for (const [why, n] of [...deathWhy].sort((x, y) => y[1] - x[1]).slice(0, 20)) console.log(`  ${String(n).padStart(4)} ${why}`);
