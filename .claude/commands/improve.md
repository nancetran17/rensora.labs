---
description: Run one improvement loop on a station (simulation, twin, agents, ui), or all of them in parallel
argument-hint: <station|all>
---

Station: $ARGUMENTS

If the station is `all`, launch the `simulation-improver`, `twin-improver`, `agents-improver` and
`ui-improver` subagents in parallel. Otherwise launch only `<station>-improver`.

When they finish, run `npm test` and `npm run score`, then show a before/after table per station.
Keep changes uncommitted unless I ask; to let the factory gate and merge them, push to a branch named
`agent/claude-local/<station>/<short-description>` and open a PR.
