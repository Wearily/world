import { chromium } from 'playwright';
const [,, url, out, key, zoom] = process.argv;
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1000, height: 700 } });
const errs = []; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => m.type()==='error' && errs.push(m.text()));
await p.goto('http://localhost:5173' + url);
await p.waitForSelector('body[data-ready="1"]', { timeout: 180000 });
await p.waitForTimeout(3000);
const info = await p.evaluate(([key, zoom]) => {
  const g = window.__game; const live = g.animals.live;
  const pick = [...live.values()].filter(a => a.key === key);
  if (!pick.length) return 'none: ' + [...new Set([...live.values()].map(a => a.key))].join(',');
  // choose the one with most neighbours
  let best = pick[0], bn = 0;
  for (const a of pick) { const n = pick.filter(b => Math.hypot(b.tx - a.tx, b.ty - a.ty) < 10).length; if (n > bn) { bn = n; best = a; } }
  g.camera.focus(best.tx * 16, best.ty * 16, Number(zoom));
  return `${key} x${pick.length}, group ${bn}`;
}, [key, zoom]);
console.log(info);
await p.waitForTimeout(1500);
await p.waitForSelector('body[data-ready="1"]', { timeout: 180000 });
await p.waitForTimeout(1500);
await p.screenshot({ path: out });
if (errs.length) console.log('ERRORS', errs.slice(0, 5));
await b.close();
