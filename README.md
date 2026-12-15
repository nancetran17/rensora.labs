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

## The control room (monitor + steer)

The scoreboard page is a control room for the whole factory:

- **Needs you**: agent PRs waiting for review, broken guards, and "raise the bar" requests that only a human can do.
- **Assembly line**: every station with its score, weekly trend, and each agent's last attempt, wired together the way data flows (events → floor state + tasks → screen → assembled floor).
- **Gate decisions**: each agent attempt with its verdict, score change, and the agent's own note.
- **Agent leaderboard**: tries, merges, win rate, and points gained per agent.
- **Station detail**: every metric against its target, plus open feedback.

**Steering the agents.** Click **Feedback** on a station (or open a "Station feedback" issue). It becomes a
GitHub issue labeled `feedback` + `station:<id>`. Every agent run on that station reads open feedback first
and prefers acting on it, as long as the score still goes up. When an agent acts on it, it comments on the
issue with the PR and the gate's verdict. Close the issue when you're happy. Pick "Raise the bar" when the
scorecard itself should get harder; that's flagged for you, since agents can't touch the exam.

Live at `https://nancetran17.github.io/rensora.labs/` once Pages is on. Locally: `npm run dashboard`
(your real scores) or `node factory/dashboard.mjs --sample` (a preview with sample data). The ui station's
target design is at `/prototype/`.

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
| `components/ui/prototype/` | Clickable Codex prototype: the ui station's target design (humans own) |
| `factory/` | `score`, `gate`, `assemble`, `record`, `dashboard`, `components.json` (registry, DRIs, gate thresholds) |
| `dashboard/` | Scoreboard page template |
| `.github/workflows/` | `ci` (gate + auto-merge), `agents` (improvement loop), `scoreboard` (Pages), `integration`, `claude` (@mentions) |
| `.claude/` | Per-station subagents and the `/improve` command |

## Adding a station or a teammate

- **New station:** add `components/<id>/` with `src/`, `eval/score.mjs` (export `score()` + `VERSION`), `test/`, `AGENTS.md`, then register it in `factory/components.json`.
- **New DRI:** change `dri` in `factory/components.json` and their line in `.github/CODEOWNERS`. The dashboard shows it on their station's tile.
- **New agent** (e.g. Gemini): add a step to `.github/workflows/agents.yml` that edits the working tree from `out/prompt.md`, and list it in each station's `agents`.

## Tickets and the review queue

Every request is a ticket in a department (simulation, twin, agents, ui). Make one from the control room
(**＋ New ticket**), from GitHub (Issues → New → Ticket), or from a terminal (`npm run ticket -- new ui "..."`).
The agent works it on `agent/<agent>/<dept>/ticket-<n>` and opens a PR labeled `needs-review`. Nothing merges on its
own (`gate.autoMerge` is `false` in `factory/components.json`). In the control room you **Preview** it (ui changes get
a live copy at `/previews/pr-<n>/`), **Approve & go live**, **Send back** with the next prompt, or **Discard**.
Work done outside (Codex cloud, Codex CLI, Claude Code) becomes a ticket automatically when its PR opens.

To act from the control room, click **Connect GitHub** and paste a fine-grained token limited to this repo
(Contents, Issues, Pull requests: read and write). It stays in your browser.

## Three tiers: production, staging, control panel

| Tier | Branch | Where | Who sees it |
|---|---|---|---|
| **Production** | `main` | rensoralabs.com | customers, judges, investors |
| **Staging** | `staging` | staging.rensoralabs.com, plus a preview link for every branch and PR | you and the team |
| **Control panel** | (reads GitHub) | control.rensoralabs.com | you and the team |

Every ticket and agent PR targets `staging`. **Approve** in the review queue merges it into staging; the ticket shows
**On staging**. When you're happy, **Publish to rensoralabs.com** in the control panel merges staging into main; the
shipped tickets close as **Live** (`.github/workflows/release.yml`). Anything merged straight into main is synced back
into staging automatically.

**Adding an engineer to a department:** invite them to the repo (Settings → Collaborators), put their GitHub handle on
that department in `.github/CODEOWNERS` and as `dri` in `factory/components.json`. The control panel shows each
department's owner, and GitHub asks them to review changes to their folder.

## Seeing a change before you approve it

- **See it** on a review card opens the agent's version of the app inside the control panel. Switch to **Side by side**
  or **Wipe** (drag the slider) to compare it with what's on staging now, or **Screenshots** for still pictures.
  Pick desktop, tablet or phone width.
- **Screenshots:** after every Vercel deploy of the app, `.github/workflows/shots.yml` photographs the screens listed
  under `screens` in `factory/components.json` and stores them on the `factory-data` branch (`shots/pr-<n>/`,
  `shots/staging/`, `shots/production/`). Review cards show them as thumbnails and the PR gets a before/after comment.
- **What changed:** agents end their note with a plain-English `What changed:` line; review cards lead with it and the
  **Change log** lists every approved change per department, marked On staging or Live.
- **Staging & production** tab: the whole running app, with what's waiting to be published beside it.
- Vercel keeps previews private by default, so frames show a fallback with an Open-in-new-tab link. To see them inside
  the panel, turn off Vercel Authentication for the app project (Settings → Deployment Protection). To keep it on and
  still get screenshots, add a Protection Bypass for Automation secret as the GitHub secret `VERCEL_AUTOMATION_BYPASS_SECRET`.

## Hosting on Vercel

Two Vercel projects, both imported from this repo. GitHub still runs the agents, tickets and reviews.

| Vercel project | Root directory | Serves | Domain |
|---|---|---|---|
| `rensora-app` | `app` (uses `app/vercel.json`) | **the product**: `main` = production, `staging` branch = staging, a preview URL for every PR | `rensoralabs.com` (+ `www`), `staging.rensoralabs.com` (Git branch `staging`) |
| `rensora-control-room` (yours: `rensoralabsdeveloper`) | repo root (uses `vercel.json`) | control room, `/floor/`, `/prototype/`; builds `main` only | `control.rensoralabs.com` |

The product (`factory/build-app.mjs`) is the whole pipeline, rebuilt on every deploy:
`/` is the mission-control app (today the ui prototype), `/live/` is the real simulation → twin + agents → ui
screen, `/data/*.json` is the real pipeline's output, and `/api/shift?scenario=day&seed=3` runs a shift on the
server. Server functions live in `app/api/`. As stations improve and the ui grows into the prototype, the site picks
it up on the next merge.

- The control room build (`factory/vercel-build.mjs`) reads tickets, PRs and scoreboard rows from GitHub. Set
  `GITHUB_TOKEN` in that project (fine-grained, this repo, read-only) so it isn't rate-limited, and so it keeps working
  if the repo goes private.
- Make a deploy hook in that project (Settings → Git → Deploy Hooks, branch `main`) and save it as the GitHub secret
  `VERCEL_DEPLOY_HOOK`. The Scoreboard workflow pings it so the control room rebuilds when tickets change.
- The review queue's **Preview** and **See it** use each PR's preview of the app project, read from Vercel's PR
  comment (any project whose name contains "control" or "developer" is skipped).
- GitHub Pages keeps working as a backup until you turn it off.

## One-time setup (repo admin)

1. **Secrets** (Settings → Secrets and variables → Actions). Subscriptions work, no API credits needed:
   - **Claude** (Pro/Max): run `claude setup-token`, save it as `CLAUDE_CODE_OAUTH_TOKEN`. (Or a paid `ANTHROPIC_API_KEY`.)
   - **Codex** (ChatGPT Plus/Pro): leave `OPENAI_API_KEY` unset. Codex tickets then go to **Codex cloud**: the ticket
     posts a ready-to-paste prompt, and the PR Codex opens comes back to the ticket and the review queue
     (`pr-intake.yml`). OpenAI says not to put ChatGPT sign-in files in CI for public repos, so the factory doesn't.
     With a paid `OPENAI_API_KEY`, Codex runs inside Actions like Claude does.
2. **Let workflows open PRs**: Settings → Actions → General → Workflow permissions → "Read and write" and tick "Allow GitHub Actions to create and approve pull requests".
3. **Pages**: Settings → Pages → Source: **GitHub Actions**.
4. **Claude GitHub app** (for `@claude`): https://github.com/apps/claude. **Codex** `@codex` reviews: connect the repo in Codex cloud settings.
5. **Turn on the schedule** when you're ready to spend tokens: Settings → Variables → `FACTORY_SCHEDULE` = `on` (every 6 hours). Optional `CLAUDE_MODEL`, `CODEX_MODEL`.

Synthetic data only. Never commit real patient information.
