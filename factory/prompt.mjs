#!/usr/bin/env node
// Fills factory/prompts/improve.md for one station: node factory/prompt.mjs <station> [scoresDir] > prompt.md
import { readFileSync } from 'node:fs';

const [component, scores = 'out/base'] = process.argv.slice(2);
const tpl = readFileSync(new URL('prompts/improve.md', import.meta.url), 'utf8');
const card = JSON.parse(readFileSync(`${scores}/${component}.json`, 'utf8'));
process.stdout.write(tpl.replaceAll('{{component}}', component).replaceAll('{{scorecard}}', JSON.stringify(card, null, 2)));
