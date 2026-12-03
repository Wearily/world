// How the later discoveries are found (docs/PROGRESSION.md §1, §4): each is a rule that turns a band's
// situation (its land and what the ground holds, its ways, its neighbours, what it has built and
// knows) into a daily chance, and says why in the chronicle. Pure: people.ts builds the context and
// applies the effects.

import type { Land } from './culture';
import { W } from './culture';
import { ORE } from './materials';

export interface TechCtx {
  size: number;
  ways: number[];
  land: Land;
  /** what the ground holds near home, and near the homes of friendly bands within reach */
  ore: number; friendsOre: number;
  /** a friendly band within reach that has tin near it (named for the chronicle) */
  tinFrom: string;
  friends: number;
  houses: number; fields: number; herdKey: string | null; herdN: number;
  chief: boolean; store: number; raided: boolean;
  wildHorses: boolean; coast: boolean; river: boolean;
  has: (kind: string) => boolean;
  knows: (key: string) => boolean;
}

export interface TechRule {
  key: string;
  /** chance per day (0 = not possible now) */
  rate: (x: TechCtx) => number;
  /** what happened, in the chronicle: "{name} …" */
  how: (x: TechCtx) => string;
}

const bias = (x: TechCtx, way: keyof typeof W) => 0.5 + 2 * x.ways[W[way]];

export const TECH_RULES: TechRule[] = [
  {
    key: 'bronze',
    rate: (x) => (!x.knows('copper') || x.knows('bronze') ? 0 : (x.ore & ORE.Tin ? 1 : x.friendsOre & ORE.Tin ? 0.6 : 0) * bias(x, 'craft') / 220),
    how: (x) => (x.ore & ORE.Tin ? 'melted grey tin from the hills into copper, and the metal came out hard and golden: bronze' : `melted tin brought from ${x.tinFrom} into copper: bronze, harder than any copper`),
  },
  {
    // the bronze of those with no tin: copper smelted with arsenic-bearing ore
    key: 'arsenic',
    rate: (x) => (!x.knows('copper') || x.knows('bronze') || x.knows('arsenic') || (x.ore | x.friendsOre) & ORE.Tin || x.ways[W.craft] < 0.2 ? 0 : 1 / 350),
    how: () => 'smelted copper with a grey ore that smelled of garlic in the fire: harder metal, though the smiths grow sick',
  },
  {
    key: 'wheel',
    rate: (x) => (!x.knows('ard') || x.knows('wheel') || x.herdKey !== 'bison' || x.land.flat < 0.35 || x.land.timber < 0.08 ? 0 : 1 / 250),
    how: () => 'cut wheels from a trunk, set them on an axle under a box and yoked the oxen to it: a cart',
  },
  {
    key: 'riding',
    rate: (x) => (!x.knows('herding') || x.knows('riding') || !x.wildHorses || (x.ways[W.herd] < 0.25 && x.herdKey !== 'horse') ? 0 : (x.herdKey === 'horse' ? 2 : 1) / 300),
    how: () => 'caught a young wild horse, gentled it through a winter and got up on its back',
  },
  {
    key: 'sail',
    rate: (x) => (!x.knows('canoe') || !x.knows('weaving') || x.knows('sail') || !x.coast || x.ways[W.sea] < 0.2 ? 0 : bias(x, 'sea') / 250),
    how: () => 'raised a square of woven cloth on a pole in a canoe and let the wind carry it out over the sea',
  },
  {
    key: 'salt',
    rate: (x) => (!x.knows('pottery') || x.knows('salt') || !(x.ore & ORE.Salt) ? 0 : 1 / 200),
    how: () => 'boiled sea brine in clay pans until white salt was left: meat and fish packed in it keep for a year',
  },
  {
    key: 'cheese',
    rate: (x) => (!x.knows('milking') || x.knows('cheese') || x.herdN < 6 ? 0 : 1 / 250),
    how: () => 'curdled milk with a calf\'s stomach and pressed the curd: milk that keeps through the winter',
  },
  {
    key: 'brewing',
    rate: (x) => (!x.knows('pottery') || !x.knows('sowing') || x.knows('brewing') || x.fields < 4 ? 0 : 1 / 300),
    how: () => 'left soaked grain in a pot by the fire until it sprouted and frothed: ale',
  },
  {
    key: 'tally',
    rate: (x) => (!x.knows('granary') || x.knows('tally') || x.store < 5 ? 0 : (x.chief || x.has('shrine') || x.ways[W.trade] > 0.35 ? 1 : 0.3) / 300),
    how: (x) => (x.chief ? 'cut notches in a stick for every basket the households owe the chief' : 'kept count of the store and of debts with notched sticks and clay tokens'),
  },
  {
    key: 'writing',
    rate: (x) => (!x.knows('tally') || x.knows('writing') || x.size < 45 || !(x.ways[W.trade] > 0.3 || x.has('temple') || x.chief) ? 0 : 1 / 600),
    how: () => 'made signs for words, not only for numbers: what is known can now be kept when the knower dies',
  },
  {
    key: 'temple',
    rate: (x) => (!x.knows('shrine') || x.knows('temple') || x.size < 45 || x.ways[W.faith] < 0.25 ? 0 : bias(x, 'faith') / 300),
    how: () => 'raised a great house for the gods over the old shrine, and keepers to tend it',
  },
  {
    key: 'market',
    rate: (x) => (x.knows('market') || x.houses < 4 || x.friends < 2 || x.size < 35 || x.ways[W.trade] < 0.3 ? 0 : bias(x, 'trade') / 300),
    how: () => 'set a day each month when the neighbours bring their goods to one place: a market',
  },
  {
    key: 'walls',
    rate: (x) => (!x.knows('palisade') || x.knows('walls') || x.land.stone < 0.12 || !(x.ways[W.war] > 0.25 || x.raided) ? 0 : 1 / 250),
    how: () => 'built a wall of dry stone round the houses in place of the rotting stakes, with a gate of timber',
  },
  {
    key: 'irrigation',
    rate: (x) => (!x.knows('sowing') || x.knows('irrigation') || x.land.dry < 0.2 || !x.river || x.fields < 3 ? 0 : 1 / 250),
    how: () => 'dug a ditch from the river to the fields and let the water in when the ground cracked',
  },
  {
    key: 'terraces',
    rate: (x) => (!x.knows('sowing') || x.knows('terraces') || x.land.flat > 0.45 || x.fields < 3 || x.size < 30 ? 0 : 1 / 300),
    how: () => 'walled a step into the hillside and levelled the earth behind it: a field where there was only slope',
  },
  {
    key: 'streets',
    rate: (x) => (x.knows('streets') || x.size < 60 || !(x.chief || x.has('temple')) ? 0 : 1 / 400),
    how: (x) => (x.chief ? 'had the new houses set in rows along two lanes that cross at the chief\'s hall' : 'set the new houses in rows along lanes that meet at the temple'),
  },
];
