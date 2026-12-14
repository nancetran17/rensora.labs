#!/usr/bin/env node
// Builds the scoreboard: one self-contained HTML file with the history baked in, so it works
// opened straight from disk or served from GitHub Pages.
//   npm run dashboard                         -> scores the repo now, adds a local row, builds out/dashboard/index.html
//   node factory/dashboard.mjs --rows data/rows --out site --no-score   (CI)
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { registry } from './lib/registry.mjs';

const a = process.argv.slice(2);
const arg = (k, d) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
const rows = arg('--rows', 'out/rows');
const out = arg('--out', 'out/dashboard');

if (!a.includes('--no-score')) {
  execFileSync(process.execPath, ['factory/score.mjs'], { stdio: 'inherit' });
  execFileSync(process.execPath, ['factory/record.mjs', '--rows', rows, '--kind', 'local'], { stdio: 'inherit' });
}
const data = {
  generatedAt: new Date().toISOString(),
  repo: process.env.GITHUB_REPOSITORY || 'nancetran17/rensora.labs',
  components: registry.components,
  history: existsSync(rows)
    ? readdirSync(rows).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(`${rows}/${f}`, 'utf8'))).sort((x, y) => x.ts.localeCompare(y.ts))
    : [],
};
const tpl = readFileSync(new URL('../dashboard/index.html', import.meta.url), 'utf8');
const html = tpl.replace('/*__FACTORY_DATA__*/null', JSON.stringify(data).replace(/</g, '\\u003c'));
mkdirSync(out, { recursive: true });
writeFileSync(`${out}/index.html`, html);
console.log(`dashboard -> ${out}/index.html (${data.history.length} history rows)`);
