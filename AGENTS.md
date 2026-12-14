# AGENTS.md · how to work in this repo (read by Claude Code, Codex, and humans)

Rensora Labs builds **mission control for one hospital floor** ("5 West", 24 beds, synthetic data only).
The repo is an **agent factory**: each component is a station, agents keep improving their station,
a scorecard measures "better", and an assembly line snaps the stations together.

## The map

| Path | What it is | Who changes it |
|---|---|---|
| `contracts/schemas/` | The shared language: patient, nurse, bed, task, event, floor | Humans only |
| `contracts/fixtures/` | Frozen test shifts every station is graded on | Humans only (`npm run fixtures`) |
| `components/<station>/src/` | The station's code | Agents and humans |
| `components/<station>/eval/` | The station's scorecard (the exam) | Humans only |
| `components/<station>/AGENTS.md` | Goal, metrics, ideas for that station | Humans only |
| `factory/` | Scoring, gate, assembly, dashboard | Humans only |
| `app/` | The product site (rensoralabs.com): build config and server functions (`app/api/`) | Humans, or a ticket that asks for it |

Stations: `simulation` → events → `twin` (floor state) + `agents` (tasks) → `ui` (screen).

## Rules for every agent

1. **Stay in your lane.** Only edit files under `components/<your station>/` (not its `eval/` or `AGENTS.md`).
   Anything else makes the gate hand your change to a human instead of merging it.
2. **Never change the exam.** Don't edit scorecards, fixtures, contracts, or the factory to raise a score.
   If you think the exam is wrong, say so in your final message and stop.
3. **Honor the contract.** Inputs and outputs must match `contracts/schemas/`. Contract tests are guard
   metrics: break one and the station scores 0.
4. **Measure before and after.** `npm run score -- <station>` before you start and after you finish.
   Only a higher score counts. `npm test` must pass.
5. **Small, real improvements.** One idea per run. No hard-coding fixture answers (e.g. special-casing
   patient IDs or seeds): the fixtures get swapped and that code will fail.
6. **Synthetic data only.** Never add real patient data, real names, or PHI.
7. **Zero dependencies.** Plain Node 20+ ESM. Don't add npm packages without a human.
8. **Explain your change** in one or two sentences at the end (what you changed, why it should help).

## Tickets (how people ask for changes)

Each component is a **department**. Every request is a **ticket** (a GitHub issue labeled `ticket` +
`station:<dept>`), and every result waits in the DRI's **review queue**. Nothing merges without them.

**If a person is asking you for a change in a local session (Claude Code, Codex CLI):** log it first so it
shows on the control room, then reference it.

```bash
npm run ticket -- log ui "make overdue alerts orange" --by claude-code   # or --by codex
# -> prints the ticket number; put "Closes #<n>" in the PR description
```

Work the request on a branch, open a PR with `Closes #<n>`, and leave merging to the person.
If you forget to log it, the PR is turned into a ticket when it opens (department = the component folder it changes).
**Codex cloud:** if the ticket gave you a prompt, keep the `Closes #<n>` line it asks for.
When working a ticket for the `ui` department, the live demo in `components/ui/prototype/` is yours to edit
(background score runs still leave it alone).

## Commands

```bash
npm test                         # contract tests + factory tests
npm run score                    # all scorecards -> out/scores/*.json
npm run score -- agents          # one station
npm run assemble                 # full pipeline -> dist/index.html (end-of-shift screen)
npm run dashboard                # local scoreboard -> out/dashboard/index.html
npm run ticket -- list           # open tickets by department
```
