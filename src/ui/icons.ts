// UI icons: 12x12 pixel drawings, made in code like everything else, with the usual dark outline.
// icon(kind) returns a data URL (cached). Kinds cover the menu, needs, chronicle events, and one
// per discovery (KNOWLEDGE_ICON maps knowledge keys to kinds; unknown keys get a generic spark).

import { Painter, hex } from '../render/sprites/painter';
import type { RGBA } from '../render/sprites/pixelArt';

const C = (h: string): RGBA => hex(h);
const ink = C('#2b1d16'), wood = C('#8a5a32'), woodD = C('#5a3a22'), woodL = C('#b07a44');
const stone = C('#a29c94'), stoneD = C('#6f6a64'), flint = C('#7a8088'), red = C('#a8343c'), redL = C('#e06060');
const ochre = C('#d08a2a'), gold = C('#e8c050'), flame = C('#e8822c'), moss = C('#6a8a3a'), mossD = C('#4a6a2a');
const sky = C('#4a7aa0'), skyL = C('#9ccaf0'), paper = C('#f2e2b6'), hide = C('#c8a878'), hideD = C('#a8885c');
const skin = C('#d9a477'), snow = C('#eef4f8'), meat = C('#9c3c30'), bone = C('#ece4d2'), grey = C('#8a8680');

type Pt = [number, number];
const pts = (p: Painter, list: Pt[], c: RGBA) => { for (const [x, y] of list) p.set(x, y, c); };
/** Paint a 12x12 text grid: each char is a palette key, '.' is empty. */
const grid = (p: Painter, rows: string[], pal: Record<string, RGBA>) => { rows.forEach((row, y) => [...row].forEach((ch, x) => { if (pal[ch]) p.set(x, y, pal[ch]); })); };
const flameAt = (p: Painter, x: number, y: number) => {
  pts(p, [[x, y], [x - 1, y + 1], [x, y + 1], [x + 1, y + 1], [x - 2, y + 2], [x - 1, y + 2], [x, y + 2], [x + 1, y + 2], [x + 2, y + 2], [x - 1, y + 3], [x, y + 3], [x + 1, y + 3]], flame);
  pts(p, [[x, y + 2], [x, y + 3]], gold);
};
const person = (p: Painter, x: number, y: number, body: RGBA) => { p.ellipse(x, y, 1.6, 1.6, skin); p.rect(x - 1, y + 2, 3, 4, body); };

const DRAW: Record<string, (p: Painter) => void> = {
  bow: (p) => { for (let y = 1; y <= 10; y++) p.set(Math.round(3 + Math.sin(((y - 1) / 9) * Math.PI) * 4), y, wood); p.line(3, 1, 3, 10, bone); p.line(2, 6, 10, 6, woodL); p.set(10, 6, flint); p.set(11, 6, flint); p.set(2, 5, red); p.set(2, 7, red); },
  dogs: (p) => { p.rect(2, 5, 7, 3, C('#8a6a48')); p.rect(8, 3, 3, 3, C('#8a6a48')); p.set(8, 2, C('#6e5a48')); p.set(11, 5, ink); p.set(1, 4, C('#8a6a48')); p.set(0, 3, C('#8a6a48')); for (const x of [3, 7]) { p.set(x, 8, C('#6e5a48')); p.set(x, 9, C('#6e5a48')); } p.hline(3, 7, 7, C('#c8b090')); },
  pitHouse: (p) => { p.ellipse(6, 9, 5.5, 2, C('#7a5c3e')); for (let y = 3; y <= 9; y++) { const h = Math.sqrt(Math.max(0, 1 - ((9 - y) / 6.5) ** 2)) * 5; p.hline(Math.round(6 - h), Math.round(6 + h), y, y < 6 ? C('#8a9450') : C('#6f7a3a')); } p.rect(5, 7, 2, 2, ink); p.line(5, 3, 4, 1, woodD); p.line(7, 3, 8, 1, woodD); },
  grinding: (p) => { p.ellipse(6, 8, 5, 2.5, stone); p.ellipse(6, 7, 4, 1.4, C('#c2bcb2')); p.ellipse(7, 5, 2.2, 1.3, stoneD); pts(p, [[3, 8], [9, 8], [5, 9]], C('#e8dcb0')); },
  pottery: (p) => { for (let y = 2; y <= 10; y++) { const h = y < 4 ? 2 : y < 6 ? 3 + (y - 4) : y < 9 ? 4 : 3; p.hline(6 - h, 5 + h, y, y % 3 === 0 ? C('#8a4a2a') : C('#b06a3c')); } p.hline(4, 7, 2, C('#8a4a2a')); },
  tending: (p) => { p.hline(1, 10, 10, C('#7a5c3e')); p.hline(2, 9, 9, C('#5a4430')); for (const x of [3, 6, 9]) { p.line(x, 9, x, 5, moss); p.set(x - 1, 5, mossD); p.set(x + 1, 4, moss); p.set(x, 4, mossD); } },
  sowing: (p) => { // a hand scattering seed over furrows
    for (const y of [8, 10]) { p.hline(1, 10, y, C('#7a5c3e')); p.hline(1, 10, y + 1, C('#5a4430')); }
    p.rect(1, 2, 3, 2, hide); p.rect(4, 3, 2, 1, hide); pts(p, [[6, 5], [8, 4], [7, 6], [9, 6], [10, 5]], gold);
  },
  houses: (p) => { // a roundhouse: daub wall, conical thatch, dark door
    for (let y = 1; y <= 6; y++) { const h = Math.round((y - 1) * 0.95); p.hline(6 - h, 5 + h, y, y % 2 ? gold : ochre); }
    p.rect(1, 7, 10, 4, C('#e0cfa8')); p.hline(1, 10, 10, C('#bfa982')); p.rect(5, 8, 2, 3, ink);
  },
  herding: (p) => { // a goat behind a fence rail
    p.ellipse(5, 6, 3.5, 2, C('#e8e0d0')); p.rect(8, 3, 2, 3, C('#e8e0d0')); p.set(8, 2, woodD); p.set(10, 2, woodD);
    p.vline(3, 8, 9, stoneD); p.vline(7, 8, 9, stoneD); p.hline(0, 11, 10, woodL); p.vline(1, 8, 11, woodD); p.vline(10, 8, 11, woodD);
  },
  granary: (p) => { // a little thatched store on four posts
    for (let y = 1; y <= 4; y++) { const h = y + 1; p.hline(6 - h, 5 + h, y, y % 2 ? gold : ochre); }
    p.rect(2, 5, 8, 3, woodL); p.hline(2, 9, 7, wood); for (const x of [2, 4, 7, 9]) p.vline(x, 8, 11, woodD);
  },
  milking: (p) => { // a pot brimming with milk
    for (let y = 4; y <= 10; y++) { const h = y < 6 ? 3 : y < 9 ? 4 : 3; p.hline(6 - h, 5 + h, y, y % 3 === 0 ? C('#8a4a2a') : C('#b06a3c')); }
    p.hline(3, 8, 4, C('#f6f2e8')); p.hline(4, 7, 3, C('#f6f2e8')); p.set(9, 5, C('#f6f2e8')); p.set(9, 6, C('#f6f2e8'));
  },
  palisade: (p) => { // sharpened stakes side by side, lashed
    for (let x = 1; x <= 10; x += 2) { p.set(x, 1 + (x % 4 === 1 ? 0 : 1), woodL); p.vline(x, 2 + (x % 4 === 1 ? 0 : 1), 10, x % 4 === 1 ? wood : woodD); p.vline(x + 1, 3, 10, wood); }
    p.hline(1, 11, 6, C('#3a2616')); p.hline(0, 11, 11, C('#7a5c3e'));
  },
  kiln: (p) => grid(p, [ // a domed clay oven, fire in the mouth, smoke from the top
    '.....g......',
    '......g.....',
    '.....g......',
    '....ccc.....',
    '...cCCCc....',
    '..cCCCCCc...',
    '.cCCCCCCCc..',
    '.cCCkkkCCc..',
    '.cCkfyfkCc..',
    '.cCkffffCc..',
    'dddddddddddd',
    '............'], { c: C('#8a4a2a'), C: C('#b06a3c'), k: ink, f: flame, y: gold, g: grey, d: C('#5a4430') }),
  longhouse: (p) => grid(p, [ // a long hall: a low ridge of thatch over a long wall
    '............',
    '............',
    '...tttttt...',
    '..tTTTTTTt..',
    '.tTTTTTTTTt.',
    'tTTTTTTTTTTt',
    'wwwwwwwwwwww',
    'wWWWWkkWWWWw',
    'wWWWWkkWWWWw',
    'wwwwwkkwwwww',
    '............',
    '............'], { t: ochre, T: gold, w: woodD, W: C('#e0cfa8'), k: ink }),
  ard: (p) => grid(p, [ // a forked ard dragged through a furrow
    '..........y.',
    '.........y..',
    '........y...',
    '.......w....',
    '......w.....',
    '.....w......',
    '....w.......',
    '..wwww......',
    '.w..s.......',
    'dddsdddddddd',
    'DDDDDDDDDDDD',
    '............'], { w: wood, y: woodL, s: flint, d: C('#7a5c3e'), D: C('#5a4430') }),
  weaving: (p) => grid(p, [ // cloth on a loom: warp and weft in two colours
    'ww........ww',
    'wwwwwwwwwwww',
    '.w.rbrbrbrw.',
    '.w.brbrbrbw.',
    '.w.rbrbrbrw.',
    '.w.brbrbrbw.',
    '.w.rbrbrbrw.',
    '.w.k.k.k.kw.',
    '.w.k.k.k.kw.',
    '.w.o.o.o.ow.',
    '.w........w.',
    '............'], { w: wood, r: red, b: C('#e0cfa8'), k: C('#c8b090'), o: stoneD }),
  well: (p) => grid(p, [ // a timber-lined well with a bucket on a rope
    '..wwwwwwww..',
    '..w......w..',
    '..w...r..w..',
    '..w...r..w..',
    '..w..ppp.w..',
    '..w..ppp.w..',
    '.ssssssssss.',
    '.sbbbbbbbbs.',
    '.sbBBBBBBbs.',
    '.ssssssssss.',
    '..ssssssss..',
    '............'], { w: woodD, r: hide, p: wood, s: stone, b: sky, B: skyL }),
  copper: (p) => grid(p, [ // a copper axe head, bright on the bit
    '............',
    '.....ww.....',
    '.....ww.....',
    '..ccccccc...',
    '.cCCCCCCCc..',
    '.cCLLCCCCc..',
    '..cCCCCCCcc.',
    '...ccccCCLc.',
    '.....ww.cc..',
    '.....ww.....',
    '.....ww.....',
    '............'], { w: wood, c: C('#8a4a20'), C: C('#c87a3a'), L: C('#f0b070') }),
  shrine: (p) => grid(p, [ // a ring of stones round a small hut for the spirits
    '............',
    '.....oo.....',
    '....oOOo....',
    '...oOOOOo...',
    '.s.hhhhhh.s.',
    '.S.hhkkhh.S.',
    '.S.hhkkhh.S.',
    'sS........Ss',
    'SS.s....s.SS',
    'dd.S.dd.S.dd',
    'dddddddddddd',
    '............'], { o: ochre, O: gold, h: C('#e0cfa8'), k: ink, s: stone, S: stoneD, d: mossD }),
  chiefs: (p) => grid(p, [ // a chief's headdress: a band of gold with feathers
    '..r..y..r...',
    '..r..y..r...',
    '..rr.y.rr...',
    '...r.y.r....',
    '...rryrr....',
    '.ggggggggg..',
    '.gGGGGGGGg..',
    '.ggggggggg..',
    '..sssssss...',
    '..sesssess..',
    '..sssssss...',
    '...sssss....'], { r: red, y: gold, g: C('#a87a20'), G: gold, s: skin, e: ink }),
  canoe: (p) => grid(p, [ // a dugout on the water with a paddle
    '........p...',
    '.......p....',
    '......p.....',
    '.....p......',
    '............',
    'wwwwwwwwwwww',
    '.LLLLLLLLLL.',
    'LdddddddddddL'.slice(0, 12),
    '.LLLLLLLLLL.',
    'wwbwwwwwbwww',
    'bwwwwbwwwwwb',
    '............'], { p: C('#b08a5a'), w: C('#4a7ab0'), b: C('#7aa8d8'), L: C('#7a5232'), d: C('#4a3020') }),
  bronze: (p) => { // a bronze axe head on a haft
    p.line(2, 10, 8, 4, wood); p.line(3, 10, 9, 4, woodD);
    for (const [x, y] of [[7, 1], [8, 1], [9, 1], [6, 2], [7, 2], [8, 2], [9, 2], [10, 2], [6, 3], [7, 3], [8, 3], [9, 3], [10, 3], [7, 4], [8, 4], [10, 4], [11, 4], [10, 5], [11, 5]] as Pt[]) p.set(x, y, C('#c88a3a'));
    pts(p, [[8, 1], [7, 2], [6, 3]], C('#f0c070'));
  },
  arsenic: (p) => { // a dull copper blade over grey ore with a wisp of smoke
    p.ellipse(6, 9, 4, 2, C('#7a7a72')); pts(p, [[4, 9], [7, 8], [8, 10]], C('#b0b0a8'));
    p.line(3, 6, 9, 3, C('#a86a3a')); p.line(3, 7, 9, 4, C('#8a5a30')); pts(p, [[10, 1], [11, 0], [9, 0]], C('#c8c8b0'));
  },
  wheel: (p) => { // a solid wooden wheel with an axle
    p.ellipse(6, 6, 5, 5, wood); p.ellipse(6, 6, 3.5, 3.5, woodL); p.line(2, 6, 10, 6, woodD); p.ellipse(6, 6, 1.2, 1.2, ink);
  },
  riding: (p) => grid(p, [
    '.....hh.....',
    '.....hh.....',
    '....rrr.....',
    '.....r......',
    '..bbbbbbbm..',
    '.bbbbbbbbmm.',
    '.bbbbbbbb.mm',
    '.b.bb..bb...',
    '.b.b....b...',
    '...b....b...',
    '..kk...kk...',
    '............'], { h: skin, r: red, b: C('#8a5a32'), m: C('#4a3020'), k: ink }),
  sail: (p) => { // a square sail on a canoe
    p.vline(6, 0, 8, woodD); p.rect(2, 1, 8, 6, paper); p.hline(2, 9, 1, woodD); p.rect(2, 4, 8, 1, C('#c8b890'));
    p.hline(1, 10, 9, wood); p.hline(2, 9, 10, woodD); p.hline(0, 11, 11, sky);
  },
  salt: (p) => { // a clay pan of white salt over a fire
    p.rect(1, 5, 10, 3, C('#b06a3c')); p.hline(2, 9, 5, snow); p.hline(3, 8, 4, snow); pts(p, [[4, 3], [6, 3]], snow);
    flameAt(p, 6, 8);
  },
  cheese: (p) => { // a round of cheese with a wedge cut out
    p.ellipse(6, 7, 5, 3, gold); p.ellipse(6, 6, 5, 2, C('#f0d880')); p.line(6, 6, 11, 5, ochre); pts(p, [[4, 7], [7, 8]], ochre);
  },
  brewing: (p) => { // a pot of frothing ale
    for (let y = 3; y <= 10; y++) { const h = y < 5 ? 3 : y < 9 ? 4 : 3; p.hline(6 - h, 5 + h, y, y % 3 === 0 ? C('#8a4a2a') : C('#b06a3c')); }
    p.hline(3, 8, 2, snow); pts(p, [[4, 1], [6, 1], [7, 0]], snow);
  },
  tally: (p) => { // a notched stick and clay tokens
    p.rect(1, 3, 10, 2, woodL); for (const x of [2, 4, 6, 8]) p.set(x, 3, ink); p.set(9, 4, ink);
    p.ellipse(3, 8, 1.4, 1.4, C('#b06a3c')); p.ellipse(7, 8, 1.4, 1.4, C('#b06a3c')); p.rect(9, 7, 2, 2, C('#8a4a2a'));
  },
  writing: (p) => { // a clay tablet with signs
    p.rect(1, 1, 10, 10, C('#c8a070')); p.rect(1, 1, 10, 1, C('#e0c090'));
    for (const y of [3, 6, 9]) for (const x of [2, 4, 7, 9]) if ((x + y) % 3) { p.set(x, y, woodD); p.set(x + 1, y, woodD); }
  },
  temple: (p) => { // a big house for the gods: steps, pillars, a high roof
    for (let y = 0; y <= 3; y++) p.hline(Math.round(5 - y * 1.5), Math.round(6 + y * 1.5), y, y % 2 ? gold : ochre);
    p.hline(0, 11, 4, stoneD); for (const x of [1, 4, 7, 10]) p.vline(x, 5, 9, paper); p.rect(5, 6, 2, 4, ink);
    p.hline(0, 11, 10, stone); p.hline(0, 11, 11, stoneD);
  },
  market: (p) => { // a striped awning over goods
    for (let x = 0; x < 12; x++) p.vline(x, 1, 3, (x >> 1) % 2 ? red : paper); p.vline(1, 4, 9, woodD); p.vline(10, 4, 9, woodD);
    p.rect(2, 7, 8, 3, woodL); pts(p, [[3, 6], [5, 6], [8, 6]], gold); p.set(6, 6, red); p.set(4, 6, C('#6f8a44'));
  },
  walls: (p) => { // a dry-stone wall with a gate
    p.rect(0, 3, 12, 8, stone); for (const y of [5, 7, 9]) p.hline(0, 11, y, stoneD); for (const [x, y] of [[2, 4], [6, 4], [4, 6], [9, 6], [2, 8], [7, 8], [10, 10]] as Pt[]) p.set(x, y, stoneD);
    p.rect(4, 5, 4, 6, woodD); p.vline(6, 5, 10, wood); p.hline(0, 11, 2, C('#c2bcb2'));
  },
  irrigation: (p) => { // a ditch of water between fields
    for (const y of [1, 3, 8, 10]) p.hline(0, 11, y, C('#6f8a44')); for (const y of [2, 9]) p.hline(0, 11, y, C('#8aa850'));
    p.rect(0, 5, 12, 2, sky); p.hline(0, 11, 5, skyL); p.hline(0, 11, 4, C('#7a5c3e')); p.hline(0, 11, 7, C('#7a5c3e'));
  },
  terraces: (p) => { // steps of field down a hillside
    for (let k = 0; k < 4; k++) { const y = Math.round(2 + k * 2.5); p.rect(k * 2, y, 12 - k * 2, 2, k % 2 ? C('#8aa850') : C('#6f8a44')); p.hline(k * 2, 11, y + 2, stoneD); }
  },
  streets: (p) => { // houses in rows along two crossing lanes
    p.rect(0, 5, 12, 2, C('#c8b090')); p.rect(5, 0, 2, 12, C('#c8b090'));
    for (const [x, y] of [[1, 1], [8, 1], [1, 8], [8, 8], [1, 3], [8, 3], [1, 10], [8, 10]] as Pt[]) { p.rect(x, y, 3, 2, ochre); p.hline(x, x + 2, y, C('#8a5a32')); }
  },
  iron: (p) => { // a dark iron sword over a glowing bloom on the anvil stone
    p.rect(1, 9, 10, 2, stoneD); p.ellipse(4, 8, 2, 1.2, C('#e86a2a')); p.set(4, 8, C('#ffd060'));
    p.line(5, 7, 10, 2, C('#5a5e66')); p.line(6, 7, 11, 2, C('#8a909a')); p.line(4, 5, 7, 8, woodD); p.set(11, 1, C('#c8ccd4'));
  },
  alphabet: (p) => { // a strip with a row of letter signs
    p.rect(0, 2, 12, 8, paper); p.hline(0, 11, 2, C('#c8b890')); p.hline(0, 11, 9, C('#c8b890'));
    for (const [x, y] of [[1, 4], [2, 5], [1, 6], [4, 4], [4, 5], [4, 6], [5, 4], [7, 4], [8, 5], [7, 6], [10, 4], [10, 5], [10, 6], [9, 6]] as Pt[]) p.set(x, y, ink);
  },
  law: (p) => { // a pair of scales
    p.vline(6, 1, 10, woodD); p.hline(3, 9, 11, woodD); p.hline(1, 11, 2, ink);
    p.line(1, 2, 0, 6, stoneD); p.line(1, 2, 2, 6, stoneD); p.hline(0, 3, 6, gold);
    p.line(11, 2, 10, 6, stoneD); p.line(11, 2, 12, 6, stoneD); p.hline(9, 11, 6, gold); p.set(6, 0, gold);
  },
  coinage: (p) => { // a stack of stamped coins and one on its face
    for (const y of [9, 7, 5]) { p.ellipse(4, y, 3.4, 1.4, gold); p.hline(1, 7, y + 1, ochre); }
    p.ellipse(8.5, 4, 3, 3, gold); p.ellipse(8.5, 4, 1.8, 1.8, C('#f0d880')); p.set(8, 4, ochre); p.set(9, 3, ochre);
  },
  mill: (p) => { // a paddle wheel turning in a stream beside a little mill house
    p.rect(6, 2, 6, 6, ochre); p.hline(5, 11, 1, C('#8a4a2a')); p.rect(8, 5, 2, 3, ink);
    p.ellipse(3.5, 6.5, 3, 3, wood); p.ellipse(3.5, 6.5, 1, 1, woodD); p.line(0, 6, 7, 7, woodD); p.line(3, 3, 4, 10, woodD);
    p.rect(0, 10, 12, 2, sky); p.hline(0, 11, 10, skyL);
  },
  harbour: (p) => { // a stone quay with a sailing ship moored at it
    p.rect(0, 8, 5, 4, stone); p.hline(0, 4, 8, C('#c2bcb2')); p.rect(5, 9, 7, 3, sky); p.hline(5, 11, 9, skyL);
    p.hline(6, 11, 8, wood); p.hline(7, 10, 7, woodD); p.vline(8, 1, 7, woodD); p.rect(6, 2, 5, 4, paper); p.hline(6, 10, 4, C('#c8b890'));
  },
  aqueduct: (p) => { // arches carrying a water channel
    p.rect(0, 2, 12, 3, stone); p.hline(0, 11, 2, sky); p.hline(0, 11, 1, stoneD);
    for (const x of [0, 4, 8]) { p.rect(x, 5, 1, 7, stone); p.rect(x + 3, 5, 1, 7, stone); }
    for (const x of [1, 5, 9]) { p.hline(x, x + 1, 5, stone); } p.hline(0, 11, 11, stoneD);
  },
  school: (p) => { // an open book with a stylus
    p.rect(1, 3, 5, 7, paper); p.rect(6, 3, 5, 7, paper); p.vline(6, 3, 10, C('#c8b890')); p.hline(1, 11, 10, woodD);
    for (const y of [5, 7]) { p.hline(2, 4, y, ink); p.hline(7, 9, y, ink); } p.line(9, 0, 11, 4, woodD);
  },
  heavyPlough: (p) => { // a heavy wheeled plough with an iron share turning a furrow
    p.rect(0, 9, 12, 3, C('#7a5c3e')); p.hline(0, 11, 9, C('#5a4028'));
    p.line(1, 3, 8, 7, woodD); p.line(1, 4, 8, 8, wood); p.ellipse(2.5, 8, 1.6, 1.6, woodD); p.set(2, 8, woodL);
    p.line(8, 7, 11, 9, C('#8a909a')); p.line(9, 7, 11, 8, C('#c8ccd4')); p.vline(6, 2, 6, woodD);
  },
  rotation: (p) => { // three strips: green crop, golden crop, fallow grazed by a beast
    p.rect(0, 0, 4, 12, C('#6f8a44')); p.rect(4, 0, 4, 12, gold); p.rect(8, 0, 4, 12, C('#8a7a52'));
    for (const y of [2, 5, 8]) { p.set(1, y, C('#8aa850')); p.set(5, y + 1, ochre); }
    p.rect(9, 6, 3, 2, paper); p.set(9, 8, ink); p.set(11, 8, ink); p.set(8, 6, paper);
  },
  windmill: (p) => { // a tower with four sails
    p.rect(4, 6, 4, 6, stone); p.hline(4, 7, 6, stoneD); p.rect(5, 9, 2, 3, woodD);
    p.line(6, 5, 1, 0, woodD); p.line(6, 5, 11, 0, woodD); p.line(6, 5, 1, 10, woodD); p.line(6, 5, 11, 10, woodD);
    pts(p, [[2, 1], [3, 2], [10, 1], [9, 2], [2, 9], [3, 8], [10, 9], [9, 8]], paper); p.set(6, 5, ink);
  },
  castle: (p) => { // a stone keep with crenellations and a gate
    p.rect(1, 4, 10, 8, stone); for (const x of [1, 3, 5, 7, 9]) p.rect(x, 2, 1, 2, stone);
    p.rect(4, 0, 4, 4, stone); p.set(4, 0, C('#c2bcb2')); p.set(6, 0, C('#c2bcb2'));
    p.rect(5, 8, 2, 4, ink); p.set(3, 6, ink); p.set(8, 6, ink); p.hline(0, 11, 11, stoneD); p.set(6, 1, red);
  },
  monastery: (p) => { // a cloister roof with a bell tower and a cross-window
    p.rect(1, 6, 10, 6, paper); for (let y = 0; y < 3; y++) p.hline(1 - y + 2, 10 + y - 2, 5 - y + 0, C('#8a4a2a'));
    p.rect(8, 0, 3, 6, paper); p.hline(8, 10, 0, C('#8a4a2a')); p.set(9, 2, gold);
    p.rect(4, 8, 2, 4, woodD); p.set(2, 8, ink); p.vline(7, 7, 9, ink); p.hline(6, 8, 8, ink);
  },
  guild: (p) => { // a hanging guild sign: hammer and key crossed
    p.hline(0, 11, 1, woodD); p.vline(3, 1, 3, ink); p.vline(9, 1, 3, ink); p.rect(1, 3, 10, 8, woodL); p.rect(2, 4, 8, 6, wood);
    p.line(3, 9, 8, 5, C('#c8ccd4')); p.rect(7, 4, 2, 2, C('#8a909a')); p.line(3, 5, 8, 9, gold); p.set(3, 5, gold); p.set(2, 5, gold);
  },
  compass: (p) => { // a needle in a round case
    p.ellipse(6, 6, 5, 5, woodD); p.ellipse(6, 6, 4, 4, paper); p.line(6, 2, 6, 6, red); p.line(6, 6, 6, 10, ink);
    p.set(5, 5, red); p.set(7, 5, red); p.set(5, 7, ink); p.set(7, 7, ink); p.set(2, 6, stoneD); p.set(10, 6, stoneD);
  },
  printing: (p) => { // a press: a screw and a platen over a printed page
    p.vline(1, 0, 11, woodD); p.vline(10, 0, 11, woodD); p.hline(1, 10, 0, woodD); p.vline(6, 1, 4, C('#8a909a'));
    p.rect(3, 4, 6, 1, wood); p.rect(2, 7, 8, 4, paper); for (const y of [8, 9, 10]) p.hline(3, 8, y, y % 2 ? ink : C('#6a6a6a'));
  },
  gunpowder: (p) => { // a cannon on a wheeled carriage with a puff of smoke
    p.ellipse(3, 9, 2.4, 2.4, woodD); p.ellipse(3, 9, 1, 1, wood); p.line(2, 8, 9, 4, C('#3a3e46')); p.line(2, 9, 9, 5, C('#5a5e66')); p.line(3, 9, 9, 6, C('#3a3e46'));
    p.rect(1, 9, 7, 2, wood); p.ellipse(10, 3, 1.6, 1.4, C('#c8c8c0')); p.ellipse(11, 1.5, 1, 1, C('#e0e0d8')); p.set(10, 4, C('#f0a040'));
  },
  oceanShips: (p) => { // a three-masted ship on waves
    p.hline(0, 11, 11, sky); p.hline(1, 10, 10, skyL);
    for (let x = 1; x <= 10; x++) p.vline(x, x < 3 || x > 8 ? 7 : 8, 9, x % 2 ? wood : woodD); p.hline(1, 10, 7, woodD);
    for (const [x, h] of [[3, 3], [6, 0], [9, 3]] as Pt[]) { p.vline(x, h, 7, woodD); p.rect(x - 1, h + 1, 3, 4, paper); }
    p.set(6, 0, red);
  },
  banking: (p) => { // a counting table: coins, a ledger and a written note
    p.rect(0, 7, 12, 2, woodL); p.vline(1, 9, 11, woodD); p.vline(10, 9, 11, woodD);
    p.rect(1, 2, 5, 5, paper); for (const y of [3, 5]) p.hline(2, 4, y, ink);
    for (const [x, y] of [[8, 6], [9, 5], [8, 4]] as Pt[]) { p.ellipse(x, y, 1.6, 0.8, gold); } p.set(11, 6, gold); p.set(10, 3, ochre);
  },
  science: (p) => { // a lens over a printed sheet and a glass flask
    p.rect(0, 6, 7, 6, paper); for (const y of [7, 9, 11]) p.hline(1, 5, y, ink);
    p.ellipse(4, 4, 3, 3, ink); p.ellipse(4, 4, 2, 2, skyL); p.line(6, 6, 7, 8, woodD);
    p.vline(10, 1, 4, C('#c8d8e0')); p.ellipse(10, 8, 2, 2.5, C('#c8d8e0')); p.ellipse(10, 9, 1.4, 1.2, C('#6fb070'));
  },
  army: (p) => { // a rank of soldiers with pikes
    for (const x of [1, 4, 7, 10]) { p.rect(x, 6, 2, 4, red); p.set(x, 5, skin); p.set(x + 1, 5, skin); p.set(x, 4, ink); p.set(x + 1, 4, ink); p.vline(x, 10, 11, ink); p.vline(x + 1, 0, 9, woodD); p.set(x + 1, 0, C('#c8ccd4')); }
  },
  manufactory: (p) => { // a long workshop with a chimney and a water wheel
    p.rect(1, 5, 10, 6, ochre); p.hline(0, 11, 4, C('#8a4a2a')); for (const x of [2, 5, 8]) p.rect(x, 7, 2, 2, C('#f0d060'));
    p.rect(9, 1, 2, 4, stoneD); p.set(10, 0, C('#c8c8c0')); p.ellipse(1, 9, 2, 2, woodD); p.hline(0, 11, 11, sky);
  },
  enclosure: (p) => { // hedged fields with sheep, and a family walking away
    p.rect(0, 0, 12, 12, C('#7a9a4a')); p.hline(0, 11, 5, C('#3a5a2a')); p.vline(6, 0, 11, C('#3a5a2a'));
    for (const [x, y] of [[2, 2], [8, 8], [9, 2]] as Pt[]) { p.rect(x, y, 2, 1, paper); p.set(x, y + 1, ink); }
    p.set(2, 9, red); p.set(2, 10, red); p.set(3, 10, skin); p.set(4, 9, ochre); p.set(4, 10, ochre);
  },
  herbs: (p) => grid(p, [ // a bundle of healing leaves tied with cord, and a bowl
    '....l.l.....',
    '...lLlLl....',
    '..lLl.lLl...',
    '...lLlLl.l..',
    '....lLl.lLl.',
    '.....c..lLl.',
    '.....c...l..',
    '.....c......',
    '.bbbbbbbbb..',
    '.bGGGGGGGb..',
    '..bbbbbbb...',
    '...bbbbb....'], { l: C('#4a8a3a'), L: C('#7ab85a'), c: C('#a8865a'), b: C('#8a5a32'), G: C('#5a7a3a') }),
  monuments: (p) => { // a standing stone with lichen, over the ground
    p.hline(1, 10, 11, C('#7e7858')); p.hline(2, 9, 10, C('#6e6a50'));
    for (let y = 1; y <= 10; y++) { const l = y < 3 ? 5 : 4, r = y < 3 ? 6 : 7; p.hline(l, r, y, stone); p.set(r, y, stoneD); }
    pts(p, [[5, 4], [6, 7], [5, 8]], C('#8a9a6a'));
  },
  // needs
  food: (p) => grid(p, [ // a round apple: stem, leaf, the dip at the top
    '............',
    '.....s......',
    '.....sll....',
    '..rrrsrrr...',
    '.rhhrrrrrr..',
    '.rhrrrrrrrd.',
    '.rrrrrrrrrd.',
    '.rrrrrrrrrd.',
    '..rrrrrrrd..',
    '..rrrrrrdd..',
    '...rrd.rd...',
    '............'], { s: woodD, l: moss, r: red, h: redL, d: C('#7a2228') }),
  water: (p) => grid(p, [ // a water drop
    '............',
    '.....b......',
    '.....b......',
    '....bbb.....',
    '....bbb.....',
    '...bbbbb....',
    '..bhbbbbb...',
    '..bhbbbbd...',
    '..bhbbbbd...',
    '..bbbbbdd...',
    '...bbddd....',
    '............'], { b: sky, h: skyL, d: C('#34607e') }),
  rest: (p) => { // a crescent moon and a z
    for (let y = 1; y < 11; y++) for (let x = 1; x < 9; x++) if ((x - 4.5) ** 2 + (y - 6.5) ** 2 < 17 && (x - 6.6) ** 2 + (y - 5) ** 2 > 10.5) p.set(x, y, (x + y) % 5 ? C('#f0d878') : gold);
    pts(p, [[7, 1], [8, 1], [9, 1], [10, 1], [9, 2], [8, 3], [7, 4], [8, 4], [9, 4], [10, 4]], C('#4a5a8a'));
  },
  warm: (p) => grid(p, [ // a fire: licking flames, hot heart
    '............',
    '.....o......',
    '.....oo.....',
    '....ooo..o..',
    '...oooo.oo..',
    '...ooyoooo..',
    '..ooyyyooo..',
    '..oyyyyyoo..',
    '..oyywwyyo..',
    '..ryywwyyr..',
    '...rryyrr...',
    '............'], { o: flame, y: gold, w: C('#fff0b0'), r: C('#b8402a') }),
  // menu
  knowledge: (p) => { // a glowing idea: an ember-lit flint
    p.ellipse(6, 5, 3.5, 3.5, gold); p.set(5, 3, paper); p.rect(5, 8, 3, 3, stoneD); p.hline(4, 8, 8, stone);
  },
  chronicle: (p) => { // a hide scroll with marks
    p.rect(2, 2, 8, 8, hide); p.vline(2, 2, 9, hideD); p.vline(9, 2, 9, hideD);
    for (const y of [4, 6, 8]) p.hline(4, 7, y, woodD);
  },
  band: (p) => { person(p, 3, 3, wood); person(p, 8, 3, woodL); person(p, 6, 6, ochre); },
  settings: (p) => { // stone wheel
    p.ellipse(6, 6, 4.5, 4.5, stone); p.ellipse(6, 6, 1.6, 1.6, stoneD);
    for (const [x, y] of [[6, 0], [6, 11], [0, 6], [11, 6], [2, 2], [10, 2], [2, 10], [10, 10]] as Pt[]) p.set(x, y, stone);
  },
  close: (p) => { for (let k = 2; k < 10; k++) { p.set(k, k, ink); p.set(11 - k, k, ink); } },
  // chronicle events
  birth: (p) => { p.ellipse(6, 7, 4, 3, hide); p.ellipse(4, 6, 1.6, 1.6, skin); },
  death: (p) => { p.ellipse(6, 7, 4, 3.5, stone); p.rect(3, 8, 7, 3, stone); p.hline(4, 8, 7, stoneD); p.vline(6, 5, 9, stoneD); },
  hunt: (p) => { p.line(2, 10, 9, 3, wood); pts(p, [[9, 2], [10, 1], [10, 2], [9, 3]], flint); },
  move: (p) => { // footprints
    for (const [x, y] of [[3, 8], [7, 5], [4, 2]] as Pt[]) { p.ellipse(x, y, 1.2, 1.8, woodD); p.set(x, y - 2, woodD); }
  },
  quarrel: (p) => pts(p, [[1, 1], [2, 2], [3, 3], [4, 4], [3, 5], [5, 1], [6, 2], [7, 1], [5, 3], [6, 4], [7, 5], [8, 8], [9, 9], [10, 10], [8, 10], [10, 8]], red),
  talk: (p) => { p.rect(1, 2, 10, 6, paper); p.set(3, 8, paper); p.set(3, 9, paper); for (const x of [3, 5, 7]) p.set(x, 5, ink); },
  visit: (p) => { p.ellipse(7, 8, 4, 3.5, hide); p.rect(6, 8, 2, 3, woodD); person(p, 2, 4, wood); },
  love: (p) => pts(p, [[2, 3], [3, 2], [4, 2], [5, 3], [6, 3], [7, 2], [8, 2], [9, 3], [2, 4], [3, 4], [4, 4], [5, 4], [6, 4], [7, 4], [8, 4], [9, 4], [3, 5], [4, 5], [5, 5], [6, 5], [7, 5], [8, 5], [4, 6], [5, 6], [6, 6], [7, 6], [5, 7], [6, 7]], red),
  split: (p) => { p.vline(6, 6, 10, woodD); p.line(6, 6, 2, 2, woodD); p.line(6, 6, 10, 2, woodD); pts(p, [[2, 1], [1, 2], [10, 1], [11, 2]], woodD); },
  fire: (p) => { flameAt(p, 6, 2); p.hline(3, 9, 9, woodD); p.hline(4, 8, 10, wood); },
  fireout: (p) => { p.hline(3, 9, 9, woodD); p.hline(4, 8, 10, grey); pts(p, [[5, 6], [6, 4], [7, 6], [6, 2]], grey); },
  meat: (p) => { p.ellipse(4, 5, 3, 3, meat); p.set(3, 4, redL); pts(p, [[7, 7], [8, 8], [9, 9], [9, 8], [8, 9]], bone); },
  sick: (p) => grid(p, [ // a bold red cross
    '............',
    '....hhhr....',
    '....hrrd....',
    '....hrrd....',
    '.hhhhrrrrrr.',
    '.hrrrrrrrrd.',
    '.hrrrrrrrrd.',
    '.rddddrrddd.',
    '....hrrd....',
    '....hrrd....',
    '....rddd....',
    '............'], { r: red, h: redL, d: C('#7a2228') }),
  hungry: (p) => { p.hline(1, 10, 5, wood); p.hline(2, 9, 6, wood); p.hline(3, 8, 7, woodD); },
  cold: (p) => { p.vline(6, 1, 10, skyL); p.hline(1, 10, 6, skyL); p.line(2, 2, 10, 10, skyL); p.line(10, 2, 2, 10, skyL); },
  burial: (p) => { p.ellipse(6, 9, 5, 2, stoneD); p.ellipse(6, 7, 3.5, 2, stone); p.ellipse(6, 5, 2, 1.5, stone); },
  map: (p) => { p.rect(1, 2, 10, 8, paper); for (const x of [4, 8]) for (let y = 2; y < 10; y++) p.set(x, y, hex('#d8c08a')); for (const [x, y] of [[2, 7], [3, 6], [5, 6], [6, 5], [7, 5], [9, 4], [10, 3]] as Pt[]) p.set(x, y, hex('#a83a3a')); },
  day: (p) => { p.ellipse(6, 6, 3, 3, gold); for (const [x, y] of [[6, 1], [6, 11], [1, 6], [11, 6], [2, 2], [10, 2], [2, 10], [10, 10]] as Pt[]) p.set(x, y, gold); },
  season: (p) => { p.ellipse(6, 6, 4, 2.5, moss); p.line(2, 9, 9, 3, mossD); },
  people: (p) => { person(p, 4, 3, wood); person(p, 8, 3, woodL); },
  idea: (p) => { for (const [x, y] of [[6, 1], [6, 2], [6, 4], [6, 5], [4, 3], [5, 3], [7, 3], [8, 3], [5, 2], [7, 4]] as Pt[]) p.set(x, y + 2, gold); },
  eye: (p) => { p.ellipse(6, 6, 5, 3, paper); p.ellipse(6, 6, 2, 2, sky); p.set(6, 6, ink); },
  // discoveries
  knapping: (p) => { pts(p, [[4, 2], [3, 3], [4, 3], [5, 3], [2, 4], [3, 4], [4, 4], [5, 4], [6, 4], [2, 5], [3, 5], [4, 5], [5, 5], [6, 5], [3, 6], [4, 6], [5, 6], [3, 7], [4, 7], [4, 8]], flint); pts(p, [[3, 4], [4, 5]], C('#b0b6be')); pts(p, [[8, 7], [9, 8], [8, 9]], stoneD); },
  carryFire: (p) => { p.line(3, 9, 9, 6, hideD); p.line(3, 10, 9, 7, hide); p.set(10, 6, bone); pts(p, [[4, 7], [5, 6], [4, 5]], flame); p.set(5, 7, gold); },
  windbreak: (p) => { for (let k = 0; k < 4; k++) p.line(2 + k * 2, 10, 3 + k * 2, 3, k % 2 ? wood : woodD); p.hline(1, 10, 10, woodD); pts(p, [[3, 2], [5, 2], [7, 2], [9, 2]], moss); },
  fireMaking: (p) => { p.ellipse(4, 8, 2.5, 2, flint); p.ellipse(8, 8, 2.5, 2, stone); pts(p, [[6, 5], [5, 3], [7, 3], [6, 2], [8, 4]], gold); },
  spear: (p) => { p.line(1, 11, 9, 3, wood); pts(p, [[9, 2], [10, 1], [11, 0], [10, 2], [9, 3], [11, 1]], flint); pts(p, [[8, 4], [7, 4]], hideD); },
  fishing: (p) => { p.ellipse(6, 7, 4, 2, sky); p.set(4, 6, skyL); pts(p, [[10, 5], [11, 4], [10, 9], [11, 10], [10, 7]], sky); p.set(3, 6, ink); },
  fishHook: (p) => { p.vline(7, 1, 7, bone); p.hline(4, 7, 8, bone); p.vline(4, 6, 7, bone); p.set(3, 6, bone); p.vline(7, 0, 0, C('#d8c8a0')); },
  iceFishing: (p) => { p.rect(1, 3, 10, 7, snow); p.ellipse(6, 6, 2.5, 1.5, sky); p.vline(6, 0, 5, woodD); },
  swimming: (p) => { p.ellipse(5, 4, 1.6, 1.6, skin); for (const y of [7, 9]) for (let x = 0; x < 12; x++) p.set(x, y + ((x >> 1) & 1), y === 7 ? skyL : sky); },
  climbing: (p) => { for (let y = 0; y < 12; y++) p.set(5 + ((y >> 1) & 1), y, hideD); pts(p, [[8, 3], [9, 4], [8, 8], [9, 9], [2, 6]], stoneD); },
  snowshoes: (p) => { p.ellipse(6, 6, 3, 5, wood); p.ellipse(6, 6, 2, 4, snow); p.hline(4, 8, 6, hideD); p.vline(6, 2, 10, hideD); },
  leanTo: (p) => { for (let k = 0; k < 6; k++) p.line(1 + k * 2, 10, 3 + k * 2, 3, k % 2 ? moss : mossD); p.hline(2, 11, 3, wood); },
  hideTent: (p) => { for (let y = 3; y < 11; y++) { const h = Math.round((y - 3) * 0.6); p.hline(6 - h, 6 + h, y, y % 3 ? hide : hideD); } p.line(6, 3, 4, 0, woodD); p.line(6, 3, 8, 0, woodD); pts(p, [[6, 9], [6, 10], [5, 10], [7, 10]], ink); },
  drying: (p) => { p.vline(1, 2, 11, woodD); p.vline(10, 2, 11, woodD); p.hline(1, 10, 2, wood); for (const x of [3, 5, 7]) p.vline(x, 3, 7, meat); },
  diggingStick: (p) => { p.line(3, 1, 8, 10, wood); pts(p, [[8, 10], [9, 11]], C('#3a2416')); p.ellipse(4, 9, 2, 1.5, C('#a07040')); },
  baskets: (p) => { p.rect(2, 4, 8, 6, (x, y) => ((x + y) & 1 ? C('#c49a55') : C('#8e6a34'))); p.hline(3, 8, 2, C('#8e6a34')); p.set(2, 3, C('#8e6a34')); p.set(9, 3, C('#8e6a34')); pts(p, [[4, 3], [6, 3], [8, 3]], red); },
  cordage: (p) => { for (let k = 0; k < 10; k++) { p.set(1 + k, 3 + (k % 2), hideD); p.set(1 + k, 5 + ((k + 1) % 2), C('#c8a060')); } p.ellipse(6, 9, 3, 1.5, hideD); },
  snares: (p) => { p.ellipse(6, 6, 3.5, 3, C('#c8a060')); p.ellipse(6, 6, 2.5, 2, C('#00000000')); for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) if ((x - 6) ** 2 / 6 + (y - 6) ** 2 / 4 < 1) p.set(x, y, null); p.vline(6, 9, 11, woodD); },
  fishWeir: (p) => { for (let x = 1; x < 11; x++) p.set(x, 7 + (x & 1), sky); for (const x of [2, 4, 6, 8, 10]) p.vline(x, 3, 9, woodD); },
  nets: (p) => { for (let k = 1; k < 11; k += 3) { p.line(k, 1, k + 3, 10, C('#c8a060')); p.line(k + 3, 1, k, 10, C('#c8a060')); } p.ellipse(6, 7, 2, 1, sky); },
  sewnClothing: (p) => { p.rect(3, 2, 6, 8, hide); p.rect(1, 3, 2, 4, hide); p.rect(9, 3, 2, 4, hide); p.vline(6, 3, 9, hideD); for (const y of [4, 6, 8]) p.set(5, y, bone); },
  caching: (p) => { p.ellipse(6, 8, 5, 3, woodD); p.ellipse(6, 7, 3.5, 2, C('#3a2416')); pts(p, [[5, 6], [7, 6], [6, 5]], red); p.hline(1, 10, 4, stone); },
  cookingRoots: (p) => { p.hline(2, 9, 9, woodD); flameAt(p, 6, 4); p.ellipse(3, 8, 1.6, 1, C('#a07040')); p.ellipse(9, 8, 1.6, 1, C('#a07040')); },
  ochre: (p) => { p.ellipse(6, 7, 4, 3, C('#b8442c')); p.ellipse(5, 6, 1.6, 1, C('#d86a48')); p.line(9, 2, 6, 6, stoneD); },
};

/** Every icon kind there is (for the ?ui sheet). */
export const ICON_KINDS = (): string[] => Object.keys(DRAW);

/** Knowledge key → icon kind (unknown keys fall back to a spark). */
export const KNOWLEDGE_ICON: Record<string, string> = {
  knapping: 'knapping', carryFire: 'carryFire', windbreak: 'windbreak', fireMaking: 'fireMaking', spear: 'spear',
  fishing: 'fishing', fishHook: 'fishHook', iceFishing: 'iceFishing', swimming: 'swimming', climbing: 'climbing',
  snowshoes: 'snowshoes', leanTo: 'leanTo', hideTent: 'hideTent', drying: 'drying',
  diggingStick: 'diggingStick', baskets: 'baskets', cordage: 'cordage', snares: 'snares', fishWeir: 'fishWeir',
  nets: 'nets', sewnClothing: 'sewnClothing', caching: 'caching', cookingRoots: 'cookingRoots', ochre: 'ochre',
  bow: 'bow', dogs: 'dogs', pitHouse: 'pitHouse', grinding: 'grinding', pottery: 'pottery', tending: 'tending', sowing: 'sowing',
  houses: 'houses', herding: 'herding', granary: 'granary', milking: 'milking', palisade: 'palisade', monuments: 'monuments',
  kiln: 'kiln', longhouse: 'longhouse', ard: 'ard', weaving: 'weaving', well: 'well', copper: 'copper', shrine: 'shrine', chiefs: 'chiefs', herbs: 'herbs', canoe: 'canoe', bronze: 'bronze', arsenic: 'arsenic', wheel: 'wheel', riding: 'riding', sail: 'sail', salt: 'salt', cheese: 'cheese', brewing: 'brewing', tally: 'tally', writing: 'writing', temple: 'temple', market: 'market', walls: 'walls', irrigation: 'irrigation', terraces: 'terraces', streets: 'streets',
  iron: 'iron', alphabet: 'alphabet', law: 'law', coinage: 'coinage', mill: 'mill', harbour: 'harbour', aqueduct: 'aqueduct', school: 'school',
  heavyPlough: 'heavyPlough', rotation: 'rotation', windmill: 'windmill', castle: 'castle', monastery: 'monastery', guild: 'guild', compass: 'compass', printing: 'printing',
  gunpowder: 'gunpowder', oceanShips: 'oceanShips', banking: 'banking', science: 'science', army: 'army', manufactory: 'manufactory', enclosure: 'enclosure',
};

const cache = new Map<string, string>();
export function icon(kind: string): string {
  let url = cache.get(kind);
  if (url) return url;
  const p = new Painter(12, 12);
  (DRAW[kind] ?? DRAW.idea)(p);
  if (kind !== 'close' && kind !== 'quarrel') p.outline(ink);
  url = p.toCanvas().toDataURL();
  cache.set(kind, url);
  return url;
}

/** Pick an icon for a chronicle line from what it says. */
export function eventIcon(text: string): string {
  const t = text.toLowerCase();
  if (t.includes('was born')) return 'birth';
  if (t.includes('buried') || t.includes('laid in the ground') || t.includes('laid out under')) return 'burial';
  if (t.includes(' died')) return 'death';
  if (t.includes('brought down') || t.includes('set off after') || t.includes('kept the best')) return 'hunt';
  if (t.includes('became a pair') || t.includes('married')) return 'love';
  if (t.includes('left to make their own band')) return 'split';
  if (t.includes('printed scripture')) return 'printing';
  if (t.includes('gathering') || t.includes('feasted')) return 'people';
  if (t.includes('scouts')) return 'eye';
  if (t.includes('palisade')) return 'palisade';
  if (t.includes('is finished') || t.includes('stands') || t.includes('is raised') || t.includes('is put up')) return 'houses';
  if (t.includes('houses') || t.includes('pit houses') || t.includes('winter home') || t.includes('empty fields')) return 'houses';
  if (t.includes('have become a') || t.includes('now live in a hamlet') || t.includes('have grown into') || t.includes('have a home they come back')) return 'streets';
  if (t.includes('are now a chiefdom') || t.includes('chief of') || t.includes('tribute') || t.includes('their due') || t.includes('kingdom') || t.includes('empire') || t.includes('crown') || t.includes('assembly') || t.includes('horse lords')) return 'chiefs';
  if (t.includes('came to live in the town') || t.includes('took the land of')) return 'houses';
  if (t.includes('fell on the camp') || t.includes('war party') || t.includes('raid') || t.includes('drove off') || t.includes('captive')) return 'army';
  if (t.includes('fought over') || t.includes('blood price') || t.includes('speared')) return 'spear';
  if (t.includes('sickness') || t.includes('fever') || t.includes('flux') || t.includes('plague') || t.includes('outbreak') || t.includes(' pox') || t.includes('rash') || t.includes('cough')) return 'sick';
  if (t.includes('trader') || t.includes('traded') || t.includes('market')) return 'market';
  if (t.includes('oxen') || t.includes('bison calf') || t.includes('herd') || t.includes('pen of')) return 'herding';
  if (t.includes('hungry') || t.includes('famine') || t.includes('starv')) return 'hungry';
  if (t.includes('specialist') || t.includes('freed from the fields') || t.includes('put down their crafts')) return 'knapping';
  if (t.includes('came to blows') || t.includes('quarrel') || t.includes('same ground')) return 'quarrel';
  if (t.includes('visit')) return 'visit';
  if (t.includes('learned') || t.includes('discovered') || t.includes('stretched') || t.includes('made a hook') || t.includes('hung strips') || t.includes('tied branches')) return 'idea';
  if (t.includes('fire went out')) return 'fireout';
  if (t.includes('fire') || t.includes('embers') || t.includes('hearth')) return 'fire';
  if (t.includes('move') || t.includes('broke camp') || t.includes('made camp')) return 'move';
  return 'chronicle';
}
