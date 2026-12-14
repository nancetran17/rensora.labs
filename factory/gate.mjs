#!/usr/bin/env node
// The gate: compares scorecards from before (base) and after (head) a change and decides
//   auto-merge   -> the target station got better, nothing else got worse, change stayed in its lane
//   needs-human  -> could be fine, but a person should look (touched the exam, crossed lanes, tradeoff)
//   reject       -> broke a guard (contract, determinism...) or made things worse
// Ticket branches (agent/<agent>/<dept>/ticket-<n>) are requests from a person, not score hunts:
//   review       -> nothing broke; it's ready for the person's review (no score gain needed, and the
//                   department's live demo, components/<dept>/prototype/, is fair game)
//
// node factory/gate.mjs --base out/base --head out/head --changed changed.txt [--branch agent/claude/agents/x]
//                       [--json decision.json] [--md comment.md]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { registry, componentIds, isProtected, laneOf, parseAgentBranch } from './lib/registry.mjs';

export function decide({ base, head, changed, branch }) {
  const g = registry.gate;
  const reasons = [];
  let level = 0; // 0 auto-merge, 1 needs-human, 2 reject
  const bump = (l, why) => { level = Math.max(level, l); reasons.push(why); };

  const lane = parseAgentBranch(branch);
  const target = lane?.component;
  const ticket = !!lane && /\/ticket-\d+$/.test(branch || '');
  const rows = [];

  for (const id of componentIds) {
    const b = base[id], h = head[id];
    if (!h) { bump(2, `${id}: no scorecard on head`); continue; }
    const delta = b ? +(h.score - b.score).toFixed(2) : null;
    rows.push({ id, base: b?.score ?? null, head: h.score, delta });
    if (h.guardFailed) bump(2, `${id}: guard metric failed (${(h.notes || []).filter((n) => n.startsWith('GUARD')).join('; ') || 'see notes'})`);
    if (!b) continue;
    if (b.version !== h.version) { bump(1, `${id}: scorecard version changed ${b.version} -> ${h.version}, scores not comparable`); continue; }
    if (delta < -g.scoreTolerance) bump(2, `${id}: score dropped ${b.score} -> ${h.score}`);
    for (const [name, hm] of Object.entries(h.metrics)) {
      const bm = b.metrics[name];
      if (!bm || hm.noise) continue; // noisy metrics (timings) only count through the overall score
      if (hm.normalized < bm.normalized - g.metricTolerance && (hm.weight ?? 0) > 0) {
        bump(1, `${id}.${name} got worse (${bm.value} -> ${hm.value}); a tradeoff needs a human`);
      }
    }
  }

  const prot = changed.filter((f) => isProtected(f) && !(ticket && f.startsWith(`components/${target}/prototype/`)));
  if (prot.length) bump(1, `touches protected files (the exam, contracts, or factory): ${prot.slice(0, 5).join(', ')}${prot.length > 5 ? '...' : ''}`);
  const lanes = [...new Set(changed.map(laneOf))];
  if (lane) {
    const outside = changed.filter((f) => laneOf(f) !== target);
    if (outside.length) bump(1, `agent for "${target}" edited outside its lane: ${outside.slice(0, 5).join(', ')}`);
  } else if (lanes.length > 1 || lanes.includes(null)) {
    reasons.push(`multi-lane or non-component change: ${lanes.map((l) => l ?? 'repo').join(', ')}`);
  }

  // Auto-merge needs a real improvement on the station this agent owns
  const improvedOn = target ? rows.find((r) => r.id === target) : rows.find((r) => r.delta > 0);
  if (!changed.length) bump(2, 'no changes');
  else if (ticket) { /* a person asked for this change; they judge it, the scores only guard against breakage */ }
  else if (!improvedOn || improvedOn.delta === null || improvedOn.delta < g.minImprovement) {
    bump(target ? 2 : 1, `no measurable improvement${target ? ` on ${target}` : ''} (needs +${g.minImprovement})`);
  }
  if (!lane) bump(1, 'not an agent branch (agent/<agent>/<component>/...), so a human merges it');

  const decision = (ticket ? ['review', 'needs-human', 'reject'] : ['auto-merge', 'needs-human', 'reject'])[level];
  return { decision, target: target ?? null, agent: lane?.agent ?? null, reasons, rows };
}

export function toMarkdown(d) {
  const icon = { 'auto-merge': '🟢', review: '🟢', 'needs-human': '🟡', reject: '🔴' }[d.decision];
  const label = d.decision === 'review' ? 'nothing broke, ready for your review'
    : d.decision === 'auto-merge' && registry.gate.autoMerge !== true ? 'score up, ready for your review' : d.decision;
  const lines = [`### ${icon} Factory gate: **${label}**`, ''];
  if (d.agent) lines.push(`Agent **${d.agent}** working on **${d.target}**`, '');
  lines.push('| Station | Before | After | Change |', '|---|---:|---:|---:|');
  for (const r of d.rows) lines.push(`| ${r.id}${r.id === d.target ? ' ⭐' : ''} | ${r.base ?? 'n/a'} | ${r.head} | ${r.delta === null ? 'n/a' : (r.delta > 0 ? '+' : '') + r.delta} |`);
  if (d.reasons.length) lines.push('', '**Why:**', ...d.reasons.map((x) => `- ${x}`));
  lines.push('', '<!-- factory-gate -->');
  return lines.join('\n');
}

function readDir(dir) {
  const o = {};
  for (const id of componentIds) if (existsSync(`${dir}/${id}.json`)) o[id] = JSON.parse(readFileSync(`${dir}/${id}.json`, 'utf8'));
  return o;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const a = process.argv.slice(2);
  const arg = (k, d) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
  const changed = existsSync(arg('--changed', '')) ? readFileSync(arg('--changed'), 'utf8').split('\n').map((s) => s.trim()).filter(Boolean) : [];
  const d = decide({ base: readDir(arg('--base', 'out/base')), head: readDir(arg('--head', 'out/scores')), changed, branch: arg('--branch', '') });
  if (arg('--json')) writeFileSync(arg('--json'), JSON.stringify(d, null, 2));
  const md = toMarkdown(d);
  if (arg('--md')) writeFileSync(arg('--md'), md);
  console.log(md);
}
