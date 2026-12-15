// Agents station: watches the event stream and turns it into a short, prioritized task list
// for nurses. The goal is LESS cognitive load: catch real deterioration early, without crying wolf.
// Contract: createAgents({ floor }) -> { observe(event) -> task[] }
//   tasks follow task.schema.json. Every task needs a plain-language reason.

export function createAgents({ floor }) {
  let n = 0;
  const assignee = {}; // bedId -> nurseId
  for (const nr of floor.nurses) for (const b of nr.assignedBedIds) assignee[b] = nr.id;
  const task = (e, kind, priority, reason) => ({
    id: `T-${++n}`, t: e.t, kind, priority, bedId: e.bedId ?? null, patientId: e.patientId ?? null,
    assigneeId: (e.bedId && assignee[e.bedId]) || null, reason, source: 'agent', agent: 'baseline-rules',
  });

  const balancer = createLoadBalancer({ floor, assignee });

  function observe(e) {
    balancer.track(e);
    switch (e.type) {
      case 'nurse_assign':
        assignee[e.bedId] = e.nurseId;
        return [];
      case 'admit':
        return balancer.check(e);
      case 'vitals': {
        const v = e.payload.vitals;
        // Baseline early warning: one threshold, one reading. Simple, and noisy on purpose.
        if (v.spo2 < 90) {
          return [task(e, 'rapid_assessment', 'stat', `SpO2 ${v.spo2}% is below 90%`), ...balancer.flag(e)];
        }
        return [];
      }
      case 'call_light':
        return [task(e, 'answer_call_light', 'routine', `Call light: ${e.payload.reason}`)];
      case 'med_due':
        return [task(e, 'give_med', 'routine', `Due: ${e.payload.med}`)];
      case 'discharge':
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

function createLoadBalancer({ floor, assignee }) {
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
    const bedside = floor.nurses.filter((x) => x.role === 'bedside');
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
