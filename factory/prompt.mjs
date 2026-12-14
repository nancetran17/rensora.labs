#!/usr/bin/env node
// Fills factory/prompts/improve.md for one station:
//   node factory/prompt.mjs <station> [scoresDir] [issues.json] > prompt.md
// issues.json = open GitHub issues labeled "feedback"; the ones for this station go into the prompt
// as the DRI's steering notes.
import { readFileSync, existsSync } from 'node:fs';
import { normalizeFeedback } from './lib/feedback.mjs';

const [component, scores = 'out/base', issuesFile = 'out/issues.json'] = process.argv.slice(2);
const tpl = readFileSync(new URL('prompts/improve.md', import.meta.url), 'utf8');
const card = JSON.parse(readFileSync(`${scores}/${component}.json`, 'utf8'));
const fb = existsSync(issuesFile) ? normalizeFeedback(JSON.parse(readFileSync(issuesFile, 'utf8'))).filter((f) => f.station === component) : [];
const feedback = fb.length
  ? fb.map((f) => `#### Issue #${f.number}: ${f.title}\n\n${f.body.trim()}`).join('\n\n')
  : '(none right now)';
process.stdout.write(
  tpl.replaceAll('{{component}}', component)
    .replaceAll('{{scorecard}}', JSON.stringify(card, null, 2))
    .replaceAll('{{feedback}}', feedback)
);
