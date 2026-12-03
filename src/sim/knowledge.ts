// Knowledge: things a person can know. Pure data plus bit helpers.
//
// Knowledge lives in people, not in "the band": it is discovered by doing (a small chance
// while doing the related work), taught at the evening fire, and lost when the last person
// who knows it dies untaught. A person's knowledge is two 32-bit masks: `knows` for KNOWLEDGE
// (the band and camp eras) and `knows2` for KNOWLEDGE2 (the hamlet era on). ALL_KNOWLEDGE indexes both.

export interface Discovery {
  key: string;
  name: string;
  /** how it is usually found (shown in logs) */
  how: string;
  /** known by the founding band */
  start: boolean;
}

export const KNOWLEDGE: Discovery[] = [
  { key: 'knapping', name: 'Stone knapping', how: 'striking stones to get a sharp edge', start: true },
  { key: 'carryFire', name: 'Carrying fire', how: 'keeping embers alive in moss and a horn', start: true },
  { key: 'windbreak', name: 'Windbreaks', how: 'piling branches against the wind', start: true },
  { key: 'fireMaking', name: 'Fire-making', how: 'sparks from flint struck on stone, caught in dry tinder', start: false },
  { key: 'spear', name: 'Hafted spear', how: 'binding a sharp stone to a long stick', start: false },
  { key: 'fishing', name: 'Fishing', how: 'grabbing and spearing fish in the shallows', start: true },
  { key: 'fishHook', name: 'Bone hooks and lines', how: 'a bent sliver of bone on a fibre line', start: false },
  { key: 'iceFishing', name: 'Ice fishing', how: 'breaking a hole in the lake ice and fishing through it', start: false },
  { key: 'swimming', name: 'Swimming', how: 'striking out across deep water instead of wading', start: false },
  { key: 'climbing', name: 'Climbing with ropes', how: 'twisting fibre into rope and using it on rock faces', start: false },
  { key: 'snowshoes', name: 'Snowshoes', how: 'lacing branches and hide into frames that ride on deep snow', start: false },
  { key: 'leanTo', name: 'Lean-tos', how: 'leaning poles against a ridge pole and thatching them with boughs', start: true },
  { key: 'hideTent', name: 'Hide tents', how: 'stretching scraped hides over a cone of poles', start: false },
  { key: 'drying', name: 'Drying meat', how: 'hanging strips of meat on a rack in smoke and wind so it keeps for months', start: false },
  { key: 'diggingStick', name: 'Digging stick', how: 'a fire-hardened stick to prise out roots and tubers', start: false },
  { key: 'baskets', name: 'Baskets', how: 'weaving grass and bark into carriers', start: false },
  { key: 'cordage', name: 'Cordage', how: 'twisting plant fibre and sinew into string', start: false },
  { key: 'snares', name: 'Snares', how: 'string loops set on the runs of small game', start: false },
  { key: 'fishWeir', name: 'Fish weirs', how: 'stakes and brush across a stream to trap fish', start: false },
  { key: 'nets', name: 'Nets', how: 'knotted cord to sweep fish from the water', start: false },
  { key: 'sewnClothing', name: 'Sewn clothing', how: 'hides cut and sewn with sinew into close-fitting clothes', start: false },
  { key: 'caching', name: 'Food caches', how: 'pits lined with bark and stones to keep food for later', start: false },
  { key: 'cookingRoots', name: 'Cooking roots', how: 'roasting roots and seeds in the embers', start: false },
  { key: 'ochre', name: 'Ochre', how: 'grinding red earth for paint, gifts and the dead', start: false },
  // the settling-down era (Mesolithic): richer tools, dogs, a winter home to come back to
  { key: 'bow', name: 'Bow and arrow', how: 'a bent stave and a cord to throw a small spear far and fast', start: false },
  { key: 'dogs', name: 'Dogs', how: 'wolf pups raised at the camp, who hunt and keep watch with the people', start: false },
  { key: 'pitHouse', name: 'Pit houses', how: 'a hollow dug into the ground, roofed with poles and turf: warm all winter', start: false },
  { key: 'grinding', name: 'Grinding stones', how: 'crushing seeds and nuts on a flat stone into meal', start: false },
  { key: 'pottery', name: 'Pottery', how: 'shaping river clay into pots and firing them hard', start: false },
  { key: 'sowing', name: 'Sowing seed', how: 'keeping back the best seed and sowing it in worked ground near home: the first fields', start: false },
  { key: 'tending', name: 'Tending wild plants', how: 'clearing round good stands, replanting roots, scattering seed near home', start: false },
];

/** The hamlet era (early Neolithic): year-round homes, herds, stores. Second mask (`knows2`). */
export const KNOWLEDGE2: Discovery[] = [
  { key: 'houses', name: 'Wattle-and-daub houses', how: 'walls of woven hazel plastered with clay and dung under a thatched roof: a house that stands for a lifetime', start: false },
  { key: 'herding', name: 'Herding', how: 'raising the young of wild beasts by the fire, penning them, and keeping their young in turn', start: false },
  { key: 'granary', name: 'Raised granary', how: 'a store on posts, out of reach of damp and mice', start: false },
  { key: 'milking', name: 'Milking', how: 'drawing milk from penned ewes and cows, and keeping it in pots', start: false },
  { key: 'palisade', name: 'Palisades', how: 'a ring of sharpened stakes round the houses and the pen, with one way in', start: false },
  { key: 'monuments', name: 'Standing stones', how: 'a great stone raised over the graves of the ancestors: a place the bands come back to', start: false },
  // the village era (later Neolithic and the Copper Age)
  { key: 'kiln', name: 'Kilns', how: 'a domed oven of clay that fires pots harder than any hearth: jars that keep the damp and mice out', start: false },
  { key: 'longhouse', name: 'Longhouses', how: 'a long hall of posts and thatch where a whole family line lives under one roof', start: false },
  { key: 'ard', name: 'The ard', how: 'a forked branch dragged by a pair of oxen to scratch the fields open: more ground sown with less work', start: false },
  { key: 'weaving', name: 'Spinning and weaving', how: 'twisting wool and flax into thread and weaving it on a loom: warm cloth', start: false },
  { key: 'well', name: 'Wells', how: 'a shaft dug down to the water and lined with wood: water in the middle of the village', start: false },
  { key: 'copper', name: 'Copper working', how: 'melting green stone in a hot fire until bright metal runs out: axes that hold an edge', start: false },
  { key: 'shrine', name: 'Shrines', how: 'a ring of stones and a house for the spirits where the ancestors are honoured', start: false },
  { key: 'chiefs', name: 'Chiefs', how: 'one family set over the others, its head followed by an heir; small neighbours bring gifts in tribute', start: false },
  { key: 'herbs', name: 'Healing herbs', how: 'learning which barks, roots and leaves ease a fever, and keeping the sick apart', start: false },
  { key: 'canoe', name: 'Dugout canoes', how: 'burning and scraping out a big log into a boat, to paddle out over deep water', start: false },
];

/**
 * Era 5 on (docs/PROGRESSION.md §4): the Bronze Age and its branches. Stored in further words
 * (`Society.kx`), found by the rules in tech.ts, each with a cause in the land, the band's ways or
 * its neighbours. Not every people finds every one: some are alternatives, some need what only
 * some islands hold (tin, horses, coal).
 */
export const TECH: Discovery[] = [
  { key: 'bronze', name: 'Bronze', how: 'melting a little tin into copper: a metal hard enough for blades and axes', start: false },
  { key: 'arsenic', name: 'Arsenical copper', how: 'smelting copper with grey ore that hardens it (and poisons the smith)', start: false },
  { key: 'wheel', name: 'The wheel and cart', how: 'solid wooden wheels on an axle under a box, drawn by oxen', start: false },
  { key: 'riding', name: 'Riding', how: 'breaking a horse to carry a rider', start: false },
  { key: 'sail', name: 'Sail', how: 'a square of woven cloth on a mast, to cross open water with the wind', start: false },
  { key: 'salt', name: 'Salt-making', how: 'boiling sea brine in clay pans until the salt is left: meat and fish that keep', start: false },
  { key: 'cheese', name: 'Cheese', how: 'curdling milk and pressing it: milk that keeps through the winter', start: false },
  { key: 'brewing', name: 'Brewing', how: 'letting soaked grain sprout and ferment in pots: ale for feasts', start: false },
  { key: 'tally', name: 'Tally marks', how: 'notches and tokens to count what goes into the store and who owes what', start: false },
  { key: 'writing', name: 'Writing', how: 'signs for words pressed into clay or cut in wood: what is known need not die with the knower', start: false },
  { key: 'temple', name: 'Temples', how: 'a great house for the gods, with keepers who tend it and the stores given to it', start: false },
  { key: 'market', name: 'Markets', how: 'a set day and place where neighbours come to trade', start: false },
  { key: 'walls', name: 'Stone walls', how: 'a ring of dry stone walls and a gate, in place of stakes', start: false },
  { key: 'irrigation', name: 'Irrigation', how: 'ditches led from the river to the fields: crops through a dry summer', start: false },
  { key: 'terraces', name: 'Terraces', how: 'walls built across a slope and the earth levelled behind them: fields on the hillside', start: false },
  { key: 'streets', name: 'Laid-out streets', how: 'houses set in rows along lanes that cross at the middle', start: false },
  // the iron age and the classical world (docs/PROGRESSION.md era 6)
  { key: 'iron', name: 'Iron', how: 'red ore from bog or hill roasted in a clay furnace and the bloom beaten out: a metal anyone can have', start: false },
  { key: 'alphabet', name: 'The alphabet', how: 'a sign for each sound, not each word: few enough that anyone can learn to read', start: false },
  { key: 'law', name: 'Written law', how: 'the customs written down, and a judge to say what they mean: quarrels settled by the law, not the fist', start: false },
  { key: 'coinage', name: 'Coinage', how: 'metal pieces of a set weight, stamped by the ruler: anything can be bought with them', start: false },
  { key: 'mill', name: 'The water mill', how: 'a wheel turned by the river grinding the grain: the day\'s grinding done by water', start: false },
  { key: 'harbour', name: 'Harbours', how: 'a stone quay and a sheltered mooring: ships come and go in any weather', start: false },
  { key: 'aqueduct', name: 'Aqueducts', how: 'clean water led from the hills in channels, and the filth carried away: fewer fevers in a crowded town', start: false },
  { key: 'school', name: 'Schools', how: 'children taught their letters and numbers together, and men who argue about why things are as they are', start: false },
  // the medieval world (docs/PROGRESSION.md era 7)
  { key: 'heavyPlough', name: 'The heavy plough', how: 'an iron share and a mouldboard that turns the heavy clay, drawn by a team of oxen', start: false },
  { key: 'rotation', name: 'Crop rotation', how: 'the fields worked in turn, one left to rest and grazed by the herd: the soil keeps its strength', start: false },
  { key: 'windmill', name: 'The windmill', how: 'sails on a tower turning the millstone: flour where no river runs', start: false },
  { key: 'castle', name: 'Castles', how: 'a stone keep and towers where a lord and his fighters hold the land round about', start: false },
  { key: 'monastery', name: 'Monasteries', how: 'a house of those who give their lives to the gods: they copy the old writings and nurse the sick', start: false },
  { key: 'guild', name: 'Guilds', how: 'the masters of each craft bound together: they train apprentices and keep the work good', start: false },
  { key: 'compass', name: 'The compass', how: 'a needle of lodestone that always points one way: ships cross open sea out of sight of land', start: false },
  { key: 'printing', name: 'Printing', how: 'letters cut in metal, inked and pressed: a hundred books in the time it took to copy one', start: false },
  // the early modern world (docs/PROGRESSION.md era 8)
  { key: 'gunpowder', name: 'Gunpowder', how: 'saltpetre from dung heaps, charcoal and sulphur ground together: a powder that bursts, and guns that bring down walls', start: false },
  { key: 'oceanShips', name: 'Ocean ships', how: 'deep hulls, several masts and sails to beat against the wind: ships that cross any sea', start: false },
  { key: 'banking', name: 'Banking', how: 'money lent at interest and paid by written order: a merchant can trade far beyond his own purse', start: false },
  { key: 'science', name: 'Science', how: 'questions settled by measuring and trying, written down and printed for others to test', start: false },
  { key: 'army', name: 'A standing army', how: 'soldiers paid all year from the taxes, drilled and armed by the crown', start: false },
  { key: 'manufactory', name: 'Manufactories', how: 'many hands under one roof, each doing one step of the work, driven by the mill', start: false },
  { key: 'enclosure', name: 'Enclosure', how: 'the common fields hedged into private holdings for sheep and better farming: more food, and families with no land', start: false },
];

export const K = Object.fromEntries(KNOWLEDGE.map((d, i) => [d.key, 1 << i])) as Record<string, number>;
export const START_KNOWLEDGE = KNOWLEDGE.reduce((m, d, i) => (d.start ? m | (1 << i) : m), 0);

export const knows = (mask: number, bit: number) => (mask & bit) !== 0;
export const knowledgeNames = (mask: number) => KNOWLEDGE.filter((_, i) => mask & (1 << i)).map((d) => d.name);

export const K2 = Object.fromEntries(KNOWLEDGE2.map((d, i) => [d.key, 1 << i])) as Record<string, number>;
/** Every discovery, both masks: index k < KNOWLEDGE.length is bit k of `knows`, the rest bits of `knows2`. */
export const ALL_KNOWLEDGE: Discovery[] = [...KNOWLEDGE, ...KNOWLEDGE2, ...TECH];
const T0 = KNOWLEDGE.length + KNOWLEDGE2.length;
/** which 32-bit word holds discovery k: 0 = `knows`, 1 = `knows2`, 2+ = `kx` words (TECH) */
export const kWord = (k: number) => (k < KNOWLEDGE.length ? 0 : k < T0 ? 1 : 2 + Math.floor((k - T0) / 32));
export const kBit = (k: number) => 1 << (k < KNOWLEDGE.length ? k : k < T0 ? k - KNOWLEDGE.length : (k - T0) % 32);
/** words of `kx` per person (TECH and later lists): room for 128 */
export const KX = 4;
/** index into ALL_KNOWLEDGE of a TECH key */
export const T = Object.fromEntries(TECH.map((d, i) => [d.key, T0 + i])) as Record<string, number>;
/** any discovery's index in ALL_KNOWLEDGE, by key */
export const KI = Object.fromEntries(ALL_KNOWLEDGE.map((d, i) => [d.key, i])) as Record<string, number>;
