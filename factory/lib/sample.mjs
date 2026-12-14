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
    ...sampleTickets(t),
  };
}

// Sample tickets across the four departments, in every state the board shows.
function sampleTickets(t) {
  const iso = (h) => new Date(t - h * 3600e3).toISOString();
  const T = [
    // [n, dept, agent, request, status, hoursAgo, comments]
    [51, 'ui', 'claude', 'Make overdue tasks orange on the bed cards', 'review', 3, 3],
    [52, 'ui', 'codex', 'Show a small vitals sparkline when you hover a room', 'working', 1, 1],
    [53, 'ui', 'claude', 'Bigger room numbers; nurses read them from across the hall', 'queued', 0.2, 0],
    [48, 'ui', 'codex', 'Move the shift clock to the top right', 'live', 26, 4],
    [50, 'agents', 'claude', 'Batch med-pass tasks by station', 'staging', 9, 3],
    [47, 'ui', 'claude', 'Room drawer shows the last 3 vitals', 'staging', 12, 2],
    [54, 'agents', 'claude', 'Stop paging twice for the same patient within 10 minutes', 'review', 5, 2],
    [55, 'agents', 'codex', 'Suggest who should take a new admit based on current load', 'question', 4, 2],
    [49, 'twin', 'claude', 'Track which beds are being cleaned (turnover state)', 'done', 30, 3],
    [56, 'twin', 'codex', 'Keep the last 6 hours of vitals per patient for trends', 'working', 0.5, 1],
    [57, 'simulation', 'claude', 'Add a discharge rush between 10am and noon on the day shift', 'review', 2, 2],
    [58, 'simulation', 'claude-code', 'Seeded call-light storms after med pass (done locally)', 'logged', 6, 0],
  ];
  const tickets = [], pulls = [];
  let pr = 60;
  for (const [n, dept, agent, req, st, h, comments] of T) {
    const labels = ['ticket', `station:${dept}`, `agent:${agent}`];
    if (st === 'working') labels.push('working');
    if (st === 'question') labels.push('needs-answer');
    if (st === 'logged') labels.push('logged');
    if (st === 'staging') labels.push('on-staging');
    if (st === 'live') labels.push('live');
    tickets.push({
      number: n, title: `[${dept}] ${req}`, body: `### Department\n\n${dept}\n\n### Agent\n\n${agent}\n\n### Request\n\n${req}\n`,
      state: st === 'done' || st === 'live' ? 'closed' : 'open', state_reason: st === 'done' || st === 'live' ? 'completed' : null, labels: labels.map((name) => ({ name })),
      html_url: null, comments, created_at: iso(h + 1), updated_at: iso(h), closed_at: st === 'done' || st === 'live' ? iso(h) : null, user: { login: 'nancetran17' },
    });
    if (st === 'review') {
      pulls.push({
        number: ++pr, title: `[${dept}] ${req}`, state: 'open', draft: false, merged_at: null, html_url: null, created_at: iso(h), updated_at: iso(h),
        body: `Ticket #${n} · **${agent}** in the **${dept}** department. Closes #${n}\n\n**Agent's note:**\n\n> ${{
          ui: 'Overdue tasks now get an orange edge and an "overdue 12m" tag on the bed card; colors pass contrast on the dark floor.',
          agents: 'Repeat pages for the same patient inside 10 minutes fold into the first alert; recall unchanged, alert precision up.',
          simulation: 'Day shift now writes 6 to 9 discharge orders between 10:00 and 12:00, seeded, so the rush is the same every run.',
        }[dept]}\n`,
        labels: ['needs-review', `station:${dept}`, `agent:${agent}`].map((name) => ({ name })), head: { ref: `agent/${agent}/${dept}/ticket-${n}`, sha: 'sample' }, base: { ref: 'staging' }, user: { login: 'github-actions[bot]' },
      });
    }
  }
  pulls.push({
    number: 59, title: '[codex] improve agents (+3.2)', state: 'open', draft: false, merged_at: null, html_url: null, created_at: iso(8), updated_at: iso(8),
    body: "Automated improvement attempt by **codex** on the **agents** station.\n\n**Agent's note:**\n\n> Weigh respiratory rate with SpO2 before raising a rapid-assessment task.\n",
    labels: ['needs-review', 'station:agents', 'agent:codex'].map((name) => ({ name })), head: { ref: 'agent/codex/agents/789', sha: 'sample' }, base: { ref: 'staging' }, user: { login: 'github-actions[bot]' },
  });
  const release = { ahead: 2, behind: 0, commits: [{ sha: 'a1', message: '[agents] Batch med-pass tasks by station (#58)' }, { sha: 'b2', message: '[ui] Room drawer shows the last 3 vitals (#57)' }] };
  return { tickets, pulls, previews: [61], release };
}
