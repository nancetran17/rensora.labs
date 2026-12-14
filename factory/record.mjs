#!/usr/bin/env node
// Writes one scoreboard row as its own small file (one file per row means parallel agents never
// fight over the same file). CI calls this after every main build ("main") and every agent attempt
// ("attempt"); the rows live on the factory-data branch.
//   node factory/record.mjs --rows out/rows --scores out/scores --kind main --sha abc
//        [--agent claude --component agents --pr 12 --decision auto-merge --delta 3.2 --url ...]
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { componentIds } from './lib/registry.mjs';

const a = process.argv.slice(2);
const arg = (k, d = null) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
const rowsDir = arg('--rows', 'out/rows');
const scoresDir = arg('--scores', 'out/scores');

const scores = {};
for (const id of componentIds) {
  const f = `${scoresDir}/${id}.json`;
  if (!existsSync(f)) continue;
  const c = JSON.parse(readFileSync(f, 'utf8'));
  scores[id] = {
    score: c.score, version: c.version, guardFailed: !!c.guardFailed,
    metrics: Object.fromEntries(Object.entries(c.metrics).map(([k, m]) => [k, { value: m.value, target: m.target, direction: m.direction, normalized: m.normalized }])),
  };
}
const row = {
  ts: arg('--ts', new Date().toISOString()),
  kind: arg('--kind', 'local'),
  sha: arg('--sha'),
  agent: arg('--agent'),
  component: arg('--component'),
  pr: arg('--pr') ? Number(arg('--pr')) : null,
  url: arg('--url'),
  decision: arg('--decision'),
  delta: arg('--delta') !== null ? Number(arg('--delta')) : null,
  note: arg('--note') && existsSync(arg('--note')) ? readFileSync(arg('--note'), 'utf8').trim().slice(0, 400) : null,
  scores,
};
mkdirSync(rowsDir, { recursive: true });
const name = `${row.ts.replace(/[:.]/g, '-')}-${row.kind}${row.agent ? '-' + row.agent : ''}${row.component ? '-' + row.component : ''}-${Math.random().toString(36).slice(2, 7)}.json`;
writeFileSync(`${rowsDir}/${name}`, JSON.stringify(row) + '\n');
console.log(`recorded ${row.kind} row -> ${rowsDir}/${name}`);
