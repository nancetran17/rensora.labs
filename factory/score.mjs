#!/usr/bin/env node
// Runs every station's scorecard (or the ones named) and writes out/scores/<component>.json.
//   npm run score                 -> all components
//   npm run score -- agents ui    -> just those
//   npm run score -- --out dir    -> somewhere else (CI uses this for base vs head)
//   npm run score -- --strict     -> exit 1 if any guard metric fails
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { registry, componentIds, ROOT } from './lib/registry.mjs';
import { validate } from './lib/schema.mjs';

const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const out = resolve(outIdx >= 0 ? args[outIdx + 1] : 'out/scores');
const strict = args.includes('--strict');
const wanted = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--out');
const ids = wanted.length ? wanted : componentIds;

mkdirSync(out, { recursive: true });
let failed = false;
const rows = [];
for (const id of ids) {
  const c = registry.components.find((x) => x.id === id);
  if (!c) { console.error(`unknown component ${id}`); process.exit(2); }
  let card;
  try {
    const mod = await import(pathToFileURL(new URL(`${c.path}/eval/score.mjs`, ROOT).pathname).href);
    card = await mod.score();
  } catch (err) {
    card = { component: id, version: 0, score: 0, guardFailed: true, metrics: {}, notes: [`eval crashed: ${err.stack || err}`] };
  }
  const errs = validate('scorecard', card);
  if (errs.length) { card.guardFailed = true; card.notes = [...(card.notes || []), ...errs]; }
  writeFileSync(`${out}/${id}.json`, JSON.stringify(card, null, 2) + '\n');
  if (card.guardFailed) failed = true;
  rows.push({ component: id, score: card.score, guard: card.guardFailed ? 'FAIL' : 'ok' });
  for (const n of card.notes || []) console.error(`  [${id}] ${n}`);
}
console.table(rows);
console.log(`scorecards written to ${out}`);
if (strict && failed) process.exit(1);
