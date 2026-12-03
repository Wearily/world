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

export const K = Object.fromEntries(KNOWLEDGE.map((d, i) => [d.key, 1 << i])) as Record<string, number>;
export const START_KNOWLEDGE = KNOWLEDGE.reduce((m, d, i) => (d.start ? m | (1 << i) : m), 0);

export const knows = (mask: number, bit: number) => (mask & bit) !== 0;
export const knowledgeNames = (mask: number) => KNOWLEDGE.filter((_, i) => mask & (1 << i)).map((d) => d.name);

export const K2 = Object.fromEntries(KNOWLEDGE2.map((d, i) => [d.key, 1 << i])) as Record<string, number>;
/** Every discovery, both masks: index k < KNOWLEDGE.length is bit k of `knows`, the rest bits of `knows2`. */
export const ALL_KNOWLEDGE: Discovery[] = [...KNOWLEDGE, ...KNOWLEDGE2];
export const kWord = (k: number) => (k < KNOWLEDGE.length ? 0 : 1);
export const kBit = (k: number) => 1 << (k < KNOWLEDGE.length ? k : k - KNOWLEDGE.length);
