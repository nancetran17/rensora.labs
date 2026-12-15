// Tickets = GitHub issues labeled "ticket". A ticket is one request to one department (component).
// Fields come from labels (dept:<id> / station:<id>, agent:<name>) or the issue form's "### Field" headings.
import { componentIds } from './registry.mjs';

export const labelNames = (i) => (i.labels || []).map((l) => (typeof l === 'string' ? l : l.name));
const field = (body, name) => {
  const m = new RegExp(`###\\s*${name}\\s*\\n+\\s*([^\\n]+)`, 'i').exec(body || '');
  return m ? m[1].trim() : null;
};
const section = (body, name) => {
  const m = new RegExp(`###\\s*${name}\\s*\\n+([\\s\\S]*?)(?=\\n###\\s|$)`, 'i').exec(body || '');
  return m ? m[1].trim() : null;
};

export const AGENTS = ['claude', 'codex'];

export function deptOf(issue) {
  for (const l of labelNames(issue)) {
    const id = l.replace(/^(dept|station):/, '');
    if (l !== id && componentIds.includes(id)) return id;
  }
  const f = (field(issue.body, 'Department') || field(issue.body, 'Station') || '').toLowerCase();
  return componentIds.includes(f) ? f : null;
}

export function agentOf(issue) {
  const l = labelNames(issue).find((x) => x.startsWith('agent:'));
  const v = (l ? l.slice(6) : field(issue.body, 'Agent') || '').toLowerCase();
  if (v.includes('codex')) return 'codex';
  if (v.includes('claude')) return 'claude';
  return 'claude';
}

export function requestOf(issue) {
  return section(issue.body, 'Request') || (issue.body || '').trim();
}

export function isTicket(issue) {
  return labelNames(issue).includes('ticket');
}

/** Logged tickets record work a human already did locally (Claude Code / Codex CLI); no agent run. */
export function isLogged(issue) {
  return labelNames(issue).includes('logged');
}

/** Human follow-ups on a ticket, oldest first. Bot comments are skipped. */
export function followUps(comments = []) {
  return comments
    .filter((c) => !/\[bot\]$/.test(c.user?.login || '') && c.user?.type !== 'Bot' && !(c.body || '').includes('<!-- factory'))
    .map((c) => ({ at: c.created_at, by: c.user?.login, text: (c.body || '').trim() }));
}

export function ticketBranch(issue, agent = agentOf(issue)) {
  return `agent/${agent}/${deptOf(issue) || 'general'}/ticket-${issue.number}`;
}

/** Just the fields the control room needs from a GitHub issue / pull (keeps the page small). */
export function slimIssue(i) {
  return {
    number: i.number, title: i.title, body: (i.body || '').slice(0, 4000), state: i.state, state_reason: i.state_reason || null,
    labels: labelNames(i).map((name) => ({ name })), html_url: i.html_url, comments: i.comments || 0,
    created_at: i.created_at, updated_at: i.updated_at, closed_at: i.closed_at || null, user: { login: i.user?.login },
  };
}
export function slimPull(p) {
  return {
    number: p.number, title: p.title, body: (p.body || '').slice(0, 6000), state: p.state, draft: !!p.draft, merged_at: p.merged_at || null,
    labels: labelNames(p).map((name) => ({ name })), html_url: p.html_url, created_at: p.created_at, updated_at: p.updated_at,
    head: { ref: p.head?.ref, sha: p.head?.sha }, base: { ref: p.base?.ref }, user: { login: p.user?.login },
    merge_commit_sha: p.merged_at ? p.merge_commit_sha || null : null,
  };
}

/** The ticket a PR works on: its branch (…/ticket-<n>) or "Closes #<n>" in its description. */
export function ticketOfPull(p) {
  const m = /\/ticket-(\d+)$/.exec(p.head?.ref || '') || /\b(?:closes|fixes|resolves)\s+#(\d+)/i.exec(p.body || '');
  return m ? +m[1] : null;
}

/**
 * Where a ticket stands. Mirrors the control room's columns:
 * live (published to production), done, dropped, working, review (PR waiting on you),
 * staging (approved, on staging, not published yet), logged (local work), codex (handed to Codex cloud),
 * question, failed, queued.
 */
export function statusOf(issue, pulls = []) {
  const l = labelNames(issue);
  if (issue.state === 'closed') return issue.state_reason === 'not_planned' ? 'dropped' : l.includes('live') ? 'live' : 'done';
  if (l.includes('working')) return 'working';
  const pr = pulls.find((p) => p.state !== 'closed' && ticketOfPull(p) === issue.number);
  if (pr) return 'review';
  if (l.includes('on-staging')) return 'staging';
  if (l.includes('logged')) return 'logged';
  if (l.includes('codex-cloud')) return 'codex';
  if (l.includes('agent-failed')) return 'failed';
  if (l.includes('needs-answer')) return 'question';
  return 'queued';
}

/**
 * The same helpers as plain source, so the control room page (a static file) classifies tickets
 * exactly like the workflows do. dashboard.mjs pastes this into the page.
 */
export function pageLib() {
  const fns = [deptOf, agentOf, requestOf, isLogged, ticketOfPull, statusOf];
  return [
    `const componentIds = ${JSON.stringify(componentIds)};`,
    `const labelNames = ${labelNames};`,
    `const field = ${field};`,
    `const section = ${section};`,
    ...fns.map(String),
  ].join('\n');
}
