# Station: ui

**Goal:** the mission-control screen. One glance should tell a charge nurse which bed needs them now.
The north star is the clickable prototype in `prototype/` (isometric floor, room view, "needs attention"
panel, what-if shift comparisons). Open it with `cd components/ui/prototype && python3 -m http.server 3000`.
It's a reference: read it, borrow from it, don't edit it.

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

**Ideas:** sort tasks by priority, add aria labels, then port the prototype's floor view and "needs attention" panel, driven by `floor` and `tasks` instead of hard-coded data.
