import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deptOf, agentOf, statusOf, ticketOfPull, requestOf, pageLib } from '../lib/tickets.mjs';

const issue = (n, labels, extra = {}) => ({ number: n, state: 'open', labels: labels.map((name) => ({ name })), body: '### Department\n\nui\n\n### Agent\n\ncodex\n\n### Request\n\nMake it orange\n', ...extra });
const pull = (n, ref, body = '') => ({ number: n, state: 'open', head: { ref }, body, labels: [] });

test('fields come from labels first, then the form', () => {
  assert.equal(deptOf(issue(1, ['ticket', 'station:twin'])), 'twin');
  assert.equal(deptOf(issue(1, ['ticket'])), 'ui');
  assert.equal(agentOf(issue(1, ['ticket'])), 'codex');
  assert.equal(requestOf(issue(1, [])), 'Make it orange');
});

test('a PR finds its ticket by branch or by "Closes #n"', () => {
  assert.equal(ticketOfPull(pull(9, 'agent/claude/ui/ticket-12')), 12);
  assert.equal(ticketOfPull(pull(9, 'codex/orange', 'Does a thing.\n\nCloses #7')), 7);
  assert.equal(ticketOfPull(pull(9, 'agent/claude/ui/123')), null);
});

test('status follows the ticket through its life', () => {
  const pulls = [pull(20, 'agent/claude/ui/ticket-3')];
  assert.equal(statusOf(issue(1, ['ticket']), pulls), 'queued');
  assert.equal(statusOf(issue(1, ['ticket', 'working']), pulls), 'working');
  assert.equal(statusOf(issue(3, ['ticket']), pulls), 'review');
  assert.equal(statusOf(issue(3, ['ticket', 'working']), pulls), 'working', 'a send-back shows as working again');
  assert.equal(statusOf(issue(1, ['ticket', 'needs-answer']), pulls), 'question');
  assert.equal(statusOf(issue(1, ['ticket', 'agent-failed']), pulls), 'failed');
  assert.equal(statusOf(issue(1, ['ticket', 'codex-cloud']), pulls), 'codex');
  assert.equal(statusOf(issue(1, ['ticket', 'logged']), pulls), 'logged');
  assert.equal(statusOf(issue(1, ['ticket'], { state: 'closed', state_reason: 'completed' }), pulls), 'done');
  assert.equal(statusOf(issue(1, ['ticket'], { state: 'closed', state_reason: 'not_planned' }), pulls), 'dropped');
  assert.equal(statusOf(issue(1, ['ticket', 'on-staging']), pulls), 'staging', 'approved, waiting to be published');
  assert.equal(statusOf(issue(1, ['ticket', 'on-staging', 'working']), pulls), 'working', 'a follow-up on staged work');
  assert.equal(statusOf(issue(1, ['ticket', 'live'], { state: 'closed', state_reason: 'completed' }), pulls), 'live');
});

test('the page gets the same helpers as plain source', () => {
  const lib = new Function(`${pageLib()}; return { statusOf, deptOf };`)();
  assert.equal(lib.statusOf(issue(3, ['ticket']), [pull(20, 'agent/claude/ui/ticket-3')]), 'review');
  assert.equal(lib.deptOf(issue(1, ['station:agents'])), 'agents');
});
