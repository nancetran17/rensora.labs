#!/usr/bin/env node
// Builds the product (what rensoralabs.com serves) into app/public/. Vercel runs it with Root Directory = app.
//   /            the mission-control app (today: the ui station's prototype, components/ui/prototype/)
//   /live/       the real pipeline's screen: simulation -> twin + agents -> ui, wired together
//   /data/*.json the real pipeline's output for the night and day shifts (for the app to read)
//   /api/*       server functions (app/api/), e.g. /api/shift?scenario=night&seed=3
// As stations improve and the ui grows into the prototype, the product picks it up on the next deploy.
//   node factory/build-app.mjs     (from the repo root or from app/)
import { mkdirSync, writeFileSync, cpSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { assemble } from './assemble.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'app', 'public');
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'data'), { recursive: true });
mkdirSync(join(out, 'live'), { recursive: true });

cpSync(join(root, 'components', 'ui', 'prototype'), out, { recursive: true });
rmSync(join(out, 'README.md'), { force: true });

let problems = [];
for (const scenario of ['night', 'day']) {
  const { html, ...summary } = assemble({ scenario, seed: 1 });
  problems = problems.concat(summary.problems.map((p) => `${scenario}: ${p}`));
  writeFileSync(join(out, 'data', `${scenario}.json`), JSON.stringify({ builtAt: new Date().toISOString(), ...summary }, null, 2));
  if (scenario === 'night') writeFileSync(join(out, 'live', 'index.html'), html);
}
writeFileSync(join(out, 'data', 'build.json'), JSON.stringify({
  builtAt: new Date().toISOString(),
  version: existsSync(join(root, 'app', 'VERSION')) ? readFileSync(join(root, 'app', 'VERSION'), 'utf8').trim() : null,
  commit: process.env.VERCEL_GIT_COMMIT_SHA || null,
  branch: process.env.VERCEL_GIT_COMMIT_REF || null,
  problems,
}, null, 2));
console.log(`product -> app/public (${problems.length ? `${problems.length} handoff problems` : 'all stations snap together'})`);
