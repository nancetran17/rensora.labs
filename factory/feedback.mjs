#!/usr/bin/env node
// Lists open feedback issue numbers for a station: node factory/feedback.mjs <station> [issues.json]
import { readFileSync, existsSync } from 'node:fs';
import { normalizeFeedback } from './lib/feedback.mjs';

const [station, file = 'out/issues.json'] = process.argv.slice(2);
const issues = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
console.log(normalizeFeedback(issues).filter((f) => f.station === station).map((f) => f.number).join(' '));
