import { readFileSync, readdirSync } from 'node:fs';

const DIR = new URL('../../contracts/fixtures/', import.meta.url);
/** All frozen shifts: [{ scenario, seed, floor, events, truth }] */
export function loadFixtures() {
  return readdirSync(DIR).filter((f) => f.endsWith('.json')).sort().map((f) => ({ name: f, ...JSON.parse(readFileSync(new URL(f, DIR), 'utf8')) }));
}
