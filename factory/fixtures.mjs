// Freezes simulation output into contracts/fixtures/ so every other station is graded on the
// same "crash-test dummy" shifts, no matter how the simulation changes later.
// Run by a human (npm run fixtures) when you deliberately want new test shifts.
import { writeFileSync, mkdirSync } from 'node:fs';
import { simulate } from '../components/simulation/src/index.mjs';

const OUT = new URL('../contracts/fixtures/', import.meta.url);
mkdirSync(OUT, { recursive: true });
const SET = [
  { scenario: 'night', seed: 11 },
  { scenario: 'night', seed: 12 },
  { scenario: 'day', seed: 21 },
];
for (const s of SET) {
  const name = `${s.scenario}-seed${s.seed}.json`;
  writeFileSync(new URL(name, OUT), JSON.stringify({ ...s, ...simulate(s) }) + '\n');
  console.log('wrote contracts/fixtures/' + name);
}
