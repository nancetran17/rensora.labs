#!/usr/bin/env node
// Builds the agent prompt for one ticket: node factory/ticket-prompt.mjs issue.json comments.json > prompt.md
import { readFileSync, existsSync } from 'node:fs';
import { deptOf, agentOf, requestOf, followUps } from './lib/tickets.mjs';
import { registry } from './lib/registry.mjs';

const [issueFile, commentsFile] = process.argv.slice(2);
const issue = JSON.parse(readFileSync(issueFile, 'utf8'));
const comments = commentsFile && existsSync(commentsFile) ? JSON.parse(readFileSync(commentsFile, 'utf8')) : [];
const dept = deptOf(issue);
const comp = registry.components.find((c) => c.id === dept);
const tpl = readFileSync(new URL('prompts/ticket.md', import.meta.url), 'utf8');
const ups = followUps(comments);
const fill = {
  number: issue.number,
  title: issue.title.replace(/^\[[^\]]+\]\s*/, ''),
  dept,
  agent: agentOf(issue),
  goal: comp?.goal || '',
  path: comp?.path || `components/${dept}`,
  request: requestOf(issue),
  followups: ups.length ? ups.map((u, i) => `${i + 1}. (${u.at?.slice(0, 16).replace('T', ' ')}) ${u.text}`).join('\n\n') : '(none yet)',
  extra: dept === 'ui' ? 'The live demo website is `components/ui/prototype/` (plain HTML/CSS/JS, no build). Design and interaction requests usually mean editing those files. Keep it working when opened with `python3 -m http.server` from that folder.' : '',
};
process.stdout.write(tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => String(fill[k] ?? '')));
