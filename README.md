# Rensora Labs

Mission control for one hospital floor (synthetic "5 West", 24 beds), built by an **agent factory**.

Think of it like a car factory. Each component is a **station** (simulation, twin, agents, ui).
Agents (Claude, Codex, or a person) keep tuning their own station. Every station has an **inspection
sheet** (a scorecard) so "better" is a number, not a vibe. A **quality gate** only lets a change through
when the number goes up and nothing else breaks. The **assembly line** snaps all stations together into
one working product whenever you want, and a **scoreboard** shows how each station and each agent is doing.

```
simulation ──events──▶ twin ──floor state──▶ ui ──▶ mission-control screen
                  └──▶ agents ──tasks──────────┘
```

## Quick start (local, about 30 seconds)

```bash
npm test             # contracts + factory tests (zero dependencies, Node 20+)
npm run score        # every station's scorecard -> out/scores/
npm run assemble     # full shift end to end -> dist/index.html
npm run dashboard    # scoreboard -> out/dashboard/index.html
```

In Claude Code: `/improve agents` (one station) or `/improve all` (four subagents in parallel).
In Codex CLI: `codex "Follow factory/prompts/improve.md for the twin station"`. Both read `AGENTS.md`.

## How the loop works

1. **Score before.** `npm run score` grades every station on frozen test shifts (`contracts/fixtures/`).
2. **Agent tries one idea** inside its station's folder. Same prompt for every agent (`factory/prompts/improve.md`), so it's a fair race.
3. **Score after, then the gate** (`factory/gate.mjs`) decides:
   - 🟢 **auto-merge**: target station went up, no guard broke, no other metric got worse, stayed in its lane
   - 🟡 **needs-human**: touched the exam (eval, contracts, factory), crossed lanes, or traded one metric for another
   - 🔴 **reject**: broke a contract or dropped a score. Thrown away, but still logged
4. **Record** the attempt on the scoreboard (`factory-data` branch), then Pages redeploys the dashboard.

Why agents can't edit `eval/`: it's like a student grading their own exam. The score would go up and the
product wouldn't get better. Raising the bar (harder metrics, new fixtures) is the DRI's job.

## Where things run

| Where | What for |
|---|---|
| **GitHub Actions** (`Agents` workflow) | The always-on loop. Runs while you sleep, same scoring for every agent, full audit trail |
| **Your laptop** (Claude Code subagents, Codex CLI) | Fast iteration while you're actively building |
| **Issues / PRs** (`@claude`, `@codex`) | Hand a specific task to an agent. The gate still grades the PR |

## Repo map

| Path | What |
|---|---|
| `contracts/` | Shared schemas + frozen test shifts (humans own) |
| `components/<station>/` | `src/` code, `eval/score.mjs` scorecard, `test/` contract tests, `AGENTS.md` goal + metrics |
| `factory/` | `score`, `gate`, `assemble`, `record`, `dashboard`, `components.json` (registry, DRIs, gate thresholds) |
| `dashboard/` | Scoreboard page template |
| `.github/workflows/` | `ci` (gate + auto-merge), `agents` (improvement loop), `scoreboard` (Pages), `integration`, `claude` (@mentions) |
| `.claude/` | Per-station subagents and the `/improve` command |

## Adding a station or a teammate

- **New station:** add `components/<id>/` with `src/`, `eval/score.mjs` (export `score()` + `VERSION`), `test/`, `AGENTS.md`, then register it in `factory/components.json`.
- **New DRI:** change `dri` in `factory/components.json` and their line in `.github/CODEOWNERS`. The dashboard shows it on their station's tile.
- **New agent** (e.g. Gemini): add a step to `.github/workflows/agents.yml` that edits the working tree from `out/prompt.md`, and list it in each station's `agents`.

## One-time setup (repo admin)

1. **Secrets** (Settings → Secrets and variables → Actions): `ANTHROPIC_API_KEY` (or `CLAUDE_CODE_OAUTH_TOKEN` from `claude setup-token`), and `OPENAI_API_KEY` for Codex. Agents without a key are skipped.
2. **Let workflows open PRs**: Settings → Actions → General → Workflow permissions → "Read and write" and tick "Allow GitHub Actions to create and approve pull requests".
3. **Pages**: Settings → Pages → Source: **GitHub Actions**.
4. **Claude GitHub app** (for `@claude`): https://github.com/apps/claude. **Codex** `@codex` reviews: connect the repo in Codex cloud settings.
5. **Turn on the schedule** when you're ready to spend tokens: Settings → Variables → `FACTORY_SCHEDULE` = `on` (every 6 hours). Optional `CLAUDE_MODEL`, `CODEX_MODEL`.

Synthetic data only. Never commit real patient information.
