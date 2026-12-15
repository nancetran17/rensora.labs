// Agents station: watches the event stream and turns it into a short, prioritized task list
// for nurses. The goal is LESS cognitive load: catch real deterioration early, without crying wolf.
// Contract: createAgents({ floor }) -> { observe(event) -> task[] }
//   tasks follow task.schema.json. Every task needs a plain-language reason.
//   Agents suggest, humans approve: every task is emitted with status 'suggested' and a dueT.

// Minutes from creation until a task counts as overdue, by priority.
const DUE_IN = { stat: 15, urgent: 30, routine: 120, low: 240 };
// A float nurse is the first choice for uncovered beds until they carry this many patients.
const FLOAT_MAX_BEDS = 4;

export function createAgents({ floor }) {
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

  const make = (t, kind, priority, reason, { bedId = null, patientId = null, assigneeId = null } = {}) => ({
    id: `T-${++n}`, t, kind, priority, bedId, patientId, assigneeId, reason,
    source: 'agent', agent: 'baseline-rules', status: 'suggested', dueT: t + DUE_IN[priority],
  });
  const task = (e, kind, priority, reason) =>
    make(e.t, kind, priority, reason, { bedId: e.bedId ?? null, patientId: e.patientId ?? null, assigneeId: routeTo(e.bedId) });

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

  const patients = (c) => `${c} patient${c === 1 ? '' : 's'}`;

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
        reason = `Cover ${bedLabel} with ${nurses[pick].alias}: ${why}, ${nurses[pick].alias} has ${patients(l.count)} (acuity load ${l.weight})`;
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

  function observe(e) {
    switch (e.type) {
      case 'nurse_assign':
        if (e.bedId && e.nurseId) cover(e.bedId, e.nurseId);
        return [];
      case 'admit': {
        const p = e.payload?.patient;
        if (e.bedId) acuityByBed[e.bedId] = p?.acuity ?? 1;
        return [];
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
        const s = suggestions[e.payload?.taskId];
        if (s && e.payload.action === 'approve' && uncovered.has(s.bedId)) cover(s.bedId, s.nurseId);
        return [];
      }
      case 'vitals': {
        const v = e.payload.vitals;
        // Baseline early warning: one threshold, one reading. Simple, and noisy on purpose.
        if (v.spo2 < 90) return [task(e, 'rapid_assessment', 'stat', `SpO2 ${v.spo2}% is below 90%`)];
        return [];
      }
      case 'call_light':
        return [task(e, 'answer_call_light', 'routine', `Call light: ${e.payload.reason}`)];
      case 'med_due':
        return [task(e, 'give_med', 'routine', `Due: ${e.payload.med}`)];
      case 'discharge':
        if (e.bedId) delete acuityByBed[e.bedId];
        return [task(e, 'bed_turnover', 'urgent', 'Patient left, bed needs cleaning for next admit')];
      default:
        return [];
    }
  }
  return { observe };
}
