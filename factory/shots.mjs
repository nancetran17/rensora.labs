#!/usr/bin/env node
// Screenshots of the app's key screens, so the control room can show what a change looks like at a glance.
//   node factory/shots.mjs --url https://<preview>.vercel.app --out out/shots/pr-12 [--sha <commit>]
// Screens come from "screens" in factory/components.json. Needs Playwright, which the repo doesn't depend on:
// the Screenshots workflow installs it just for this run (npm i --no-save playwright).
// Private Vercel previews: set VERCEL_AUTOMATION_BYPASS_SECRET (Vercel → Settings → Deployment Protection →
// Protection Bypass for Automation) and it's sent as a header so the page loads instead of Vercel's sign-in.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { registry } from './lib/registry.mjs';

const a = process.argv.slice(2);
const arg = (k, d) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
const base = arg('--url');
const out = arg('--out', 'out/shots/local');
if (!base) { console.error('usage: node factory/shots.mjs --url <site> --out <dir> [--sha <commit>]'); process.exit(2); }

const SCREENS = registry.screens || [{ name: 'app', path: '/', label: 'App' }];

let chromium;
try { ({ chromium } = await import('playwright')); } catch {
  console.error('Playwright is not installed. Run: npm i --no-save playwright && npx playwright install chromium');
  process.exit(2);
}

const headers = {};
if (process.env.VERCEL_AUTOMATION_BYPASS_SECRET) {
  headers['x-vercel-protection-bypass'] = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  headers['x-vercel-set-bypass-cookie'] = 'true';
}
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, extraHTTPHeaders: headers });
const origin = new URL(base).origin;
const shots = [];
let locked = false;
for (const s of SCREENS) {
  const page = await ctx.newPage();
  const url = new URL(s.path, base.endsWith('/') ? base : base + '/').href;
  try {
    const res = await page.goto(url, { waitUntil: 'networkidle', timeout: 45000 });
    // Vercel's sign-in wall: a 401, or we ended up on vercel.com instead of the site.
    if ((res && res.status() === 401) || new URL(page.url()).origin !== origin) { locked = true; await page.close(); break; }
    await page.waitForTimeout(1500); // let the app's own animations settle
    await page.screenshot({ path: join(out, `${s.name}.png`) });
    shots.push({ name: s.name, label: s.label || s.name, path: s.path, status: res ? res.status() : null });
    console.log(`shot ${s.name} <- ${url}`);
  } catch (e) {
    console.warn(`${s.name}: ${e.message.split('\n')[0]}`);
  }
  await page.close();
}
await browser.close();
writeFileSync(join(out, 'manifest.json'), JSON.stringify({ url: base, sha: arg('--sha', null), ts: new Date().toISOString(), locked, shots }, null, 2));
if (locked) {
  console.error('The site is private (Vercel Deployment Protection). Turn it off for the app project, or add the secret VERCEL_AUTOMATION_BYPASS_SECRET.');
  process.exit(3);
}
if (!shots.length) process.exit(1);
