#!/usr/bin/env node
// Decides which (agent, station) pairs run in this Agents workflow run.
//   node factory/plan.mjs <agent|both> <station|all>   -> prints {"include":[...]} for a GitHub matrix
// Agents whose API key secret is missing are skipped (HAS_CLAUDE / HAS_CODEX env = "true"/"false").
import { registry } from './lib/registry.mjs';

const [agentArg = 'both', compArg = 'all'] = process.argv.slice(2);
const available = { claude: process.env.HAS_CLAUDE !== 'false', codex: process.env.HAS_CODEX !== 'false' };
const include = [];
for (const c of registry.components) {
  if (compArg !== 'all' && c.id !== compArg) continue;
  for (const agent of c.agents) {
    if (agentArg !== 'both' && agent !== agentArg) continue;
    if (!available[agent]) { console.error(`skip ${agent}/${c.id}: no API key secret`); continue; }
    include.push({ agent, component: c.id });
  }
}
console.log(JSON.stringify({ include }));
