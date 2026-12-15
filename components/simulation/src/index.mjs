// Simulation station: generates a synthetic shift on floor 5 West.
// Contract: simulate({ scenario, seed }) -> { floor, events, truth }
//   floor  : starting state (floor.schema.json)
//   events : ordered list (event.schema.json)
//   truth  : answer key used by other stations' evals
//            { deteriorations: [{patientId, onset}], artifacts: [{patientId, t}], final: floor }
// Everything here is synthetic. Same seed in, same shift out (determinism is a guard metric).

export const SCENARIOS = {
  night: { minutes: 720, census: 22, deteriorations: 2, artifacts: 2, discharges: 0, admits: 1, callLightsPerHour: 5, sickCalls: 2, floatArrivals: 1 },
  day: { minutes: 720, census: 23, deteriorations: 1, artifacts: 1, discharges: 6, admits: 4, callLightsPerHour: 8 },
};

const DIAGNOSES = ['pneumonia', 'CHF exacerbation', 'cellulitis', 'COPD exacerbation', 'post-op hip', 'sepsis (resolving)', 'GI bleed (stable)', 'pyelonephritis', 'DKA (resolved)', 'AFib RVR (controlled)'];
const SICK_REASONS = ['sick call', 'sick call (flu symptoms)', 'sick call (family emergency)'];
const FLOAT_ALIASES = ['Adeyemi', 'Lindqvist', 'Moreau', 'Tanaka', 'Haddad', 'Castillo'];
const ALIASES = ['Juniper', 'Rowan', 'Sage', 'Wren', 'Ash', 'Briar', 'Cedar', 'Dove', 'Ember', 'Fern', 'Hazel', 'Iris', 'Jade', 'Kit', 'Lark', 'Moss', 'Nova', 'Oak', 'Pip', 'Quill', 'Reed', 'Sky', 'Tansy', 'Umber', 'Vale', 'Willow', 'Yarrow', 'Zinnia'];

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const r1 = (x) => Math.round(x * 10) / 10;
const clone = (x) => JSON.parse(JSON.stringify(x));

function baselineVitals(rand) {
  return { hr: Math.round(68 + rand() * 24), rr: Math.round(14 + rand() * 5), spo2: Math.round(94 + rand() * 5), sbp: Math.round(108 + rand() * 30), temp: r1(36.4 + rand() * 0.9) };
}

/** Vitals for a patient at minute t, given their baseline and any deterioration onset. */
function vitalsAt(base, t, onset, rand) {
  const jitter = (n) => (rand() - 0.5) * n;
  const v = { hr: base.hr + jitter(6), rr: base.rr + jitter(2), spo2: base.spo2 + jitter(1.5), sbp: base.sbp + jitter(8), temp: base.temp + jitter(0.2) };
  if (onset !== undefined && t >= onset) {
    const k = Math.min(1, (t - onset) / 120); // ramps to full severity over 2 hours
    v.hr += 38 * k; v.rr += 12 * k; v.spo2 -= 9 * k; v.sbp -= 32 * k; v.temp += 1.4 * k;
  }
  return { hr: Math.round(v.hr), rr: Math.round(v.rr), spo2: Math.min(100, Math.round(v.spo2)), sbp: Math.round(v.sbp), temp: r1(v.temp) };
}

export function simulate({ scenario = 'night', seed = 1 } = {}) {
  const cfg = SCENARIOS[scenario];
  if (!cfg) throw new Error(`Unknown scenario ${scenario}`);
  const rand = rng(seed);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];

  // ---- starting floor
  const beds = Array.from({ length: 24 }, (_, i) => {
    const n = String(i + 1).padStart(2, '0');
    return { id: `5W-${n}`, room: `5${n}`, station: i < 8 ? 'A' : i < 16 ? 'B' : 'C', status: 'clean', patientId: null };
  });
  const occupied = new Set();
  while (occupied.size < cfg.census) occupied.add(Math.floor(rand() * 24));
  const patients = [];
  const baselines = {};
  let pid = 100;
  for (const i of [...occupied].sort((a, b) => a - b)) {
    const id = `P-${pid++}`;
    const vit = baselineVitals(rand);
    baselines[id] = vit;
    patients.push({ id, bedId: beds[i].id, alias: pick(ALIASES), age: 25 + Math.floor(rand() * 65), acuity: 1 + Math.floor(rand() * 4), diagnosis: pick(DIAGNOSES), vitals: { ...vit }, status: 'admitted' });
    beds[i].status = 'occupied';
    beds[i].patientId = id;
  }
  const nurses = [
    { id: 'N-01', alias: 'Charge Nurse Ortiz', role: 'charge', station: 'B', assignedBedIds: [] },
    { id: 'N-02', alias: 'RN Patel', role: 'bedside', station: 'A', assignedBedIds: [] },
    { id: 'N-03', alias: 'RN Kim', role: 'bedside', station: 'A', assignedBedIds: [] },
    { id: 'N-04', alias: 'RN Okafor', role: 'bedside', station: 'B', assignedBedIds: [] },
    { id: 'N-05', alias: 'RN Silva', role: 'bedside', station: 'C', assignedBedIds: [] },
    { id: 'N-06', alias: 'RN Nguyen', role: 'bedside', station: 'C', assignedBedIds: [] },
    { id: 'N-07', alias: 'Tech Brooks', role: 'tech', station: 'B', assignedBedIds: [] },
  ];
  const floor = { id: '5W', name: '5 West', t: 0, beds, patients, nurses };
  const state = clone(floor); // simulator's own ground truth, mutated as events happen

  // ---- schedule
  const raw = [];
  const push = (e) => raw.push(e);
  const bedside = nurses.filter((n) => n.role === 'bedside');
  const occBeds = beds.filter((b) => b.patientId).map((b) => b.id);
  occBeds.forEach((bedId, i) => {
    const nurse = bedside[i % bedside.length];
    push({ t: 0, type: 'nurse_assign', nurseId: nurse.id, bedId, payload: {} });
  });

  const live = patients.map((p) => p.id);
  const deteriorations = [];
  const pool = [...live];
  for (let k = 0; k < cfg.deteriorations; k++) {
    const patientId = pool.splice(Math.floor(rand() * pool.length), 1)[0];
    deteriorations.push({ patientId, onset: 90 + Math.floor(rand() * (cfg.minutes - 300)) });
  }
  const onsetOf = Object.fromEntries(deteriorations.map((d) => [d.patientId, d.onset]));

  // discharges (day scenario): order, then leave 60-180 min later, then bed cleaned 45 min after
  const discharges = [];
  for (let k = 0; k < cfg.discharges; k++) {
    const patientId = pool.splice(Math.floor(rand() * pool.length), 1)[0];
    const order = 60 + Math.floor(rand() * 240);
    const leave = order + 60 + Math.floor(rand() * 120);
    discharges.push({ patientId, order, leave });
  }

  // vitals: q60 for acuity >= 3, q120 otherwise, q30 once deteriorating has begun
  for (const p of patients) {
    const leaveAt = discharges.find((d) => d.patientId === p.id)?.leave ?? Infinity;
    let t = Math.floor(rand() * 30);
    while (t < Math.min(cfg.minutes, leaveAt)) {
      push({ t, type: 'vitals', patientId: p.id, bedId: p.bedId, payload: { vitals: vitalsAt(baselines[p.id], t, onsetOf[p.id], rand) } });
      const deteriorating = onsetOf[p.id] !== undefined && t >= onsetOf[p.id];
      t += deteriorating ? 30 : p.acuity >= 3 ? 60 : 120;
    }
  }

  // artifacts: a single scary-looking reading from a stable patient (e.g. probe slipped off)
  const artifacts = [];
  for (let k = 0; k < cfg.artifacts; k++) {
    const artId = pool[Math.floor(rand() * pool.length)];
    const p = patients.find((x) => x.id === artId);
    const t = 60 + Math.floor(rand() * (cfg.minutes - 120));
    const v = vitalsAt(baselines[p.id], t, undefined, rand);
    v.spo2 = 82 + Math.floor(rand() * 4);
    artifacts.push({ patientId: p.id, t });
    push({ t, type: 'vitals', patientId: p.id, bedId: p.bedId, payload: { vitals: v } });
  }

  // call lights (Poisson-ish)
  for (let t = 0; t < cfg.minutes; t++) {
    if (rand() < cfg.callLightsPerHour / 60) {
      const p = patients[Math.floor(rand() * patients.length)];
      push({ t, type: 'call_light', patientId: p.id, bedId: p.bedId, payload: { reason: pick(['pain', 'bathroom', 'IV pump alarm', 'water', 'question']) } });
    }
  }

  // scheduled med passes
  for (const t of [120, 360, 600]) {
    if (t >= cfg.minutes) continue;
    for (const p of patients) push({ t, type: 'med_due', patientId: p.id, bedId: p.bedId, payload: { med: pick(['antibiotic IV', 'insulin sliding scale', 'anticoagulant', 'PRN analgesic', 'diuretic']) } });
  }

  for (const d of discharges) {
    const bedId = patients.find((p) => p.id === d.patientId).bedId;
    push({ t: d.order, type: 'discharge_order', patientId: d.patientId, bedId, payload: {} });
    push({ t: d.leave, type: 'discharge', patientId: d.patientId, bedId, payload: {} });
    push({ t: Math.min(cfg.minutes - 1, d.leave + 45), type: 'bed_status', bedId, patientId: null, payload: { status: 'clean' } });
  }

  // admits into clean beds
  for (let k = 0; k < cfg.admits; k++) {
    const t = 120 + Math.floor(rand() * (cfg.minutes - 240));
    const id = `P-${pid++}`;
    push({ t, type: 'admit', patientId: id, bedId: null, payload: { patient: { id, bedId: null, alias: pick(ALIASES), age: 25 + Math.floor(rand() * 65), acuity: 2 + Math.floor(rand() * 3), diagnosis: pick(DIAGNOSES), vitals: baselineVitals(rand), status: 'admitted' } } });
  }

  // staffing storyline (night): bedside nurses call out sick around minute 60, a float nurse arrives
  // around minute 120. Beds are left uncovered on purpose: agents suggest coverage, a human approves it.
  // Uses its own RNG stream so the rest of the shift is unchanged by this storyline.
  if (cfg.sickCalls || cfg.floatArrivals) {
    const srand = rng((seed ^ 0x51c4ca11) >>> 0);
    const out = [...bedside];
    for (let k = 0; k < (cfg.sickCalls ?? 0) && out.length; k++) {
      const nurse = out.splice(Math.floor(srand() * out.length), 1)[0];
      const t = 55 + Math.floor(srand() * 11) + k;
      push({ t, type: 'nurse_absent', nurseId: nurse.id, payload: { reason: SICK_REASONS[Math.floor(srand() * SICK_REASONS.length)] } });
    }
    let nid = nurses.length + 1;
    for (let k = 0; k < (cfg.floatArrivals ?? 0); k++) {
      const id = `N-${String(nid++).padStart(2, '0')}`;
      const t = 115 + Math.floor(srand() * 11) + k * 60;
      const nurse = { id, alias: `RN ${FLOAT_ALIASES[Math.floor(srand() * FLOAT_ALIASES.length)]}`, role: 'bedside', station: ['A', 'B', 'C'][Math.floor(srand() * 3)], assignedBedIds: [], status: 'on_duty', float: true };
      push({ t, type: 'nurse_arrive', nurseId: id, payload: { nurse } });
    }
  }

  scheduleFallRisk({ raw, patients, cfg, scenario, seed });

  // ---- order and apply to ground truth
  const byTime = (a, b) => a.t - b.t || a.type.localeCompare(b.type);
  raw.sort(byTime);
  // Follow-up events for new admits draw from their own stream, so adding them never
  // shifts the random sequence behind the rest of the shift (same seed, same shift).
  const admitRand = rng((seed ^ 0x5a17ad) >>> 0);
  const events = [];
  for (let i = 0; i < raw.length; i++) {
    const e = raw[i];
    if (e.type === 'fall_risk') {
      // only score patients who are actually in a bed right now (skips held admits and discharged patients)
      const p = state.patients.find((x) => x.id === e.patientId);
      if (!p || !p.bedId || p.status === 'discharged') continue;
      e.bedId = p.bedId;
    }
    applyTruth(state, e);
    if (e.type === 'admit' && !e.bedId) continue; // no clean bed available, admit is held
    if (e.type === 'admit') {
      const { assign, vitals } = admitFollowUps(state, e, cfg.minutes, admitRand);
      // the assignment lands right after the admit, so a second admit in the same minute sees it
      raw.splice(i + 1, raw.length, ...(assign ? [assign] : []), ...[...raw.slice(i + 1), ...vitals].sort(byTime));
    }
    events.push({ id: `E-${events.length + 1}`, t: e.t, type: e.type, bedId: e.bedId ?? null, patientId: e.patientId ?? null, nurseId: e.nurseId ?? null, payload: stripUndefined(e.payload) });
  }
  state.t = cfg.minutes;
  return { floor, events, truth: { deteriorations, artifacts, final: state } };
}

/**
 * When an admit lands in a bed: assign the bedside nurse at that bed's station with the lightest
 * current load (keeping everyone at 6 or fewer patients), take vitals on arrival, then keep
 * the same cadence as everyone else (q60 for acuity >= 3, q120 otherwise) until shift end.
 */
function admitFollowUps(s, e, minutes, rand) {
  const bed = s.beds.find((b) => b.id === e.bedId);
  const load = (n) => n.assignedBedIds.filter((id) => id !== bed.id).length;
  const bedside = s.nurses.filter((n) => n.role === 'bedside' && n.status !== 'absent' && load(n) < 6);
  const lightest = (list) => list.reduce((best, n) => (!best || load(n) < load(best) ? n : best), null);
  // if the bed is still on a nurse's list (from a discharged patient) and moving it would leave
  // that nurse under 3 patients, the bed stays with them
  const holder = bedside.find((n) => n.assignedBedIds.includes(bed.id) && load(n) < 3);
  const nurse = holder ?? lightest(bedside.filter((n) => n.station === bed.station)) ?? lightest(bedside);
  const assign = nurse ? { t: e.t, type: 'nurse_assign', nurseId: nurse.id, bedId: bed.id, payload: {} } : null;

  const p = e.payload.patient;
  const every = p.acuity >= 3 ? 60 : 120;
  const vitals = [];
  for (let t = e.t; t < minutes; t += every) {
    vitals.push({ t, type: 'vitals', patientId: p.id, bedId: bed.id, payload: { vitals: vitalsAt(p.vitals, t, undefined, rand) } });
  }
  return { assign, vitals };
}

// ---- fall risk (Morse Fall Scale style, 0-125)
// Factors: history of falling 0/25, secondary diagnosis 0/15, ambulatory aid 0/15/30,
// IV / saline lock 0/20, gait 0/10/20, mental status 0/15. Level: <25 low, 25-44 moderate, >=45 high.
// Uses its own random stream so adding fall risk doesn't reshuffle the rest of the shift.
const SEDATING_MEDS = new Set(['PRN analgesic']);
const fallLevel = (score) => (score >= 45 ? 'high' : score >= 25 ? 'moderate' : 'low');
const fallScore = (f) => f.history + f.secondaryDx + f.ambulatoryAid + f.ivAccess + f.gait + f.mentalStatus;

function baseFallFactors(p, rand) {
  const old = Math.max(0, Math.min(1, (p.age - 25) / 65)); // 0 at 25, 1 at 90
  const ac = (p.acuity - 1) / 4; // 0 at acuity 1, 1 at acuity 5
  const aid = rand();
  const gait = rand();
  return {
    history: rand() < 0.08 + 0.3 * old + 0.1 * ac ? 25 : 0,
    secondaryDx: rand() < 0.35 + 0.2 * old + 0.35 * ac ? 15 : 0,
    ambulatoryAid: aid < 0.03 + 0.12 * old + 0.05 * ac ? 30 : aid < 0.12 + 0.4 * old + 0.1 * ac ? 15 : 0,
    ivAccess: rand() < 0.5 + 0.45 * ac ? 20 : 0,
    gait: gait < 0.04 + 0.2 * old + 0.15 * ac ? 20 : gait < 0.2 + 0.35 * old + 0.2 * ac ? 10 : 0,
    mentalStatus: rand() < 0.02 + 0.15 * old + 0.05 * ac ? 15 : 0,
  };
}

function scheduleFallRisk({ raw, patients, cfg, scenario, seed }) {
  const rand = rng((seed ^ 0x5f3759df) >>> 0);
  const admits = raw.filter((e) => e.type === 'admit').map((e) => ({ p: e.payload.patient, t: e.t }));
  const everyone = [...patients.map((p) => ({ p, t: 0 })), ...admits];
  const factors = {};
  const changes = []; // { t, patientId, reason, patch }

  for (const { p, t } of everyone) {
    factors[p.id] = baseFallFactors(p, rand);
    changes.push({ t, patientId: p.id, reason: t === 0 ? 'shift_start' : 'admit', patch: {} });
    // confusion overnight (sundowning / delirium): older, sicker patients are likelier to get confused
    if (scenario === 'night') {
      const old = Math.max(0, Math.min(1, (p.age - 25) / 65));
      const at = 120 + Math.floor(rand() * 360);
      if (at > t && rand() < 0.04 + 0.3 * old + 0.05 * (p.acuity - 1)) changes.push({ t: at, patientId: p.id, reason: 'confusion_at_night', patch: { mentalStatus: 15 } });
    }
  }
  for (const e of raw) {
    if (e.type === 'med_due' && SEDATING_MEDS.has(e.payload.med)) {
      // sedation peaks ~30 min after the dose and makes walking unsteady
      changes.push({ t: Math.min(cfg.minutes - 1, e.t + 30), patientId: e.patientId, reason: 'sedating_med', patch: { gait: 20 } });
    } else if (e.type === 'call_light' && e.payload.reason === 'bathroom') {
      // needs help getting to the bathroom: weak gait, toileting urgency
      changes.push({ t: e.t, patientId: e.patientId, reason: 'bathroom_help', patch: { gait: 10 } });
    }
  }

  changes.sort((a, b) => a.t - b.t);
  for (const c of changes) {
    const f = factors[c.patientId];
    if (!f) continue;
    const before = fallScore(f);
    for (const [k, v] of Object.entries(c.patch)) f[k] = Math.max(f[k], v);
    const score = fallScore(f);
    if (Object.keys(c.patch).length && score <= before) continue; // only re-score when risk actually rises
    raw.push({ t: c.t, type: 'fall_risk', patientId: c.patientId, bedId: null, payload: { score, level: fallLevel(score), reason: c.reason, factors: { ...f } } });
  }
}

function stripUndefined(o) {
  return JSON.parse(JSON.stringify(o ?? {}));
}

function applyTruth(s, e) {
  const bed = (id) => s.beds.find((b) => b.id === id);
  const pat = (id) => s.patients.find((p) => p.id === id);
  switch (e.type) {
    case 'nurse_assign': {
      for (const n of s.nurses) n.assignedBedIds = n.assignedBedIds.filter((b) => b !== e.bedId);
      s.nurses.find((n) => n.id === e.nurseId).assignedBedIds.push(e.bedId);
      break;
    }
    case 'nurse_absent': {
      const n = s.nurses.find((x) => x.id === e.nurseId);
      n.status = 'absent'; n.assignedBedIds = [];
      break;
    }
    case 'nurse_arrive': s.nurses.push(clone(e.payload.nurse)); break;
    case 'vitals': pat(e.patientId).vitals = { ...e.payload.vitals }; break;
    case 'discharge_order': pat(e.patientId).status = 'discharge_pending'; break;
    case 'discharge': {
      const p = pat(e.patientId);
      p.status = 'discharged'; p.bedId = null;
      const b = bed(e.bedId); b.status = 'dirty'; b.patientId = null;
      break;
    }
    case 'bed_status': bed(e.bedId).status = e.payload.status; break;
    case 'admit': {
      const b = s.beds.find((x) => x.status === 'clean' && !x.patientId);
      if (!b) return;
      e.bedId = b.id;
      e.payload.patient.bedId = b.id;
      s.patients.push(clone(e.payload.patient));
      b.status = 'occupied'; b.patientId = e.patientId;
      break;
    }
    default: break;
  }
}
