#!/usr/bin/env node
// Builds the control room for Vercel (same site the Scoreboard workflow builds for GitHub Pages).
// Vercel runs this from the repo root (see vercel.json) and serves ./site:
//   /            control room       /floor/      end-of-shift screen       /prototype/  the demo
// Data comes from GitHub: scoreboard rows (factory-data branch), feedback, tickets, open PRs.
// Public repo: works with no token. Private repo: set GITHUB_TOKEN in the Vercel project
// (fine-grained, this repo only, Contents + Issues + Pull requests: read).
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, existsSync, readdirSync, cpSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const repo = process.env.GITHUB_REPOSITORY
  || (process.env.VERCEL_GIT_REPO_OWNER && `${process.env.VERCEL_GIT_REPO_OWNER}/${process.env.VERCEL_GIT_REPO_SLUG}`)
  || 'nancetran17/rensora.labs';
const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'rensora-factory-build' };
if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

async function get(path, fallback) {
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}${path}`, { headers });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    return path.includes('/tarball/') ? Buffer.from(await res.arrayBuffer()) : await res.json();
  } catch (e) {
    console.warn(`github ${path}: ${e.message} (continuing without it)`);
    return fallback;
  }
}

const out = 'out/vercel';
const site = 'site';
rmSync(site, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

// scoreboard rows: one JSON file per row on the factory-data branch
const rowsDir = join(tmpdir(), 'factory-data');
rmSync(rowsDir, { recursive: true, force: true });
mkdirSync(rowsDir, { recursive: true });
const tar = await get('/tarball/factory-data', null);
let rows = join(rowsDir, 'none');
if (tar) {
  writeFileSync(join(rowsDir, 'fd.tgz'), tar);
  execFileSync('tar', ['-xzf', 'fd.tgz'], { cwd: rowsDir });
  const top = readdirSync(rowsDir).find((d) => d !== 'fd.tgz');
  if (top && existsSync(join(rowsDir, top, 'rows'))) rows = join(rowsDir, top, 'rows');
}

const save = (name, data) => { writeFileSync(`${out}/${name}`, JSON.stringify(data)); return `${out}/${name}`; };
const issues = save('issues.json', await get('/issues?labels=feedback&state=open&per_page=100', []));
const pulls = save('pulls.json', await get('/pulls?state=open&per_page=100', []));
const merged = save('merged.json', await get('/pulls?state=closed&sort=updated&direction=desc&per_page=60', []));
const tickets = save('tickets.json', await get('/issues?labels=ticket&state=all&sort=updated&per_page=100', []));

const node = (args) => execFileSync(process.execPath, args, { stdio: 'inherit' });
try { node(['factory/assemble.mjs', '--scenario', 'night', '--seed', '1']); } catch { console.warn('assemble failed; the control room shows it'); }
node(['factory/dashboard.mjs', '--rows', rows, '--out', site, '--no-score',
  '--issues', issues, '--pulls', pulls, '--merged', merged, '--tickets', tickets, ...(existsSync('dist/run.json') ? ['--assembly', 'dist/run.json'] : [])]);
if (existsSync('dist/index.html')) { mkdirSync(`${site}/floor`, { recursive: true }); cpSync('dist/index.html', `${site}/floor/index.html`); }
cpSync('components/ui/prototype', `${site}/prototype`, { recursive: true });
console.log(`control room for ${repo} -> ${site}/`);
