// UI scorecard. "Better" = shows every bed and every task that matters, puts urgent work on top,
// stays accessible and light, and renders fast.
import { render } from '../src/index.mjs';
import { loadFixtures } from '../../../factory/lib/fixtures.mjs';
import { buildScorecard, timeIt, round } from '../../../factory/lib/scorecard.mjs';

export const VERSION = 1;
const RANK = { stat: 0, urgent: 1, routine: 2, low: 3 };

// The UI is graded on frozen inputs only (the fixture's end-of-shift answer key plus a fixed task
// set), so changes in other stations can never move the UI's score.
function inputs(fx) {
  const floor = structuredClone(fx.truth.final);
  const kinds = [['rapid_assessment', 'stat'], ['bed_turnover', 'urgent'], ['answer_call_light', 'routine'], ['give_med', 'routine'], ['other', 'low']];
  const tasks = Array.from({ length: 40 }, (_, i) => {
    const [kind, priority] = kinds[(i * 7) % kinds.length];
    const bed = floor.beds[(i * 5) % floor.beds.length];
    return { id: `T-${i + 1}`, t: i * 10, kind, priority, bedId: bed.id, patientId: bed.patientId, assigneeId: null, reason: `Synthetic ${kind} task ${i + 1}`, source: 'agent' };
  });
  return { floor, tasks };
}

export function score() {
  const notes = [];
  let beds = 0, bedsShown = 0, urgent = 0, urgentShown = 0, orderOk = 0, a11y = 0, a11yChecks = 0, bytes = 0, ms = 0, runs = 0;
  for (const fx of loadFixtures()) {
    const inp = inputs(fx);
    const { ms: t, result: html } = timeIt(() => render(structuredClone(inp)), 5);
    ms += t; bytes += html.length; runs++;
    for (const b of inp.floor.beds) { beds++; if (html.includes(`data-bed-id="${b.id}"`)) bedsShown++; }
    const important = inp.tasks.filter((x) => x.priority === 'stat' || x.priority === 'urgent');
    for (const x of important) { urgent++; if (html.includes(`data-task-id="${x.id}"`)) urgentShown++; }
    // urgent work first: positions of task ids in the document should follow priority rank
    const pos = inp.tasks.map((x) => ({ r: RANK[x.priority], at: html.indexOf(`data-task-id="${x.id}"`) })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at);
    if (pos.every((x, i) => i === 0 || pos[i - 1].r <= x.r)) orderOk++;
    // basic accessibility checks
    const checks = [
      /<html[^>]*\slang="/.test(html),
      /<title>[^<]+<\/title>/.test(html),
      /<meta[^>]+name="viewport"/.test(html),
      (html.match(/data-bed-id="[^"]+"[^>]*aria-label="/g) || []).length >= inp.floor.beds.length,
      /<main[\s>]/.test(html),
      /aria-live="/.test(html),
    ];
    a11y += checks.filter(Boolean).length; a11yChecks += checks.length;
  }
  const metrics = {
    beds_shown: { value: round(bedsShown / beds), target: 1, direction: 'higher', weight: 1, guard: true },
    urgent_tasks_shown: { value: round(urgentShown / urgent), target: 1, direction: 'higher', weight: 2 },
    urgent_first: { value: round(orderOk / runs), target: 1, direction: 'higher', weight: 2 },
    accessibility: { value: round(a11y / a11yChecks), target: 1, direction: 'higher', weight: 2 },
    html_kb: { value: round(bytes / runs / 1024, 1), target: 80, direction: 'lower', weight: 0.5 },
    render_ms: { value: round(ms / runs, 2), target: 10, direction: 'lower', weight: 0.25, noise: 0.5 },
  };
  return buildScorecard('ui', VERSION, metrics, notes);
}
