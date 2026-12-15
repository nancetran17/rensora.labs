// Agents station: watches the event stream and turns it into a short, prioritized task list
// for nurses. The goal is LESS cognitive load: catch real deterioration early, without crying wolf.
// Contract: createAgents({ floor }) -> { observe(event) -> task[] }
//   tasks follow task.schema.json. Every task needs a plain-language reason.
//   Agents suggest, humans approve: every task is emitted with status 'suggested' and a dueT
//   (todo tasks may later be re-emitted as 'done' with evidence, see todos.mjs).
//   Optional: shiftStart = minutes after midnight the shift began (default 7 PM), used to read "by 4 AM".
import { createTodos } from './todos.mjs';

// Minutes from creation until a task counts as overdue, by priority.
const DUE_IN = { stat: 15, urgent: 30, routine: 120, low: 240 };
// A float nurse is the first choice for uncovered beds until they carry this many patients.
const FLOAT_MAX_BEDS = 4;

// ---- Early warning (NEWS2-style) -------------------------------------------------------------
// Each vital gets 0-3 points by how far it sits from normal; the sum is the early warning score.
const BANDS = {
  rr: [[8, 3], [11, 1], [20, 0], [24, 2], [Infinity, 3]],
  spo2: [[91, 3], [93, 2], [95, 1], [Infinity, 0]],
  sbp: [[90, 3], [100, 2], [110, 1], [219, 0], [Infinity, 3]],
  hr: [[40, 3], [50, 1], [90, 0], [110, 1], [130, 2], [Infinity, 3]],
  temp: [[35, 3], [36, 1], [38, 0], [39, 1], [Infinity, 2]],
};
const VITALS = Object.keys(BANDS);
const points = (k, x) => (typeof x === 'number' ? BANDS[k].find(([hi]) => x <= hi)[1] : 0);
const scoreParts = (v) => Object.fromEntries(VITALS.map((k) => [k, points(k, v[k])]));
const sum = (p) => VITALS.reduce((s, k) => s + p[k], 0);

// How much a vital must move in its "bad" direction before we call it a real change.
const DRIFT = { hr: 10, rr: 3, spo2: -2, sbp: -10, temp: 0.5 };
const LABEL = { hr: 'HR', rr: 'RR', spo2: 'SpO2', sbp: 'BP', temp: 'Temp' };
const TREND_WINDOW = 240; // minutes of history that define "this patient's normal"
const HIGH = 7;           // NEWS2 high-risk band
const ALERT = 5;          // NEWS2 medium-risk band: needs a bedside assessment
const RESOLVED = 2;       // score at or below this on two readings in a row ends an episode
const BASELINE_GAP = 45;   // ignore the last 45 min when judging "normal", so an early slide is not baked in
const REALERT_AFTER = 120; // minutes an open alert gets before we escalate again

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const fmt = (k, x) => (k === 'spo2' ? `SpO2 ${x}%` : k === 'sbp' ? `BP ${x} systolic` : k === 'temp' ? `Temp ${x}°C` : `${LABEL[k]} ${x}`);

export function createAgents({ floor, shiftStart }) {
  let n = 0;
  const assignee = {}; // bedId -> nurseId
  const nurses = {}; // nurseId -> nurse (status tracked locally)
  const acuityByBed = {}; // bedId -> acuity of the patient in it
  const uncovered = new Set(); // beds whose nurse called out and nobody has picked up yet
  const calledOut = {}; // bedId -> alias of the nurse who called out
  const suggestions = {}; // rebalance taskId -> { bedId, nurseId }

  for (const nr of floor.nurses) {
    nurses[nr.id] = { ...nr };
    for (const b of nr.assignedBedIds) assignee[b] = nr.id;
  }
  for (const p of floor.patients || []) if (p.bedId && p.status !== 'discharged') acuityByBed[p.bedId] = p.acuity ?? 1;

  const onDuty = (nr) => nr && nr.status !== 'absent';
  const charge = () => Object.values(nurses).find((nr) => nr.role === 'charge' && onDuty(nr)) || null;
  const routeTo = (bedId) => {
    if (!bedId) return null;
    if (assignee[bedId] && onDuty(nurses[assignee[bedId]])) return assignee[bedId];
    // Bed has no working nurse (sick call): the charge nurse owns it until someone is assigned.
    return uncovered.has(bedId) ? charge()?.id ?? null : null;
  };

  const make = (t, kind, priority, reason, { bedId = null, patientId = null, assigneeId = null, agent = 'baseline-rules' } = {}) => ({
    id: `T-${++n}`, t, kind, priority, bedId, patientId, assigneeId, reason,
    source: 'agent', agent, status: 'suggested', dueT: t + DUE_IN[priority],
  });
  const task = (e, kind, priority, reason, agent = 'baseline-rules') =>
    make(e.t, kind, priority, reason, { bedId: e.bedId ?? null, patientId: e.patientId ?? null, assigneeId: routeTo(e.bedId), agent });

  // Who can take more patients? Acuity-weighted load (sum of patient acuity) and head count.
  function loads() {
    const out = {};
    for (const nr of Object.values(nurses)) if (nr.role === 'bedside' && onDuty(nr)) out[nr.id] = { weight: 0, count: 0 };
    for (const [bedId, nid] of Object.entries(assignee)) {
      if (!out[nid] || uncovered.has(bedId)) continue;
      out[nid].weight += acuityByBed[bedId] ?? 0;
      out[nid].count += acuityByBed[bedId] != null ? 1 : 0;
    }
    return out;
  }

  function pickNurse(load) {
    const ids = Object.keys(load);
    if (!ids.length) return null;
    const floatFirst = (id) => (nurses[id].float && load[id].count < FLOAT_MAX_BEDS ? 0 : 1);
    ids.sort((a, b) => floatFirst(a) - floatFirst(b) || load[a].weight - load[b].weight || load[a].count - load[b].count || a.localeCompare(b));
    return ids[0];
  }

  const countPatients = (c) => `${c} patient${c === 1 ? "" : "s"}`;

  // One rebalance task per uncovered bed, sickest first, spreading the beds across nurses as we go.
  // Empty beds stay uncovered (tasks route to charge) but don't need a nurse yet, so no task.
  function coverTasks(t, extra = '') {
    const boss = charge();
    const load = loads();
    const beds = [...uncovered].filter((b) => acuityByBed[b] != null).sort((a, b) => (acuityByBed[b] ?? 0) - (acuityByBed[a] ?? 0) || a.localeCompare(b));
    return beds.map((bedId) => {
      const acuity = acuityByBed[bedId];
      const why = `${calledOut[bedId] || 'their nurse'} called out${extra}`;
      const pick = pickNurse(load);
      const bedLabel = `${bedId} (acuity ${acuity})`;
      let reason;
      if (pick) {
        const l = load[pick];
        reason = `Cover ${bedLabel} with ${nurses[pick].alias}: ${why}, ${nurses[pick].alias} has ${countPatients(l.count)} (acuity load ${l.weight})`;
        l.weight += acuity;
        l.count += 1;
      } else {
        reason = `Cover ${bedLabel}: ${why}, and no bedside nurse is free. Call staffing for a float nurse`;
      }
      const tk = make(t, 'rebalance_assignment', 'urgent', reason, { bedId, assigneeId: boss?.id ?? null });
      if (pick) suggestions[tk.id] = { bedId, nurseId: pick };
      return tk;
    });
  }

  const cover = (bedId, nurseId) => {
    assignee[bedId] = nurseId;
    uncovered.delete(bedId);
    delete calledOut[bedId];
  };


  // patientId -> { history: [{t, v, parts, score}], episode: null | { lastAlert, peak, calm }, held: reading|null }
  const patients = {};

  function earlyWarning(e) {
    const v = e.payload?.vitals;
    if (!v || !e.patientId) return [];
    const p = (patients[e.patientId] ??= { history: [], episode: null, held: null });
    const parts = scoreParts(v);
    const score = sum(parts);
    const now = { t: e.t, v, parts, score };

    // Baseline = this patient's own recent normal (median of the last few hours of readings).
    const recent = p.history.filter((h) => h.t >= e.t - TREND_WINDOW && h.t <= e.t - BASELINE_GAP);
    const base = recent.length ? recent : p.history.slice(-1);
    const baseline = base.length
      ? { t: base[0].t, score: median(base.map((h) => h.score)), ...Object.fromEntries(VITALS.map((k) => [k, median(base.map((h) => h.v[k]))])) }
      : null;
    const drifting = baseline
      ? VITALS.filter((k) => typeof v[k] === 'number' && (DRIFT[k] > 0 ? v[k] - baseline[k] >= DRIFT[k] : v[k] - baseline[k] <= DRIFT[k]))
      : [];
    const worse = baseline ? VITALS.filter((k) => parts[k] > 0) : [];

    // Artifact filter: one vital suddenly way off while everything else matches the patient's normal
    // (e.g. a probe slipping off a finger). Hold it and wait for the next reading to confirm.
    const lastScore = p.history.length ? p.history[p.history.length - 1].score : 0;
    const lone = baseline && worse.length === 1 && drifting.length <= 1 && lastScore <= RESOLVED && !p.held;
    p.history.push(now);
    if (lone && score > lastScore) { p.held = now; return []; }
    p.held = null;

    // Episode bookkeeping: an episode ends once the score settles back down on two readings in a row.
    if (p.episode) {
      p.episode.calm = score <= RESOLVED ? p.episode.calm + 1 : 0;
      if (p.episode.calm >= 2) p.episode = null;
    }

    const rising = baseline && score - baseline.score >= 2;
    // Slow decline: several vitals drifting the wrong way together, even before any one is alarming.
    const decline = baseline && drifting.length >= 3 && score >= 2 && rising;
    const trigger = (score >= ALERT && (rising || score >= HIGH)) || decline;

    if (!p.episode) {
      if (!trigger) return [];
      p.episode = { lastAlert: e.t, peak: score, calm: 0 };
      return [task(e, 'rapid_assessment', score >= ALERT ? 'stat' : 'urgent', explain(now, baseline, drifting, rising), 'early-warning')];
    }
    // Already alerted this episode. While the team is still working that alert (2h), stay quiet.
    // After that, re-alert only if the patient climbs past the worst score seen so far.
    const climbing = e.t - p.episode.lastAlert >= REALERT_AFTER && score >= HIGH && score >= p.episode.peak + 2;
    p.episode.peak = Math.max(p.episode.peak, score);
    if (!climbing) return [];
    p.episode.lastAlert = e.t;
    return [task(e, 'rapid_assessment', 'stat', `Still getting worse after earlier alert. ${explain(now, baseline, drifting, true)}`, 'early-warning')];
  }

  // "Early warning 7 and rising: RR 26, SpO2 91% (down 5 in 2h), HR 112 (up 25 in 2h). Assess now."
  function explain(now, baseline, drifting, rising) {
    const hours = baseline ? Math.max(1, Math.round((now.t - baseline.t) / 60)) : 0;
    const shown = VITALS.filter((k) => now.parts[k] > 0 || drifting.includes(k))
      .sort((a, b) => now.parts[b] - now.parts[a] || drifting.includes(b) - drifting.includes(a))
      .slice(0, 4);
    const bits = shown.map((k) => {
      if (!drifting.includes(k)) return fmt(k, now.v[k]);
      const d = Math.round((now.v[k] - baseline[k]) * 10) / 10;
      return `${fmt(k, now.v[k])} (${d > 0 ? 'up' : 'down'} ${Math.abs(d)} in ${hours}h)`;
    });
    const head = `Early warning ${now.score}${rising ? ' and rising' : ''}`;
    const action = now.score >= HIGH ? 'Assess now; consider rapid response.' : 'Assess now.';
    return `${head}: ${bits.join(', ')}. ${action}`;
  }
  const balancer = createLoadBalancer({ floor, assignee, bedside: () => Object.values(nurses).filter((x) => x.role === 'bedside' && onDuty(x)) });
  const todos = createTodos({ floor, assignee, shiftStart });
  // Every task leaves here as a suggestion with a due time, whichever helper made it.
  const finish = (list) => list.map((tk) => ({ ...tk, status: tk.status ?? 'suggested', dueT: tk.dueT ?? tk.t + DUE_IN[tk.priority] }));

  function observe(e) {
    return finish(route(e));
  }

  function route(e) {
    balancer.track(e);
    todos.onEvent(e);
    switch (e.type) {
      case 'message':
        return todos.onMessage(e, () => `T-${++n}`);
      case 'nurse_assign':
        if (e.bedId && e.nurseId) cover(e.bedId, e.nurseId);
        return [];
      case 'admit': {
        const p = e.payload?.patient;
        if (e.bedId) acuityByBed[e.bedId] = p?.acuity ?? 1;
        return balancer.check(e);
      }
      case 'nurse_absent': {
        const nr = nurses[e.nurseId];
        if (!nr || nr.status === 'absent') return [];
        nr.status = 'absent';
        for (const [bedId, nid] of Object.entries(assignee)) if (nid === nr.id) { uncovered.add(bedId); calledOut[bedId] = nr.alias; delete assignee[bedId]; }
        return coverTasks(e.t);
      }
      case 'nurse_arrive': {
        const nr = e.payload?.nurse;
        if (!nr?.id) return [];
        nurses[nr.id] = { ...nr, status: 'on_duty' };
        for (const b of nr.assignedBedIds || []) cover(b, nr.id);
        // A float nurse changes the best answer for beds still waiting on cover.
        if (!nr.float || nr.role !== 'bedside' || !uncovered.size) return [];
        return coverTasks(e.t, ` and ${nr.alias} just arrived to float`);
      }
      case 'task_action': {
        const sg = suggestions[e.payload?.taskId];
        if (sg && e.payload.action === 'approve' && uncovered.has(sg.bedId)) cover(sg.bedId, sg.nurseId);
        return [];
      }
      case 'vitals': {
        const alerts = earlyWarning(e);
        return alerts.length ? [...alerts, ...balancer.flag(e)] : [];
      }
      case 'call_light':
        return [task(e, 'answer_call_light', 'routine', `Call light: ${e.payload.reason}`)];
      case 'med_due':
        return [task(e, 'give_med', 'routine', `Due: ${e.payload.med}`)];
      case 'discharge':
        if (e.bedId) delete acuityByBed[e.bedId];
        return [task(e, 'bed_turnover', 'urgent', 'Patient left, bed needs cleaning for next admit'), ...balancer.check(e)];
      default:
        return [];
    }
  }
  return { observe };
}

// Workload balancer: tracks each bedside nurse's acuity-weighted load and, when one nurse is clearly
// heavier than a peer at the same nurse station, suggests (never makes) one bed move to the charge nurse.
const MIN_GAP = 4; // acuity points: below this the gap is normal shift-to-shift noise
const MIN_RATIO = 1.3; // ...and the heavy nurse must carry at least 30% more than the peer
const DETERIORATING_EXTRA = 2; // a patient on a rapid-assessment alert counts as this much heavier
const RECENT = 120; // minutes an admit or a deterioration alert keeps its extra weight / mention
const WORSE_BY = 3; // re-suggest for the same pair only if the gap grew by this much since last time

function createLoadBalancer({ floor, assignee, bedside: bedsideNurses }) {
  const nurses = new Map(floor.nurses.map((x) => [x.id, x]));
  const charge = floor.nurses.find((x) => x.role === 'charge');
  const occupant = {}; // bedId -> { id, acuity, admittedAt, flaggedAt }
  for (const b of floor.beds) if (b.patientId) occupant[b.id] = { id: b.patientId, acuity: 3, admittedAt: -Infinity, flaggedAt: -Infinity };
  for (const pt of floor.patients) if (pt.bedId && occupant[pt.bedId]) occupant[pt.bedId].acuity = pt.acuity;
  const suggested = new Set(); // bed|from|to already suggested
  const lastGap = new Map(); // from|to -> gap when last suggested
  let n = 0;

  const weight = (o, t) => o.acuity + (t - o.flaggedAt <= RECENT ? DETERIORATING_EXTRA : 0);
  const bedsOf = (nurseId) => Object.keys(occupant).filter((b) => assignee[b] === nurseId);
  const load = (nurseId, t) => bedsOf(nurseId).reduce((sum, b) => sum + weight(occupant[b], t), 0);

  function track(e) {
    if (e.type === 'admit') {
      const pt = e.payload?.patient;
      if (e.bedId && pt) occupant[e.bedId] = { id: pt.id, acuity: pt.acuity, admittedAt: e.t, flaggedAt: -Infinity };
    } else if (e.type === 'discharge' && e.bedId) {
      delete occupant[e.bedId];
    } else if (e.type === 'nurse_assign' && e.t > 0) {
      // A real reassignment: the charge nurse acted, so earlier suggestions for those nurses are settled.
      for (const k of [...lastGap.keys()]) if (k.split("|").some((id) => id === e.nurseId || id === assignee[e.bedId])) lastGap.delete(k);
    }
  }

  // A new deterioration alert makes that patient heavier for a while; re-check only on the first alert.
  function flag(e) {
    const o = occupant[e.bedId];
    if (!o || o.id !== e.patientId) return [];
    const fresh = e.t - o.flaggedAt > RECENT;
    o.flaggedAt = e.t;
    return fresh ? check(e) : [];
  }

  function describe(nurseId, t) {
    const beds = bedsOf(nurseId);
    const high = beds.filter((b) => occupant[b].acuity >= 4).length;
    const parts = [];
    if (high) parts.push(`${high} acuity-4+ patient${high > 1 ? 's' : ''}`);
    const admits = beds.filter((b) => t - occupant[b].admittedAt <= RECENT).length;
    if (admits) parts.push(admits > 1 ? `${admits} new admits` : 'a new admit');
    const det = beds.filter((b) => t - occupant[b].flaggedAt <= RECENT).length;
    if (det) parts.push(det > 1 ? `${det} patients on deterioration alerts` : 'a patient on a deterioration alert');
    if (!parts.length) parts.push(`${beds.length} patients`);
    return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0];
  }

  // Look for the single worst imbalance between bedside nurses at the same station and propose one move.
  function check(e) {
    if (!charge) return [];
    const t = e.t;
    const bedside = bedsideNurses();
    let best = null;
    for (const heavy of bedside) {
      const H = load(heavy.id, t);
      for (const light of bedside) {
        if (light === heavy || light.station !== heavy.station) continue;
        const L = load(light.id, t);
        const gap = H - L;
        if (gap < MIN_GAP || H < L * MIN_RATIO) continue;
        const pairKey = `${heavy.id}|${light.id}`;
        if (lastGap.has(pairKey) && gap < lastGap.get(pairKey) + WORSE_BY) continue;
        // Pick the bed that best evens things out; keep a deteriorating patient with the nurse who knows them.
        let pick = null;
        for (const b of bedsOf(heavy.id)) {
          const o = occupant[b];
          if (t - o.flaggedAt <= RECENT) continue;
          const w = weight(o, t);
          if (w >= gap) continue; // moving it would just flip the imbalance
          if (suggested.has(`${b}|${heavy.id}|${light.id}`)) continue;
          const after = Math.abs(gap - 2 * w);
          if (!pick || after < pick.after || (after === pick.after && o.admittedAt > pick.o.admittedAt)) pick = { b, o, after };
        }
        if (pick && (!best || gap > best.gap)) best = { heavy, light, H, L, gap, pick, pairKey };
      }
    }
    if (!best) return [];
    const { heavy, light, H, L, gap, pick, pairKey } = best;
    suggested.add(`${pick.b}|${heavy.id}|${light.id}`);
    lastGap.set(pairKey, gap);
    const reason = `Suggest moving ${pick.b} (acuity ${pick.o.acuity}) from ${heavy.alias} to ${light.alias}: ` +
      `${heavy.alias} has ${describe(heavy.id, t)} (acuity-weighted workload ${H} vs ${L}). Suggestion only, nothing has been moved.`;
    return [{
      id: `T-RB-${++n}`, t, kind: 'rebalance_assignment', priority: 'routine', bedId: pick.b, patientId: pick.o.id,
      assigneeId: charge.id, reason, source: 'agent', agent: 'load-balancer',
    }];
  }

  return { track, flag, check };
}
