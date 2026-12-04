// The simulation lives here, off the main thread, so the UI never stutters.
// The worker owns the authoritative state; the main thread only gets snapshots.

import { DAYS_PER_YEAR, START_TICK, TICKS_PER_DAY, TICKS_PER_SECOND, seasonTemp, timeFromTick } from './clock';
import { WCELL, createWeather, updateWeather, type Weather } from './climate';
import { createEcology, stepEcology, type Ecology } from './ecology';
import { createFauna, stepFauna, type Fauna } from './fauna';
import { SPECIES } from './species';
import { ALL_KNOWLEDGE, K, K2 } from './knowledge';
import { faithLine, EST, EST_NAMES, estateLine, bandTies, goodsLine, routeList, CRAFT_NAMES, HERD_NAMES, Task, bandMoodWords, moodFactors, personKnows, bandEra, landKnownShare, temperWord, createSociety, TERR, eraNext, settleIn, setPeopleCap, DEFAULT_CAP, stepSociety, pathList, type Society } from './people';
import { isWater } from './biomes';
import { LAYOUT_NAMES, PLAN_NAMES, WALL_NAMES, identity } from './culture';
import { TASK_CANOE, type FaunaSnapshot, type FromSim, type NatureSnapshot, type SocietySnapshot, type ToSim, type WeatherSnapshot } from './protocol';
import { generateWorld, type WorldData } from './worldgen';

let world: WorldData | null = null;
/** does anyone in band b know this (second mask)? */
const bandKnows2 = (b: { id: number }, bit: number) => { const s = society; if (!s) return false; for (let i = 0; i < s.n; i++) if (s.alive[i] && s.band[i] === b.id && s.knows2[i] & bit) return true; return false; };
let weather: Weather | null = null;
let eco: Ecology | null = null;
let fauna: Fauna | null = null;
let society: Society | null = null;
let tick = 0;
let speed = 0; // main starts it once the first view is on screen

const send = (msg: FromSim, transfer: Transferable[] = []) => self.postMessage(msg, { transfer });

/**
 * One fixed simulation step. Systems run in this order:
 *   weather → ecology (a slice of rows) → animals → people
 * Rule: systems only read/write sim state and use seeded RNG, never Math.random()
 * or wall-clock time, so a seed + inputs always replays the same history.
 */
function step() {
  if (!world || !weather || !eco || !fauna) return;
  tick++;
  updateWeather(weather, tick);
  stepEcology(eco, world, weather, tick);
  stepFauna(fauna, world, eco, tick);
  if (society) stepSociety(society, world, eco, fauna, tick);
  if (tick % TICKS_PER_DAY === 0) natureDue = true;
}

const q = (f: Float32Array) => {
  const out = new Uint8Array(f.length);
  for (let i = 0; i < f.length; i++) out[i] = f[i] * 255 + 0.5;
  return out;
};

function sendNature() {
  if (!eco) return;
  const nature: NatureSnapshot = {
    day: Math.floor(tick / TICKS_PER_DAY),
    grass: q(eco.grass), shrub: q(eco.shrub), trees: q(eco.trees), snow: q(eco.snow),
    vigor: q(eco.vigor), soil: q(eco.soil), berries: q(eco.berries), flood: q(eco.flood), silt: q(eco.silt),
  };
  send({ type: 'nature', nature }, [
    nature.grass.buffer, nature.shrub.buffer, nature.trees.buffer, nature.snow.buffer,
    nature.vigor.buffer, nature.soil.buffer, nature.berries.buffer, nature.flood!.buffer, nature.silt!.buffer,
  ] as ArrayBuffer[]);
}

function weatherSnapshot(): WeatherSnapshot | undefined {
  if (!weather) return undefined;
  return {
    gw: weather.gw, gh: weather.gh, cell: WCELL,
    cloud: weather.cloud.slice(), rain: weather.rain.slice(),
    anomaly: weather.anomaly, windAngle: Math.atan2(weather.windY, weather.windX),
  };
}

function faunaSnapshot(): FaunaSnapshot | undefined {
  const f = fauna;
  if (!f) return undefined;
  let n = 0;
  for (let i = 0; i < f.n; i++) if (f.alive[i]) n++;
  const s: FaunaSnapshot = {
    count: n, uid: new Uint32Array(n), x: new Float32Array(n), y: new Float32Array(n),
    species: new Uint8Array(n), anim: new Uint8Array(n), facing: new Int8Array(n), flags: new Uint8Array(n),
    carcX: new Float32Array(0), carcY: new Float32Array(0),
  };
  let k = 0;
  for (let i = 0; i < f.n; i++) {
    if (!f.alive[i]) continue;
    s.uid[k] = f.uid[i]; s.x[k] = f.x[i]; s.y[k] = f.y[i]; s.species[k] = f.species[i];
    s.anim[k] = f.anim[i]; s.facing[k] = f.facing[i];
    s.flags[k] = (f.sex[i] ? 1 : 0) | (f.age[i] < SPECIES[f.species[i]].maturity ? 2 : 0);
    k++;
  }
  const cs: number[] = [];
  for (let c = 0; c < f.cN; c++) if (f.meat[c] > 0) cs.push(c);
  s.carcX = Float32Array.from(cs, (c) => f.cx[c]);
  s.carcY = Float32Array.from(cs, (c) => f.cy[c]);
  return s;
}

const YEAR_DAYS = 40;
/** The band has broken camp and is on the march: its stores are on their backs. */
const packed = (c: { band: number }) => !!society?.bands[c.band]?.move?.started;
function societySnapshot(): SocietySnapshot | undefined {
  const s = society;
  if (!s) return undefined;
  let n = 0;
  for (let i = 0; i < s.n; i++) if (s.alive[i]) n++;
  const out: SocietySnapshot = {
    count: n, uid: new Uint32Array(n), x: new Float32Array(n), y: new Float32Array(n), dir: new Uint8Array(n),
    moving: new Uint8Array(n), task: new Uint8Array(n), look: new Uint8Array(n), flags: new Uint8Array(n), emote: new Uint8Array(n), band: new Uint8Array(n), camps: [],
  };
  // bands that keep dogs: some of their adults have one at heel
  const dogs = new Set<number>();
  for (let i = 0; i < s.n; i++) if (s.alive[i] && s.knows[i] & K.dogs) dogs.add(s.band[i]);
  // goods worn: adults of bands with shells to spare wear necklaces, with ochre some paint their faces
  const worn = s.bands.map((b) => { const g = s.camps[b.camp]?.goods; return g ? (g.shells >= 3 ? 16 : 0) | (g.ochre >= 2 ? 32 : 0) : 0; });
  let k = 0;
  for (let i = 0; i < s.n; i++) {
    if (!s.alive[i]) continue;
    out.uid[k] = s.uid[i]; out.x[k] = s.x[i]; out.y[k] = s.y[i]; out.dir[k] = s.dir[i]; out.moving[k] = s.moving[i];
    out.task[k] = s.task[i]; out.look[k] = s.look[i]; out.emote[k] = s.emote[i]; out.band[k] = (s.bands[s.band[i]]?.color ?? 0) | (s.age[i] >= 15 * YEAR_DAYS ? (worn[s.band[i]] ?? 0) & (s.uid[i] % 3 ? 48 : 32) : 0) | (s.bands[s.band[i]]?.chief && s.bands[s.band[i]].leader === i ? 64 : 0);
    const years = s.age[i] / YEAR_DAYS;
    out.flags[k] = (s.sex[i] ? 1 : 0) | (years < 15 ? 2 : 0) | (years >= 45 ? 4 : 0) |
      (s.hunterPref[i] > 0.5 || s.task[i] === Task.Hunt ? 8 : 0) | (s.carryFood[i] > 0.3 ? 16 : 0) | (s.carryWood[i] > 0.3 ? 32 : 0) | (s.carryMeat[i] > 0.3 ? 64 : 0) |
      // on the march adults carry the camp: poles and rolled hides, or baskets
      (s.task[i] === Task.Travel && years >= 15 ? (s.uid[i] % 2 ? 32 : 16) : 0) |
      (dogs.has(s.band[i]) && years >= 15 && (s.hunterPref[i] > 0.5 || s.uid[i] % 4 === 0) ? 128 : 0);
    if (s.pack[i] >= 0) out.flags[k] |= 112; // a trader's pack (food + wood + meat bits together)
    if (s.task[i] === Task.Fish && world) { const ti = Math.floor(s.y[i]) * world.width + Math.floor(s.x[i]); if (ti >= 0 && ti < world.biome.length && isWater(world.biome[ti])) out.task[k] = TASK_CANOE; }
    k++;
  }
  // the camp in use plus the last few abandoned ones (their traces)
  // every band's camp in use, plus the last few abandoned ones (their traces)
  const shown = new Set([...s.camps.filter((c) => c.left < 0 || c.structures.some((t) => t.kind === 'pithouse' || t.kind === 'house')), ...s.camps.slice(-6)]);
  for (const c of shown) {
    out.camps.push({ id: c.id, x: c.x, y: c.y, active: c.left < 0, age: (c.left < 0 ? tick / TICKS_PER_DAY : c.left) - c.founded, fire: c.fire, food: c.left < 0 && !packed(c) ? c.food : 0, wood: c.left < 0 && !packed(c) ? c.wood : 0, hides: c.left < 0 && !packed(c) ? c.hides : 0, meat: c.left < 0 ? c.meat : 0, dried: c.left < 0 ? c.dried : 0,
      cooking: c.left < 0 && Array.from({ length: s.n }, (_, i) => i).some((i) => s.alive[i] && s.task[i] === Task.Cook && Math.hypot(s.x[i] - c.x, s.y[i] - c.y) < 1.6), structures: c.structures.map((t) => ({ ...t })), herd: c.left < 0 && c.herd ? { key: SPECIES[c.herd.species].key, n: c.herd.n } : undefined });
  }
  return out;
}

let selected = 0;
let lastPerson = 0;
/** The selected person's card: who they are, what they're doing and why, needs, family, knowledge. */
function sendPerson() {
  const s = society;
  if (!s || !selected) { send({ type: 'person', person: null }); return; }
  let i = -1;
  for (let k = 0; k < s.n; k++) if (s.uid[k] === selected) { i = k; break; }
  if (i < 0) { send({ type: 'person', person: null }); return; }
  const nameOf = (k: number) => (k >= 0 && s.uid[k] ? s.name[k] + (s.alive[k] ? '' : ' †') : null);
  const children: string[] = [], siblings: string[] = [];
  let grandchildren = 0;
  const m = s.mother[i];
  for (let k = 0; k < s.n; k++) {
    if (!s.alive[k]) continue;
    if (s.mother[k] === i || s.father[k] === i) children.push(s.name[k]);
    else if (m >= 0 && k !== i && s.mother[k] === m) siblings.push(`${s.sex[k] ? 'brother' : 'sister'} ${s.name[k]}`);
    else if (s.mother[k] >= 0 && s.mother[s.mother[k]] === i) grandchildren++;
  }
  const b = s.bands[s.band[i]];
  const years = s.age[i] / YEAR_DAYS;
  send({ type: 'person', person: {
    uid: selected, name: s.name[i], age: Math.floor(years), male: s.sex[i] === 1, alive: s.alive[i] === 1,
    band: (b?.name ?? '') + (b?.chief && b.leader === i ? ' (chief)' : '') + (s.craft[i] ? ` (${CRAFT_NAMES[s.craft[i]]})` : s.estate[i] === EST.noble || s.estate[i] === EST.landless || (s.estate[i] === EST.farmer && s.age[i] >= 16 * YEAR_DAYS) ? ` (${EST_NAMES[s.estate[i]]})` : '') + (s.captive[i] >= 0 ? ` (captive, taken from ${s.bands[s.captive[i]]?.name ?? 'another band'})` : ''), bandColor: b?.color ?? 0, look: s.look[i],
    flags: (years < 15 ? 2 : 0) | (years >= 45 ? 4 : 0) | (s.hunterPref[i] > 0.5 ? 8 : 0),
    task: s.task[i], why: s.captive[i] >= 0 ? `${s.why[i]} • a captive of ${b?.name}` : s.why[i],
    energy: s.energy[i], thirst: s.thirst[i], fatigue: s.fatigue[i], cold: s.cold[i], health: s.health[i],
    partner: s.partner[i] >= 0 ? nameOf(s.partner[i]) : null, mother: s.mother[i] >= 0 ? nameOf(s.mother[i]) : null, father: s.father[i] >= 0 ? nameOf(s.father[i]) : null, children, grandmother: m >= 0 && s.mother[m] >= 0 ? nameOf(s.mother[m]) : null, siblings, grandchildren,
    knows: ALL_KNOWLEDGE.filter((_, k) => personKnows(s, i, k)).map((d) => d.key), standing: s.standing[i],
    mood: s.mood[i], moodWhy: moodFactors(s, i, Math.floor(tick / TICKS_PER_DAY)).sort((a, c) => Math.abs(c[1]) - Math.abs(a[1])).slice(0, 4).map(([w, v]) => `${v > 0 ? '+' : '-'}${w}`),
    x: s.x[i], y: s.y[i], log: s.logs[i].slice(-6).map((e) => ({ ...e })),
  } });
}

let sentPaths = -1, sentTerr = -1;
function sendDetail() {
  const s = society;
  if (!s) return;
  const day = Math.floor(tick / TICKS_PER_DAY);
  const bands = s.bands.map((b) => {
    let size = 0, adults = 0;
    for (let i = 0; i < s.n; i++) if (s.alive[i] && s.band[i] === b.id) { size++; if (s.age[i] >= 15 * YEAR_DAYS) adults++; }
    const c = s.camps[b.camp];
    const herd0 = c && c.left < 0 && c.herd ? `${c.herd.n} ${HERD_NAMES[SPECIES[c.herd.species].key] ?? SPECIES[c.herd.species].name.toLowerCase()}` : undefined;
    const herd = c && c.left < 0 && c.oxen ? (herd0 ? `${herd0}, a yoke of oxen` : 'a yoke of oxen') : herd0;
    return { id: b.id, name: b.name, color: b.color, size, era: bandEra(s, b), herd, leader: b.leader !== undefined && b.leader >= 0 && s.alive[b.leader] && s.band[b.leader] === b.id ? `${s.name[b.leader]} (${temperWord(s, b.leader)})` : '', goods: goodsLine(s, b), land: Math.round((world ? landKnownShare(world, b) : 0) * 100), scouts: !!b.party, trek: !!b.move?.long, feud: (b.grudge ?? []).map((g, k) => (g >= 0.8 && s.bands[k] ? s.bands[k].name : '')).filter(Boolean).join(', '), raiding: !!b.war && !b.war.struck, captives: [...Array(s.n).keys()].filter((i) => s.alive[i] && s.band[i] === b.id && s.captive[i] >= 0).length, sick: b.sick?.name ?? '', identity: identity(b.culture, { copper: bandKnows2(b, K2.copper), shrine: bandKnows2(b, K2.shrine), canoe: bandKnows2(b, K2.canoe) }), builds: b.culture?.house ? `${PLAN_NAMES[b.culture.house.plan]} houses of ${WALL_NAMES[b.culture.house.wall]}, ${LAYOUT_NAMES[b.culture.layout ?? 0]}` : '', mood: bandMoodWords(s, b, day), crafts: (b.crafts ?? []).map((n, k) => (n ? `${n} ${CRAFT_NAMES[k]}${n > 1 ? 's' : ''}` : '')).filter(Boolean).join(', '), rule: b.polity === 'absolute' ? `An absolute monarchy${b.leaderName ? `, ${b.leaderName}` : ''}: a standing army behind the throne` : b.polity === 'feudal' ? `A feudal lordship${b.leaderName ? `, Lord ${b.leaderName}` : ''}${b.tributaries ? ` with ${b.tributaries} vassal peoples` : ''}` : b.polity === 'crown' ? `A crown ruling through officials${b.leaderName ? `, ${b.leaderName}` : ''}` : b.polity === 'empire' ? `An empire${b.leaderName ? `, Emperor ${b.leaderName}` : ''}${b.tributaries ? ` over ${b.tributaries} peoples` : ''}` : b.polity === 'king' ? `A kingdom${b.leaderName ? `, King ${b.leaderName}` : ''}` : b.polity === 'republic' ? 'A republic: the assembly makes the law' : b.polity === 'riders' ? `Horse lords${b.leaderName ? ` under ${b.leaderName}` : ''}` : b.polity === 'temple' ? 'The temple keepers hold the store' : b.league !== undefined ? (b.league === b.id ? 'Head of a market league' : `In the market league of ${s.bands[b.league]?.name ?? '?'}`) : '', ties: bandTies(s, b), estates: estateLine(s, b), faith: faithLine(s, b), faithId: b.faith ?? -1, revealed: b.faith !== undefined && s.faiths[b.faith]?.kind === 'revealed', rulers: (b.reigns ?? []).slice(-4).map((r) => `${r.name}${r.heir ? ' (heir)' : ''} from year ${Math.floor(r.from / DAYS_PER_YEAR) + 1}`).join(', '), adults, children: size - adults, x: c?.x ?? 0, y: c?.y ?? 0, known: [...b.known], next: eraNext(s, b) };
  }).filter((b) => b.size > 0);
  send({ type: 'detail', detail: { day, bands, annals: s.annals, events: s.events.slice(-40).map((e) => ({ ...e })), bandEvents: s.bands.map((b) => (bands.some((x) => x.id === b.id) ? (s.bandEvents[b.id] ?? []).map((e) => ({ ...e })) : [])), marks: s.marks.map((m) => ({ ...m })), paths: s.pathVersion !== sentPaths ? pathList(s) : undefined, routes: routeList(s), territory: s.territoryVersion !== sentTerr && world ? { cols: Math.ceil(world.width / TERR), cell: TERR, owner: s.territory.slice() } : undefined } });
  sentTerr = s.territoryVersion;
  sentPaths = s.pathVersion;
}

function sendTime() {
  const time = timeFromTick(tick);
  const fs = faunaSnapshot();
  const transfer = fs ? [fs.uid, fs.x, fs.y, fs.species, fs.anim, fs.facing, fs.flags, fs.carcX, fs.carcY].map((a) => a.buffer as ArrayBuffer) : [];
  const ss = societySnapshot();
  if (ss) transfer.push(...[ss.uid, ss.x, ss.y, ss.dir, ss.moving, ss.task, ss.look, ss.flags, ss.emote, ss.band].map((a) => a.buffer as ArrayBuffer));
  send({ type: 'time', time, speed, actual, weather: weatherSnapshot(), seasonTemp: seasonTemp(time.yearPhase), fauna: fs, society: ss }, transfer);
}

// Fixed timestep: every 100 ms run `speed` ticks (0 = paused).
// High speeds run as many of the asked-for ticks as fit in the slot (wall-clock is only used to
// pace the loop, never inside the sim, so histories stay deterministic). The speed actually
// reached is reported so the label can say so honestly.
const SLOT_MS = 1000 / TICKS_PER_SECOND;
let lastDetail = 0;
let natureDue = false, lastNature = 0, doneTicks = 0, rateFrom = 0, actual = 0;
setInterval(() => {
  if (!world || speed === 0) { actual = 0; return; }
  const t0 = performance.now();
  for (let i = 0; i < speed; i++) {
    step();
    doneTicks++;
    if (performance.now() - t0 > SLOT_MS * 0.85) break; // can't keep up: run slower than asked
  }
  const now = performance.now();
  if (now - rateFrom > 1000) { actual = (doneTicks * 1000) / (now - rateFrom) / TICKS_PER_SECOND; doneTicks = 0; rateFrom = now; }
  // plants change slowly; at high speed the main thread repaints them at most every 1.5 s
  if (natureDue && now - lastNature > 1500) { sendNature(); natureDue = false; lastNature = now; }
  if (now - lastDetail > 1000) { sendDetail(); lastDetail = now; }
  if (selected && now - lastPerson > 300) { sendPerson(); lastPerson = now; }
  sendTime();
}, SLOT_MS);

self.onmessage = (e: MessageEvent<ToSim>) => {
  const msg = e.data;
  switch (msg.type) {
    case 'generate':
      world = generateWorld(msg.seed, msg.size, msg.size);
      weather = createWeather(world);
      eco = createEcology(world);
      fauna = createFauna(world);
      setPeopleCap(msg.cap ?? DEFAULT_CAP);
      society = createSociety(world, eco, fauna); sentPaths = -1; sentTerr = -1;
      society.pace = msg.pace ?? 1;
      settleIn(society, world);
      tick = START_TICK;
      for (let t = 0; t < (msg.startDay ?? 0) * TICKS_PER_DAY; t++) step();
      // Structured clone (~8 MB at 640²) so the worker keeps its own copy.
      send({ type: 'world', world });
      sendNature();
      sendTime();
      sendDetail();
      break;
    case 'setSpeed':
      speed = msg.speed;
      sendTime();
      break;
    case 'setPace':
      if (society) society.pace = msg.pace;
      break;
    case 'select':
      selected = msg.uid;
      sendPerson();
      break;
  }
};
