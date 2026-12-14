#!/usr/bin/env node
// Tickets from the terminal (needs the GitHub CLI, `gh`, signed in).
//   npm run ticket -- new <dept> "request" [--agent claude|codex]   ask an agent to do it (goes to review)
//   npm run ticket -- log <dept> "request" [--by claude-code|codex] record work you're doing locally
//   npm run ticket -- list                                          open tickets by department
// Logged tickets don't start an agent. Put "Closes #<n>" in your PR so the ticket closes when it merges.
import { execFileSync } from 'node:child_process';
import { componentIds } from './lib/registry.mjs';
import { deptOf, agentOf, isLogged } from './lib/tickets.mjs';

const [cmd, dept, text, ...rest] = process.argv.slice(2);
const opt = (k, d) => (rest.includes(k) ? rest[rest.indexOf(k) + 1] : d);
const gh = (args) => execFileSync('gh', args, { encoding: 'utf8' });
const repo = process.env.GITHUB_REPOSITORY || (() => {
  try {
    const url = execFileSync('git', ['remote', 'get-url', 'origin'], { encoding: 'utf8' });
    const m = url.match(/github\.com[:/]([^/]+\/[^/\s]+?)(?:\.git)?\/?\s*$/);
    if (m) return m[1];
  } catch { /* not a git checkout */ }
  return 'nancetran17/rensora.labs';
})();

function create({ title, body, labels }) {
  const args = ['api', `repos/${repo}/issues`, '-f', `title=${title}`, '-f', `body=${body}`, '--jq', '.number'];
  for (const l of labels) args.push('-f', `labels[]=${l}`);
  return gh(args).trim();
}

try {
  if (cmd === 'new' || cmd === 'log') {
    if (!componentIds.includes(dept) || !text) throw new Error(`usage: npm run ticket -- ${cmd} <${componentIds.join('|')}> "request"`);
    const title = `[${dept}] ${text.split('\n')[0].slice(0, 70)}`;
    if (cmd === 'new') {
      const agent = opt('--agent', 'claude');
      const n = create({ title, labels: ['ticket', `station:${dept}`, `agent:${agent}`], body: `### Department\n\n${dept}\n\n### Agent\n\n${agent}\n\n### Request\n\n${text}\n` });
      console.log(`ticket #${n} created; ${agent} will pick it up. https://github.com/${repo}/issues/${n}`);
    } else {
      const by = opt('--by', 'claude-code');
      const n = create({ title, labels: ['ticket', 'logged', `station:${dept}`, `agent:${by}`], body: `### Department\n\n${dept}\n\n### Agent\n\n${by} (local)\n\n### Request\n\n${text}\n\n_Logged from a local ${by} session. Closes when the PR that says "Closes #<this>" merges._\n` });
      console.log(`logged as ticket #${n}. Add "Closes #${n}" to your PR description. https://github.com/${repo}/issues/${n}`);
    }
  } else if (cmd === 'list') {
    const issues = JSON.parse(gh(['api', `repos/${repo}/issues?labels=ticket&state=open&per_page=100`]));
    for (const d of componentIds) {
      const mine = issues.filter((i) => deptOf(i) === d);
      console.log(`\n${d} (${mine.length})`);
      for (const i of mine) console.log(`  #${i.number} ${i.title}  [${isLogged(i) ? 'local' : agentOf(i)}]`);
    }
  } else {
    console.log('usage: npm run ticket -- new|log <dept> "request"  |  npm run ticket -- list');
  }
} catch (e) {
  console.error(e.message.includes('ENOENT') ? 'Needs the GitHub CLI: https://cli.github.com (then `gh auth login`).' : e.message);
  process.exit(1);
}
