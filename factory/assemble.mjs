#!/usr/bin/env node
// The assembly line: snaps every station together and runs one full shift end to end.
//   simulation -> events -> twin (floor state) + agents (tasks) -> ui (HTML)
// Writes dist/index.html (the screen at end of shift) and dist/run.json (summary), and fails loudly
// if any handoff breaks a contract.
//   npm run assemble                       -> night shift, seed 1
//   npm run assemble -- --scenario day --seed 4
import { mkdirSync, writeFileSync } from 'node:fs';
import { simulate } from '../components/simulation/src/index.mjs';
import { createTwin } from '../components/twin/src/index.mjs';
import { createAgents } from '../components/agents/src/index.mjs';
import { render } from '../components/ui/src/index.mjs';
import { validate } from './lib/schema.mjs';

export function assemble({ scenario = 'night', seed = 1, withState = false } = {}) {
  const problems = [];
  const check = (schema, obj, where) => {
    const errs = validate(schema, obj);
    if (errs.length) problems.push(`${where}: ${errs.slice(0, 3).join('; ')}`);
  };
  const { floor, events } = simulate({ scenario, seed });
  check('floor', floor, 'simulation.floor');
  const twin = createTwin(floor);
  const agents = createAgents({ floor: structuredClone(floor) });
  const tasks = [];
  for (const e of events) {
    check('event', e, `simulation.event ${e.id}`);
    twin.apply(structuredClone(e));
    for (const t of agents.observe(structuredClone(e)) || []) { check('task', t, `agents.task ${t.id}`); tasks.push(t); }
  }
  const snapshot = twin.snapshot();
  check('floor', snapshot, 'twin.snapshot');
  const html = render({ floor: snapshot, tasks: tasks.slice(-50) });
  if (typeof html !== 'string' || !html.includes('<html')) problems.push('ui.render did not return an HTML document');
  for (const b of snapshot.beds) if (!html.includes(`data-bed-id="${b.id}"`)) problems.push(`ui is missing bed ${b.id}`);
  const result = { scenario, seed, events: events.length, tasks: tasks.length, stat: tasks.filter((t) => t.priority === 'stat').length, problems, html };
  // the app's backend (app/api/shift.mjs) also wants the floor and the task list itself
  return withState ? { ...result, floor: snapshot, taskList: tasks } : result;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const a = process.argv.slice(2);
  const arg = (k, d) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
  const r = assemble({ scenario: arg('--scenario', 'night'), seed: Number(arg('--seed', 1)) });
  mkdirSync('dist', { recursive: true });
  writeFileSync('dist/index.html', r.html);
  const { html, ...summary } = r;
  writeFileSync('dist/run.json', JSON.stringify(summary, null, 2));
  console.log(summary);
  if (r.problems.length) { console.error('ASSEMBLY FAILED'); process.exit(1); }
  console.log('assembled OK -> dist/index.html');
}
