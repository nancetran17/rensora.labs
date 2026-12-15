#!/usr/bin/env node
// Builds the scoreboard: one self-contained HTML file with the history baked in, so it works
// opened straight from disk or served from GitHub Pages.
//   npm run dashboard                         -> scores the repo now, adds a local row, builds out/dashboard/index.html
//   node factory/dashboard.mjs --rows data/rows --out site --no-score   (CI)
//       [--issues issues.json] [--pulls pulls.json] [--merged closed-pulls.json] [--tickets tickets.json]
//       [--previews site/previews] [--assembly dist/run.json]
//   node factory/dashboard.mjs --sample --out out/preview   -> preview filled with clearly-labeled sample data
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { registry } from './lib/registry.mjs';
import { normalizeFeedback } from './lib/feedback.mjs';
import { sampleData } from './lib/sample.mjs';
import { slimIssue, slimPull, pageLib } from './lib/tickets.mjs';

const a = process.argv.slice(2);
const arg = (k, d) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
const rows = arg('--rows', 'out/rows');
const out = arg('--out', 'out/dashboard');

const readJson = (f, d) => (f && existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : d);
const sample = a.includes('--sample');
if (!a.includes('--no-score') && !sample) {
  execFileSync(process.execPath, ['factory/score.mjs'], { stdio: 'inherit' });
  execFileSync(process.execPath, ['factory/record.mjs', '--rows', rows, '--kind', 'local'], { stdio: 'inherit' });
}
const history = existsSync(rows)
  ? readdirSync(rows).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(`${rows}/${f}`, 'utf8'))).sort((x, y) => x.ts.localeCompare(y.ts))
  : [];
const allPulls = readJson(arg('--pulls'), []);
const previewDir = arg('--previews');
const previews = previewDir && existsSync(previewDir) ? readdirSync(previewDir).map((d) => +d.replace('pr-', '')).filter(Boolean) : [];
const pulls = allPulls.filter((p) => p.head?.ref?.startsWith('agent/') || (p.labels || []).some((l) => l.name === 'needs-human'));
let data = {
  generatedAt: new Date().toISOString(),
  repo: process.env.GITHUB_REPOSITORY || 'nancetran17/rensora.labs',
  components: registry.components,
  sites: registry.sites || {},
  screens: registry.screens || [],
  history,
  feedback: normalizeFeedback(readJson(arg('--issues'), [])),
  openPRs: pulls.map((p) => ({ number: p.number, title: p.title, url: p.html_url, ref: p.head.ref, createdAt: p.created_at })),
  // Tickets and the review queue use GitHub's own shapes (slimmed), so the page can refresh them live.
  tickets: readJson(arg('--tickets'), []).filter((i) => !i.pull_request).map(slimIssue),
  pulls: allPulls.map(slimPull),
  // Recently merged PRs: the change log (what changed, per department, and whether it's on staging or live).
  merged: readJson(arg('--merged'), []).filter((p) => p.merged_at).map(slimPull),
  previews,
  assembly: readJson(arg('--assembly'), null),
  sample: false,
};
if (sample) data = { ...data, ...sampleData(registry.components), sample: true };
const tpl = readFileSync(new URL('../dashboard/index.html', import.meta.url), 'utf8');
const html = tpl
  .replace('/*__TICKET_LIB__*/', () => pageLib())
  .replace('/*__FACTORY_DATA__*/null', () => JSON.stringify(data).replace(/</g, '\\u003c'));
mkdirSync(out, { recursive: true });
writeFileSync(`${out}/index.html`, html);
console.log(`dashboard -> ${out}/index.html (${data.history.length} history rows)`);
