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
  /** busy trade routes to other bands (a market grows where routes meet) */
  partners?: number;
  /** its faith's holy site (where the faith was born) lies by its home */
  holy?: boolean;
  houses: number; fields: number; herdKey: string | null; herdN: number;
  /** draught beasts: a cattle herd, or oxen kept beside another herd */
  oxen: boolean;
  chief: boolean; store: number; raided: boolean;
  /** no raid on or by the band, nor feud, for ten years */
  peace: boolean;
  /** who rules: a polity name or '' */
  polity: string;
  /** specialists the band keeps (smiths, potters, priests, traders) */
  crafts: number;
  wildHorses: boolean; coast: boolean; river: boolean;
  has: (kind: string) => boolean;
  knows: (key: string) => boolean;
  /** years since the band first knew a discovery (-1 if it does not): an invention is lived with
   *  for a generation or two before the next one is built on it */
  years: (key: string) => number;
}

export interface TechRule {
  key: string;
  /** chance per day (0 = not possible now) */
  rate: (x: TechCtx) => number;
  /** what happened, in the chronicle: "{name} …" */
  how: (x: TechCtx) => string;
}

const bias = (x: TechCtx, way: keyof typeof W) => 0.5 + 2 * x.ways[W[way]];
/** has the band known `key` for at least `y` years? */
const aged = (x: TechCtx, key: string, y: number) => x.years(key) >= y;
/** the later discoveries come slowly even once possible: about a generation's wait on average */
const SLOW = 0.5;

export const TECH_RULES: TechRule[] = [
  {
    key: 'bronze',
    rate: (x) => SLOW * (!aged(x, 'copper', 20) || !x.knows('copper') || x.knows('bronze') ? 0 : (x.ore & ORE.Tin ? 1 : x.friendsOre & ORE.Tin ? 0.6 : 0) * bias(x, 'craft') / 220),
    how: (x) => (x.ore & ORE.Tin ? 'melted grey tin from the hills into copper, and the metal came out hard and golden: bronze' : `melted tin brought from ${x.tinFrom} into copper: bronze, harder than any copper`),
  },
  {
    // the bronze of those with no tin: copper smelted with arsenic-bearing ore
    key: 'arsenic',
    rate: (x) => SLOW * (!aged(x, 'copper', 25) || !x.knows('copper') || x.knows('bronze') || x.knows('arsenic') || (x.ore | x.friendsOre) & ORE.Tin || x.ways[W.craft] < 0.2 ? 0 : 1 / 350),
    how: () => 'smelted copper with a grey ore that smelled of garlic in the fire: harder metal, though the smiths grow sick',
  },
  {
    key: 'wheel',
    rate: (x) => SLOW * (!aged(x, 'ard', 20) || !x.knows('ard') || x.knows('wheel') || !(x.oxen || x.knows('riding')) || x.land.flat < 0.35 || x.land.timber < 0.08 ? 0 : 1 / 250),
    how: () => 'cut wheels from a trunk, set them on an axle under a box and yoked the oxen to it: a cart',
  },
  {
    key: 'riding',
    rate: (x) => SLOW * (!aged(x, 'herding', 15) || !x.knows('herding') || x.knows('riding') || !x.wildHorses || (x.ways[W.herd] < 0.25 && x.herdKey !== 'horse') ? 0 : (x.herdKey === 'horse' ? 2 : 1) / 300),
    how: () => 'caught a young wild horse, gentled it through a winter and got up on its back',
  },
  {
    key: 'sail',
    rate: (x) => SLOW * (!aged(x, 'canoe', 30) || !aged(x, 'weaving', 10) || !x.knows('canoe') || !x.knows('weaving') || x.knows('sail') || !x.coast || x.ways[W.sea] < 0.2 ? 0 : bias(x, 'sea') / 250),
    how: () => 'raised a square of woven cloth on a pole in a canoe and let the wind carry it out over the sea',
  },
  {
    key: 'salt',
    rate: (x) => SLOW * (!aged(x, 'pottery', 15) || !x.knows('pottery') || x.knows('salt') || !(x.ore & ORE.Salt) ? 0 : 1 / 200),
    how: () => 'boiled sea brine in clay pans until white salt was left: meat and fish packed in it keep for a year',
  },
  {
    key: 'cheese',
    rate: (x) => SLOW * (!aged(x, 'milking', 10) || !x.knows('milking') || x.knows('cheese') || x.herdN < 6 ? 0 : 1 / 250),
    how: () => 'curdled milk with a calf\'s stomach and pressed the curd: milk that keeps through the winter',
  },
  {
    key: 'brewing',
    rate: (x) => SLOW * (!aged(x, 'sowing', 15) || !x.knows('pottery') || !x.knows('sowing') || x.knows('brewing') || x.fields < 4 ? 0 : 1 / 300),
    how: () => 'left soaked grain in a pot by the fire until it sprouted and frothed: ale',
  },
  {
    key: 'tally',
    rate: (x) => SLOW * (!aged(x, 'granary', 15) || !x.knows('granary') || x.knows('tally') || x.store < 5 ? 0 : (x.chief || x.has('shrine') || x.ways[W.trade] > 0.35 ? 1 : 0.3) / 300),
    how: (x) => (x.chief ? 'cut notches in a stick for every basket the households owe the chief' : 'kept count of the store and of debts with notched sticks and clay tokens'),
  },
  {
    key: 'writing',
    rate: (x) => SLOW * (!aged(x, 'tally', 40) || !x.knows('tally') || x.knows('writing') || x.size < 45 || !(x.ways[W.trade] > 0.3 || x.has('temple') || x.chief) ? 0 : 1 / 600),
    how: () => 'made signs for words, not only for numbers: what is known can now be kept when the knower dies',
  },
  {
    key: 'temple',
    rate: (x) => SLOW * (!aged(x, 'shrine', 25) || !x.knows('shrine') || x.knows('temple') || x.size < (x.holy ? 30 : 45) || x.ways[W.faith] < 0.25 ? 0 : (x.holy ? 2 : 1) * bias(x, 'faith') / 300), // a holy place draws pilgrims and offerings
    how: () => 'raised a great house for the gods over the old shrine, and keepers to tend it',
  },
  {
    key: 'market',
    rate: (x) => SLOW * (!aged(x, 'houses', 30) || x.knows('market') || x.houses < 4 || x.friends < 2 || x.size < 35 || x.ways[W.trade] < 0.3 ? 0 : bias(x, 'trade') * (1 + 0.4 * Math.min(4, x.partners ?? 0)) / 300),
    how: () => 'set a day each month when the neighbours bring their goods to one place: a market',
  },
  {
    key: 'walls',
    rate: (x) => SLOW * (!aged(x, 'palisade', 20) || !x.knows('palisade') || x.knows('walls') || x.land.stone < 0.12 || !(x.ways[W.war] > 0.25 || x.raided) ? 0 : 1 / 250),
    how: () => 'built a wall of dry stone round the houses in place of the rotting stakes, with a gate of timber',
  },
  {
    key: 'irrigation',
    rate: (x) => SLOW * (!aged(x, 'sowing', 25) || !x.knows('sowing') || x.knows('irrigation') || x.land.dry < 0.2 || !x.river || x.fields < 3 ? 0 : 1 / 250),
    how: () => 'dug a ditch from the river to the fields and let the water in when the ground cracked',
  },
  {
    key: 'terraces',
    rate: (x) => SLOW * (!aged(x, 'sowing', 25) || !x.knows('sowing') || x.knows('terraces') || x.land.flat > 0.45 || x.fields < 3 || x.size < 30 ? 0 : 1 / 300),
    how: () => 'walled a step into the hillside and levelled the earth behind it: a field where there was only slope',
  },
  {
    key: 'streets',
    rate: (x) => SLOW * (!(aged(x, 'temple', 20) || aged(x, 'chiefs', 30)) || x.knows('streets') || x.size < 60 || !(x.chief || x.has('temple')) ? 0 : 1 / 400),
    how: (x) => (x.chief ? 'had the new houses set in rows along two lanes that cross at the chief\'s hall' : 'set the new houses in rows along lanes that meet at the temple'),
  },
  // ── era 6: iron and the classical world ──
  {
    // iron needs a furnace hotter than copper's (the kiln line) and smiths who know metal; the ore is
    // common (bog iron in the marshes, red hill stone), so once found it reaches everyone
    key: 'iron',
    rate: (x) => SLOW * (x.knows('iron') || !aged(x, 'kiln', 30) || !(aged(x, 'bronze', 20) || aged(x, 'arsenic', 20) || aged(x, 'copper', 45)) || !((x.ore | x.friendsOre) & ORE.Iron) ? 0 : (x.ore & ORE.Iron ? 1 : 0.5) * bias(x, 'craft') / 300),
    how: (x) => (x.ore & ORE.Iron ? 'roasted red ore from the bog in a tall clay furnace and beat the glowing bloom on stone: iron, harder than bronze and found everywhere' : 'smelted red ore carried from a neighbour\'s hills: iron, harder than bronze'),
  },
  {
    // a trading people's shortcut: a sign per sound, so that merchants (not only scribes) can write
    key: 'alphabet',
    rate: (x) => SLOW * (x.knows('alphabet') || !aged(x, 'writing', 30) || !(x.ways[W.trade] > 0.3 || x.ways[W.sea] > 0.35) || !(x.has('market') || x.knows('sail')) ? 0 : bias(x, 'trade') / 400),
    how: () => 'made a sign for each sound of the tongue, a couple of dozen in all: now a trader can write, not only the scribes',
  },
  {
    key: 'law',
    rate: (x) => SLOW * (x.knows('law') || !aged(x, 'writing', 20) || x.size < 60 || !(x.chief || x.polity) ? 0 : 1 / 450),
    how: (x) => (x.chief ? 'had the customs of the people written down and set up where all could see them, and judges to keep them' : 'wrote down the customs and chose judges to keep them'),
  },
  {
    key: 'coinage',
    rate: (x) => SLOW * (x.knows('coinage') || !aged(x, 'market', 20) || !(x.knows('bronze') || x.knows('iron') || x.knows('arsenic') || x.knows('copper')) || !(x.chief || x.polity) ? 0 : bias(x, 'trade') / 400),
    how: (x) => (x.chief ? 'struck small pieces of metal of one weight with the ruler\'s mark: money' : 'cast small rings of metal of one weight to pay with at the market: money'),
  },
  {
    key: 'mill',
    rate: (x) => SLOW * (x.knows('mill') || !aged(x, 'wheel', 20) || !x.knows('grinding') || !x.river || x.fields < 4 ? 0 : 1 / 350),
    how: () => 'set a wheel with paddles in the river and geared it to a millstone: the water grinds the grain',
  },
  {
    key: 'harbour',
    rate: (x) => SLOW * (x.knows('harbour') || !aged(x, 'sail', 20) || !x.coast || x.size < 50 || !(x.has('market') || x.has('temple') || x.chief) ? 0 : bias(x, 'sea') / 350),
    how: () => 'built a quay of stone out into the sea and a breakwater against the storms: ships can come in any weather',
  },
  {
    // crowded towns of streets and walls drink their own filth; clean water from the hills ends the worst fevers
    key: 'aqueduct',
    rate: (x) => SLOW * (x.knows('aqueduct') || !aged(x, 'streets', 20) || x.size < 80 || x.land.stone < 0.08 || !(x.knows('walls') || x.knows('terraces')) ? 0 : 1 / 400),
    how: () => 'led clean water down from the hills in stone channels to the middle of the town, and dug drains for the filth',
  },
  {
    // learning for its own sake needs letters, food to spare and years without war
    key: 'school',
    rate: (x) => SLOW * (x.knows('school') || !aged(x, 'alphabet', 15) || x.size < 60 || x.store < 2 || !x.peace ? 0 : 1 / 450),
    how: () => 'set the children to learn their letters and numbers together under a master; the elders argue about why the world is as it is',
  },
  // ── era 7: the medieval world ──
  {
    // heavy clay needs an iron share, a mouldboard and a big team: worth it only with many fields on the flat
    key: 'heavyPlough',
    rate: (x) => SLOW * (x.knows('heavyPlough') || !aged(x, 'iron', 30) || !x.knows('ard') || x.fields < 6 || x.land.flat < 0.35 || !(x.oxen || x.knows('riding')) ? 0 : 1 / 400),
    how: () => 'fitted an iron share and a board that turns the sod to a big plough, and yoked eight oxen to it: the heavy clay of the valley can be farmed',
  },
  {
    // the herd's dung keeps a resting field fertile; a farming people with many fields and beasts learns to rotate them
    key: 'rotation',
    rate: (x) => SLOW * (x.knows('rotation') || !(aged(x, 'heavyPlough', 10) || aged(x, 'ard', 60)) || x.fields < 8 || x.herdN < 6 ? 0 : bias(x, 'field') / 450),
    how: () => 'worked the fields in turn, one sown in autumn, one in spring and one left to the herd: the soil no longer tires',
  },
  {
    key: 'windmill',
    rate: (x) => SLOW * (x.knows('windmill') || !aged(x, 'wheel', 30) || !x.knows('grinding') || x.fields < 6 || (x.river && x.knows('mill')) || !(x.land.flat > 0.4 || x.coast) ? 0 : 1 / 400),
    how: () => 'built a tower with four great sails that turn in the wind and grind the grain: flour without a river',
  },
  {
    key: 'castle',
    rate: (x) => SLOW * (x.knows('castle') || !aged(x, 'walls', 40) || !x.knows('iron') || !x.chief || !(x.ways[W.war] > 0.3 || x.raided) || x.land.stone < 0.1 ? 0 : bias(x, 'war') / 450),
    how: () => 'raised a keep of stone on the height with towers and a ditch: the lord and his fighters hold the land from it',
  },
  {
    key: 'monastery',
    rate: (x) => SLOW * (x.knows('monastery') || !aged(x, 'temple', 40) || !(x.knows('alphabet') || aged(x, 'writing', 60)) || x.ways[W.faith] < 0.35 ? 0 : bias(x, 'faith') / 450),
    how: () => 'some gave up house and family to live apart and serve the gods: they copy the old writings and take in the sick',
  },
  {
    key: 'guild',
    rate: (x) => SLOW * (x.knows('guild') || !aged(x, 'coinage', 20) || x.crafts < 3 || x.size < 70 ? 0 : bias(x, 'craft') / 450),
    how: () => 'the masters of each craft swore an oath together: who may work, how apprentices are trained, what is a fair price',
  },
  {
    // a lodestone needle: needs iron to magnetise and sailors who go far enough to need it
    key: 'compass',
    rate: (x) => SLOW * (x.knows('compass') || !aged(x, 'harbour', 20) || !x.knows('iron') || x.ways[W.sea] < 0.3 ? 0 : bias(x, 'sea') / 450),
    how: () => 'floated a needle rubbed on lodestone in a bowl of water: it points the same way whatever the sky, and the ships sail out of sight of land',
  },
  {
    key: 'printing',
    rate: (x) => SLOW * (x.knows('printing') || !aged(x, 'alphabet', 60) || !aged(x, 'school', 30) || !x.knows('coinage') || !(x.knows('iron') || x.knows('bronze')) ? 0 : 1 / 600),
    how: () => 'cast each letter in metal, set them in a frame, inked them and pressed paper on them: the same page, again and again',
  },
  // ── era 8: the early modern world ──
  {
    // saltpetre scraped from dung heaps and byres, charcoal from the woods; found by tinkering scholars or smiths
    key: 'gunpowder',
    rate: (x) => SLOW * (x.knows('gunpowder') || !aged(x, 'iron', 60) || !(x.knows('monastery') || x.knows('school')) || x.herdN < 6 || x.land.timber < 0.05 ? 0 : (0.5 + x.ways[W.war] + x.ways[W.craft]) / 500),
    how: () => 'ground saltpetre from the dung heaps with charcoal and sulphur: the powder flashes and bursts, and an iron tube of it throws a ball through a wall',
  },
  {
    key: 'oceanShips',
    rate: (x) => SLOW * (x.knows('oceanShips') || !aged(x, 'compass', 20) || !x.knows('harbour') || x.land.timber < 0.08 ? 0 : bias(x, 'sea') / 450),
    how: () => 'built deep-bellied ships with three masts that sail against the wind: no sea is too wide now',
  },
  {
    key: 'banking',
    rate: (x) => SLOW * (x.knows('banking') || !aged(x, 'coinage', 40) || !x.knows('guild') || !(x.knows('alphabet') || x.knows('writing')) ? 0 : bias(x, 'trade') / 450),
    how: () => 'the moneychangers lent at interest and paid by written letter between towns: trade on credit',
  },
  {
    // asking and testing needs readers, printed books, schools and some quiet years
    key: 'science',
    rate: (x) => SLOW * (x.knows('science') || !aged(x, 'printing', 20) || !x.knows('school') || !x.peace ? 0 : 1 / 500),
    how: () => 'measured and tried instead of quoting the old books, and printed what they found for others to test: science',
  },
  {
    key: 'army',
    rate: (x) => SLOW * (x.knows('army') || !(x.polity === 'crown' || x.polity === 'empire') || !aged(x, 'coinage', 30) || x.size < 100 ? 0 : (0.5 + x.ways[W.war]) / 450),
    how: () => 'paid soldiers the year round from the taxes, drilled them and armed them alike: a standing army answering to the crown',
  },
  {
    key: 'manufactory',
    rate: (x) => SLOW * (x.knows('manufactory') || !aged(x, 'guild', 30) || !x.knows('coinage') || !(x.knows('mill') || x.knows('windmill')) || x.size < 100 ? 0 : bias(x, 'craft') / 500),
    how: () => 'set many hands under one roof by the mill, each doing one step of the work: cloth and nails by the cartload',
  },
  {
    // the lords and the crown hedge the common land for sheep and their own farms
    key: 'enclosure',
    rate: (x) => SLOW * (x.knows('enclosure') || !aged(x, 'rotation', 30) || x.herdN < 12 || !(x.polity === 'feudal' || x.polity === 'crown' || x.polity === 'empire') ? 0 : 1 / 450),
    how: () => 'hedged the common fields into private holdings for sheep and better farming: more food from the land, and families turned off it',
  },
];
