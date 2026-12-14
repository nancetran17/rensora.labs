import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decide } from '../gate.mjs';
import { isProtected, laneOf, parseAgentBranch } from '../lib/registry.mjs';

const card = (score, metrics = {}, extra = {}) => ({ component: 'x', version: 1, score, guardFailed: false, metrics, notes: [], ...extra });
const m = (normalized, weight = 1, noise) => ({ value: normalized, target: 1, direction: 'higher', weight, normalized, noise });
const base = { simulation: card(90), twin: card(90), agents: card(50, { recall: m(0.5) }), ui: card(50) };

test('auto-merges a real improvement inside the lane', () => {
  const head = { ...base, agents: card(60, { recall: m(0.7) }) };
  const d = decide({ base, head, changed: ['components/agents/src/index.mjs'], branch: 'agent/claude/agents/run-1' });
  assert.equal(d.decision, 'auto-merge', d.reasons.join('\n'));
});

test('rejects when nothing improved', () => {
  const d = decide({ base, head: base, changed: ['components/agents/src/index.mjs'], branch: 'agent/codex/agents/run-1' });
  assert.equal(d.decision, 'reject');
});

test('editing the exam needs a human, even if the score jumps', () => {
  const head = { ...base, agents: card(99, { recall: m(1) }) };
  const d = decide({ base, head, changed: ['components/agents/eval/score.mjs', 'components/agents/src/index.mjs'], branch: 'agent/claude/agents/run-2' });
  assert.equal(d.decision, 'needs-human');
});

test('crossing lanes needs a human', () => {
  const head = { ...base, agents: card(60, { recall: m(0.7) }) };
  const d = decide({ base, head, changed: ['components/agents/src/index.mjs', 'components/ui/src/index.mjs'], branch: 'agent/claude/agents/run-3' });
  assert.equal(d.decision, 'needs-human');
});

test('a guard failure anywhere rejects', () => {
  const head = { ...base, agents: card(60, { recall: m(0.7) }), twin: card(0, {}, { guardFailed: true }) };
  const d = decide({ base, head, changed: ['components/agents/src/index.mjs'], branch: 'agent/claude/agents/run-4' });
  assert.equal(d.decision, 'reject');
});

test('a hidden tradeoff (one metric down, total up) needs a human', () => {
  const b = { ...base, agents: card(50, { recall: m(0.5), precision: m(0.9) }) };
  const head = { ...base, agents: card(60, { recall: m(0.9), precision: m(0.5) }) };
  const d = decide({ base: b, head, changed: ['components/agents/src/index.mjs'], branch: 'agent/claude/agents/run-5' });
  assert.equal(d.decision, 'needs-human');
});

test('human branches never auto-merge', () => {
  const head = { ...base, agents: card(60, { recall: m(0.7) }) };
  const d = decide({ base, head, changed: ['components/agents/src/index.mjs'], branch: 'feature/nancy' });
  assert.equal(d.decision, 'needs-human');
});

test('path helpers', () => {
  assert.ok(isProtected('components/ui/eval/score.mjs'));
  assert.ok(isProtected('contracts/schemas/task.schema.json'));
  assert.ok(isProtected('components/ui/AGENTS.md'));
  assert.ok(!isProtected('components/ui/src/index.mjs'));
  assert.equal(laneOf('components/twin/src/x.mjs'), 'twin');
  assert.deepEqual(parseAgentBranch('agent/codex/ui/123'), { agent: 'codex', component: 'ui' });
});

test('a ticket that changes the live demo is ready for review without a score gain', () => {
  const d = decide({ base, head: base, changed: ['components/ui/prototype/app.js', 'components/ui/prototype/style.css'], branch: 'agent/claude/ui/ticket-5' });
  assert.equal(d.decision, 'review', d.reasons.join('\n'));
});

test('a ticket still gets stopped for breaking something or editing the exam', () => {
  const broke = decide({ base, head: { ...base, ui: card(40) }, changed: ['components/ui/src/index.mjs'], branch: 'agent/claude/ui/ticket-5' });
  assert.equal(broke.decision, 'reject');
  const exam = decide({ base, head: base, changed: ['components/ui/eval/score.mjs'], branch: 'agent/claude/ui/ticket-5' });
  assert.equal(exam.decision, 'needs-human');
  const other = decide({ base, head: base, changed: ['components/agents/prototype/x.js'], branch: 'agent/claude/ui/ticket-5' });
  assert.equal(other.decision, 'needs-human');
});
