#!/usr/bin/env node
// Headless screenshot of the running game, so changes can be checked visually.
//
//   npm run dev                        # or: npm run build && npm run preview -- --port 5173
//   npm run shot -- "/?seed=adrian" shots/map.png
//   npm run shot -- "/?seed=adrian" shots/town.png --key t --era 3
//   npm run shot -- "/?buildings" shots/buildings.png --full
//
// Options:
//   --key <k>     press a key after load (repeatable), e.g. t = jump to tribe
//   --era <1-3>   click an era button (demo settlement)
//   --wait <ms>   extra wait before the shot (default 800)
//   --full        full-page screenshot (for the long debug sheets)
// Env: BASE_URL (default http://localhost:5173), CHROME_PATH (use an installed Chrome
// instead of Playwright's bundled browser; otherwise run `npx playwright install chromium` once).

import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { chromium } from 'playwright';

const args = process.argv.slice(2);
const route = args[0] ?? '/';
const out = args[1] ?? 'shots/shot.png';
const keys = [];
let era = null, wait = 800, full = false;
for (let i = 2; i < args.length; i++) {
  if (args[i] === '--key') keys.push(args[++i]);
  else if (args[i] === '--era') era = args[++i];
  else if (args[i] === '--wait') wait = Number(args[++i]);
  else if (args[i] === '--full') full = true;
}

const base = process.env.BASE_URL ?? 'http://localhost:5173';
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  // software WebGL so it works on machines/CI without a GPU
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

await page.goto(base + route);
await page.waitForSelector('body[data-ready="1"]', { timeout: 120_000 }); // set when the page has finished drawing
for (const k of keys) await page.keyboard.press(k);
if (era) await page.click(`#eras button[data-era="${era}"]`);
await page.waitForTimeout(wait);

mkdirSync(dirname(out), { recursive: true });
await page.screenshot({ path: out, fullPage: full });
console.log(`saved ${out}`);
if (errors.length) console.log('page errors:\n' + errors.join('\n'));
await browser.close();
