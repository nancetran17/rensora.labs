# Station: agents

**Goal:** lower the charge nurse's cognitive load. Catch every deteriorating patient early, don't cry
wolf, and turn the event stream into a short, explained, assigned task list.

**Contract:** `createAgents({ floor }) -> { observe(event) -> task[] }`. Every task needs a `reason`
a tired nurse would understand at 3 AM.

**Scorecard (`eval/score.mjs`):**

| Metric | Meaning | Target |
|---|---|---|
| task_valid (guard) | tasks match `task.schema.json` | 1 |
| deterioration_recall | share of deteriorating patients flagged within 2h | 1 |
| alert_precision | useful alerts / all rapid-assessment alerts (repeats count as noise) | ≥ 0.9 |
| minutes_to_alert | median minutes from onset to first alert | ≤ 30 |
| tasks_per_nurse_hour | total tasks per bedside nurse per hour (less is calmer) | ≤ 2 |
| tasks_assigned | tasks routed to the right nurse | 1 |
| reasons_explained | tasks with a real explanation | 1 |
| runtime_ms | time to process the fixtures | ≤ 50 |

**Ideas:** multi-vital early warning (NEWS2-style), trends instead of single readings, de-duplicating
alerts per patient, batching routine tasks, artifact filtering (one weird reading among normal ones).
No LLM calls in this station yet: keep it deterministic so the score means something.
