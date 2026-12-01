import { chromium } from 'playwright';
const [,, url, out, ...zooms] = process.argv;
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1200, height: 800 } });
const errs = []; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => m.type()==='error' && errs.push(m.text()));
p.on('console', m => m.type()==='log' && console.log('log:', m.text()));
const t0 = Date.now();
await p.goto('http://localhost:5173' + url);
await p.waitForSelector('body[data-ready="1"]', { timeout: 180000 });
console.log('ready after', Date.now() - t0, 'ms');
await p.screenshot({ path: out + '-0.png' });
let n = 1;
for (const z of zooms) {
  const [mx, my, steps] = z.split(',').map(Number);
  await p.mouse.move(mx, my);
  for (let i = 0; i < steps; i++) { await p.mouse.wheel(0, -100); await p.waitForTimeout(250); }
  await p.waitForTimeout(300);
  const t1 = Date.now();
  await p.waitForSelector('body[data-ready="1"]', { timeout: 180000 });
  console.log('zoom', z, 'painted in', Date.now() - t1, 'ms');
  await p.screenshot({ path: `${out}-${n++}.png` });
}
if (errs.length) console.log('ERRORS', errs);
await b.close();
