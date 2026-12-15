// Simulation station: generates a synthetic shift on floor 5 West.
// Contract: simulate({ scenario, seed }) -> { floor, events, truth }
//   floor  : starting state (floor.schema.json)
//   events : ordered list (event.schema.json)
//   truth  : answer key used by other stations' evals
//            { deteriorations: [{patientId, onset}], artifacts: [{patientId, t}], final: floor,
//              messages: [{ eventId, t, nurseId, patientId, bedId, channel, from, text,
//                           followUp (what the nurse needs to do, or null for FYI),
//                           doneEventId, doneT (the capture that shows it happened, or null if never done) }] }
// Everything here is synthetic. Same seed in, same shift out (determinism is a guard metric).

export const SCENARIOS = {
  night: { minutes: 720, census: 22, deteriorations: 2, artifacts: 2, discharges: 0, admits: 1, callLightsPerHour: 5 },
  day: { minutes: 720, census: 23, deteriorations: 1, artifacts: 1, discharges: 6, admits: 4, callLightsPerHour: 8 },
};

const DIAGNOSES = ['pneumonia', 'CHF exacerbation', 'cellulitis', 'COPD exacerbation', 'post-op hip', 'sepsis (resolving)', 'GI bleed (stable)', 'pyelonephritis', 'DKA (resolved)', 'AFib RVR (controlled)'];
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

  // nurse messages: requests on every channel, most later closed by a voice/video capture
  const msgPlan = planMessages({ cfg, scenario, seed, patients, discharges, assignment: Object.fromEntries(occBeds.map((b, i) => [b, bedside[i % bedside.length]])) });
  for (const m of msgPlan) {
    push({ t: m.t, type: 'message', patientId: m.patientId, bedId: m.bedId, nurseId: m.nurseId, payload: { channel: m.channel, from: m.from, text: m.text }, key: `req${m.n}` });
    if (m.doneT !== null) push({ t: m.doneT, type: 'message', patientId: m.patientId, bedId: m.bedId, nurseId: m.nurseId, payload: { channel: m.doneChannel, from: m.nurseId, text: m.doneText }, key: `done${m.n}` });
  }

  // ---- order and apply to ground truth
  raw.sort((a, b) => a.t - b.t || a.type.localeCompare(b.type));
  const events = [];
  const idOfKey = {};
  for (const e of raw) {
    applyTruth(state, e);
    if (e.type === 'admit' && !e.bedId) continue; // no clean bed available, admit is held
    if (e.key) idOfKey[e.key] = `E-${events.length + 1}`;
    events.push({ id: `E-${events.length + 1}`, t: e.t, type: e.type, bedId: e.bedId ?? null, patientId: e.patientId ?? null, nurseId: e.nurseId ?? null, payload: stripUndefined(e.payload) });
  }
  state.t = cfg.minutes;
  const messages = [...msgPlan].sort((a, b) => a.t - b.t || a.n - b.n).map((m) => ({ eventId: idOfKey[`req${m.n}`], t: m.t, nurseId: m.nurseId, patientId: m.patientId, bedId: m.bedId, channel: m.channel, from: m.from, text: m.text, followUp: m.followUp, doneEventId: m.doneT === null ? null : idOfKey[`done${m.n}`], doneT: m.doneT }));
  return { floor, events, truth: { deteriorations, artifacts, final: state, messages } };
}

// ---- nurse messages
// Each template: who sends it, on which channel, what it says, what it asks for (null = FYI only),
// and what the nurse says into voice/video capture once it's done. `due` = minutes until the work is due.
const SHIFT_START_HOUR = { night: 19, day: 7 };
const MESSAGE_TEMPLATES = [
  { channel: 'email', from: 'Pharmacy', due: [60, 180], text: (x) => `Vancomycin trough due at ${x.dueClock} for ${x.bed} (${x.alias}). Please draw before the next dose.`, followUp: (x) => `Draw vancomycin trough for ${x.bed} by ${x.dueClock}`, done: (x) => `trough drawn on ${x.bed}, sent to lab` },
  { channel: 'email', from: 'Pharmacy', text: (x) => `${x.bed}: IV antibiotic can switch to oral per ID. Please confirm the patient can swallow pills.`, followUp: (x) => `Confirm ${x.bed} can take oral meds and reply to pharmacy`, done: (x) => `${x.bed} swallowing fine, told pharmacy OK to switch to PO` },
  { channel: 'email', from: 'Lab', text: (x) => `Potassium on ${x.bed} came back hemolyzed. Please redraw.`, followUp: (x) => `Redraw potassium on ${x.bed}`, done: (x) => `K redrawn on ${x.bed}, tube sent down` },
  { channel: 'email', from: 'Lab', text: (x) => `Blood culture bottle for ${x.bed} received without a label. Please recollect.`, followUp: (x) => `Recollect blood culture on ${x.bed}`, done: (x) => `blood cultures recollected on ${x.bed}, labeled and sent` },
  { channel: 'sms', from: 'Charge Nurse Ortiz', text: (x) => `Can you get ${x.bed} up to the chair for a bit? Team wants them moving.`, followUp: (x) => `Get ${x.bed} up to the chair`, done: (x) => `${x.bed} up in the chair, tolerated well` },
  { channel: 'sms', from: 'Charge Nurse Ortiz', text: (x) => `Bed huddle soon. Can you update the whiteboard in ${x.bed}?`, followUp: (x) => `Update the whiteboard in ${x.bed}`, done: (x) => `whiteboard in ${x.bed} updated` },
  { channel: 'sms', from: 'Family Liaison', text: (x) => `${x.alias}'s daughter called asking for an update. Can you call her back?`, followUp: (x) => `Call back ${x.alias}'s daughter (${x.bed})`, done: (x) => `called ${x.alias}'s daughter back, updated her on the plan` },
  { channel: 'sms', from: 'Family Liaison', text: (x) => `FYI: ${x.alias}'s son is visiting around ${x.dueClock}. No action needed.`, due: [60, 240], followUp: null },
  { channel: 'chat', from: 'Case Management', text: (x) => `Need today's mobility note for ${x.bed} to send the rehab referral.`, followUp: (x) => `Chart a mobility note for ${x.bed} for case management`, done: (x) => `mobility note charted for ${x.bed}, case management can send the referral` },
  { channel: 'chat', from: 'Case Management', text: (x) => `Does ${x.alias} (${x.bed}) have a ride home arranged? Please ask.`, followUp: (x) => `Ask ${x.bed} about a ride home`, done: (x) => `${x.bed} says son is driving them home, told case management` },
  { channel: 'chat', from: 'Case Management', text: (x) => `FYI: insurance auth for ${x.bed} came through.`, followUp: null },
  { channel: 'self', fromSelf: true, due: [60, 180], text: (x) => `call PT about ${x.bed} at ${x.dueClock}`, followUp: (x) => `Call PT about ${x.bed} at ${x.dueClock}`, done: (x) => `called PT about ${x.bed}, eval set for the morning` },
  { channel: 'self', fromSelf: true, text: (x) => `recheck pain on ${x.bed} after the dose`, followUp: (x) => `Recheck pain on ${x.bed}`, done: (x) => `pain recheck on ${x.bed}, down to 3 out of 10` },
  { channel: 'ehr', from: 'EHR Inbox', text: (x) => `Intake and output for ${x.bed} not charted in the last 8 hours.`, followUp: (x) => `Chart intake and output for ${x.bed}`, done: (x) => `I and O charted for ${x.bed}` },
  { channel: 'ehr', from: 'EHR Inbox', text: (x) => `New order for ${x.bed}: daily weight. Please acknowledge.`, followUp: (x) => `Acknowledge daily weight order and weigh ${x.bed}`, done: (x) => `weighed ${x.bed}, order acknowledged` },
  { channel: 'voice', from: 'Voice capture (hallway)', text: (x) => `can someone bring ${x.bed} a warm blanket`, followUp: (x) => `Bring ${x.bed} a warm blanket`, done: (x) => `warm blanket in ${x.bed}` },
  { channel: 'voice', from: 'Voice capture (hallway)', text: (x) => `${x.bed} is asking for more water`, followUp: (x) => `Bring ${x.bed} water`, done: (x) => `fresh water at bedside in ${x.bed}` },
];

function clockAt(scenario, t) {
  const mins = ((SHIFT_START_HOUR[scenario] ?? 0) * 60 + t) % 1440;
  const h = Math.floor(mins / 60), m = mins % 60;
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`;
}

/** Plan 4-8 messages per bedside nurse about their own patients. Uses its own random stream so the rest of the shift is unchanged. */
function planMessages({ cfg, scenario, seed, patients, discharges, assignment }) {
  const rand = rng((Math.imul(seed, 2654435761) ^ (scenario === 'day' ? 0x5eed : 0x6d5a1e)) >>> 0);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const between = ([lo, hi]) => lo + Math.floor(rand() * (hi - lo + 1));
  const byNurse = {};
  for (const p of patients) {
    const n = assignment[p.bedId];
    if (n) (byNurse[n.id] ??= { nurse: n, patients: [] }).patients.push(p);
  }
  const plan = [];
  for (const { nurse, patients: mine } of Object.values(byNurse)) {
    const count = 4 + Math.floor(rand() * 5);
    for (let k = 0; k < count; k++) {
      const p = pick(mine);
      const leave = discharges.find((d) => d.patientId === p.id)?.leave ?? cfg.minutes;
      let tpl = pick(MESSAGE_TEMPLATES);
      for (let tries = 0; tries < 5 && plan.some((m) => m.bedId === p.bedId && m.tpl === tpl); tries++) tpl = pick(MESSAGE_TEMPLATES);
      const t = 10 + Math.floor(rand() * Math.max(1, leave - 120));
      const dueT = tpl.due ? Math.round((t + between(tpl.due)) / 30) * 30 : null;
      const x = { bed: p.bedId, alias: p.alias, dueClock: dueT === null ? '' : clockAt(scenario, dueT) };
      let doneT = null;
      if (tpl.followUp && rand() < 0.8) {
        const start = dueT !== null ? Math.max(t + 10, dueT - 15) : t + 10;
        doneT = Math.min(start + between([5, 90]), leave - 1, cfg.minutes - 1);
        if (doneT <= t) doneT = null;
      }
      plan.push({ n: plan.length, tpl, t, nurseId: nurse.id, patientId: p.id, bedId: p.bedId, channel: tpl.channel, from: tpl.fromSelf ? nurse.id : tpl.from, text: tpl.text(x),
        followUp: tpl.followUp ? tpl.followUp(x) : null, doneT, doneChannel: rand() < 0.75 ? 'voice' : 'video', doneText: tpl.followUp ? tpl.done(x) : null });
    }
  }
  // the To-Do view should always have something still open
  const actionable = plan.filter((m) => m.followUp);
  if (actionable.length && actionable.every((m) => m.doneT !== null)) actionable[actionable.length - 1].doneT = null;
  return plan;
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
