// SAMPLE DATA for previewing the control room before any agent has run. Everything here is made up
// and the page shows a "sample data" banner whenever it's used. Never mixed with real rows.
export function sampleData(components) {
  let seed = 42;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
  const start = Date.parse('2026-12-01T09:00:00Z');
  const score = { simulation: 96.2, twin: 96.4, agents: 53.8, ui: 52.7 };
  const metricNames = {
    simulation: ['contract_valid', 'deterministic', 'stable_vitals_normal', 'beds_have_nurse', 'vitals_cadence_ok', 'event_type_coverage'],
    twin: ['snapshot_valid', 'state_accuracy', 'us_per_event'],
    agents: ['task_valid', 'deterioration_recall', 'alert_precision', 'minutes_to_alert', 'tasks_per_nurse_hour'],
    ui: ['beds_shown', 'urgent_tasks_shown', 'urgent_first', 'accessibility', 'html_kb'],
  };
  const snap = () => Object.fromEntries(components.map((c) => [c.id, {
    score: +score[c.id].toFixed(2), version: 1, guardFailed: false,
    metrics: Object.fromEntries(metricNames[c.id].map((m, i) => {
      const n = i < 1 ? 1 : Math.min(1, score[c.id] / 100 + (i % 3) * 0.05 - (i === 2 ? 0.25 : 0));
      return [m, { value: +n.toFixed(3), target: 1, direction: 'higher', normalized: Math.max(0, +n.toFixed(3)) }];
    })),
  }]));
  const notes = {
    agents: ['Alert on 2+ abnormal vitals together instead of SpO2 alone (#3).', 'One rapid-assessment alert per patient per episode; repeats suppressed.', 'Ignore a single low SpO2 reading when the next one is normal (probe artifact).', 'Route tasks to the assigned nurse; batch med passes by station.'],
    ui: ['Sort task list stat → urgent → routine.', 'Add lang, viewport, main landmark and aria-labels on beds.', 'Announce new stat tasks with aria-live.'],
    twin: ['Handle nurse_assign and bed_status events.', 'Index beds and patients by id for O(1) lookups.'],
    simulation: ['Assign a nurse and start vitals for new admits.', 'Add fall_risk events for high-acuity patients at night.'],
  };
  const history = [];
  let t = start;
  history.push({ ts: new Date(t).toISOString(), kind: 'main', sha: 'd6ecbce', scores: snap() });
  for (let i = 0; i < 46; i++) {
    t += (2 + rand() * 5) * 3600e3;
    const c = components[Math.floor(rand() * components.length)].id;
    const agent = rand() < 0.55 ? 'claude' : 'codex';
    const r = rand();
    const room = 100 - score[c];
    let decision, delta;
    if (r < 0.42 && room > 1) { decision = 'auto-merge'; delta = +(room * (0.08 + rand() * 0.25)).toFixed(2); }
    else if (r < 0.62) { decision = 'needs-human'; delta = +(rand() * 3).toFixed(2); }
    else { decision = 'reject'; delta = +(-rand() * 4).toFixed(2); }
    const list = notes[c];
    const pr = 2 + i;
    history.push({ ts: new Date(t).toISOString(), kind: 'attempt', agent, component: c, pr: decision === 'reject' ? null : pr, url: null, decision, delta, note: decision === 'reject' ? 'Tried tightening thresholds; recall dropped, so the gate threw it away.' : list[i % list.length], scores: snap() });
    if (decision === 'auto-merge') {
      score[c] = Math.min(100, score[c] + delta);
      history.push({ ts: new Date(t + 60e3).toISOString(), kind: 'main', sha: Math.floor(rand() * 1e8).toString(16), scores: snap() });
    }
  }
  return {
    generatedAt: new Date(t + 3600e3).toISOString(),
    history,
    feedback: [
      { number: 12, title: '[feedback] Night nurses hate double pages', body: '', url: null, station: 'agents', kind: 'Priority', createdAt: new Date(t - 20 * 3600e3).toISOString(), comments: 2, author: 'nancetran17' },
      { number: 15, title: '[feedback] Make the floor view look like the prototype', body: '', url: null, station: 'ui', kind: 'Idea', createdAt: new Date(t - 8 * 3600e3).toISOString(), comments: 0, author: 'nancetran17' },
      { number: 16, title: '[feedback] Score the discharge rush, not just night shift', body: '', url: null, station: 'simulation', kind: 'Raise the bar', createdAt: new Date(t - 3 * 3600e3).toISOString(), comments: 0, author: 'nancetran17' },
    ],
    openPRs: [
      { number: 41, title: '[codex] improve twin (+2.1)', url: null, ref: 'agent/codex/twin/123', createdAt: new Date(t - 5 * 3600e3).toISOString() },
      { number: 44, title: '[claude] improve ui (+1.4)', url: null, ref: 'agent/claude/ui/456', createdAt: new Date(t - 2 * 3600e3).toISOString() },
    ],
    assembly: { scenario: 'night', seed: 1, events: 346, tasks: 61, stat: 3, problems: [] },
  };
}
