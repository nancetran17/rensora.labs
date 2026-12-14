# Station: ui

**Goal:** the mission-control screen. One glance should tell a charge nurse which bed needs them now.
The north star is the isometric 3D floor in the mockup (`mockups/mission-control/index.html` in
project files), with the task list beside it.

**Contract:** `render({ floor, tasks }) -> string` (one self-contained HTML document).
Beds carry `data-bed-id`, tasks carry `data-task-id`.

**Scorecard (`eval/score.mjs`):**

| Metric | Meaning | Target |
|---|---|---|
| beds_shown (guard) | every bed is on screen | 1 |
| urgent_tasks_shown | every stat/urgent task is visible | 1 |
| urgent_first | tasks appear in priority order | 1 |
| accessibility | lang, title, viewport, aria-labels on beds, main landmark, aria-live tasks | 1 |
| html_kb | page weight | ≤ 80 |
| render_ms | render time | ≤ 10 |

**Ideas:** sort tasks by priority, add aria labels, then port the isometric floor from the mockup.
