// Simulation scorecard. "Better" = more realistic, more varied, still deterministic and on-contract.
// Changing this file changes the exam, so agent PRs that touch eval/ are never auto-merged.
import { simulate, SCENARIOS } from '../src/index.mjs';
import { validFraction, validate } from '../../../factory/lib/schema.mjs';
import { buildScorecard, timeIt, round } from '../../../factory/lib/scorecard.mjs';

export const VERSION = 1;
const SEEDS = [1, 2, 3];
const ALL_EVENT_TYPES = ['vitals', 'call_light', 'med_due', 'admit', 'discharge_order', 'discharge', 'bed_status', 'nurse_assign', 'fall_risk'];
const NORMAL = { hr: [50, 110], rr: [10, 24], spo2: [92, 100], sbp: [95, 170], temp: [36, 38.2] };

export function score() {
  const notes = [];
  const runs = [];
  for (const scenario of Object.keys(SCENARIOS)) for (const seed of SEEDS) runs.push({ scenario, seed, out: simulate({ scenario, seed }) });

  // guard: contract
  const events = runs.flatMap((r) => r.out.events);
  const floors = runs.flatMap((r) => [r.out.floor, r.out.truth.final]);
  const contract = Math.min(validFraction('event', events), validFraction('floor', floors));
  if (contract < 1) notes.push(...validate('event', events.find((e) => validate('event', e).length)) || []);

  // guard: determinism
  const same = runs.every((r) => JSON.stringify(simulate({ scenario: r.scenario, seed: r.seed })) === JSON.stringify(r.out));

  // realism: stable patients have normal vitals
  let normal = 0, total = 0;
  for (const r of runs) {
    const sick = new Set(r.out.truth.deteriorations.map((d) => d.patientId));
    const artifact = new Set(r.out.truth.artifacts.map((a) => `${a.patientId}@${a.t}`));
    for (const e of r.out.events) {
      if (e.type !== 'vitals' || sick.has(e.patientId) || artifact.has(`${e.patientId}@${e.t}`)) continue;
      total++;
      if (Object.entries(NORMAL).every(([k, [lo, hi]]) => e.payload.vitals[k] >= lo && e.payload.vitals[k] <= hi)) normal++;
    }
  }

  // realism: every occupied bed has a bedside nurse, and ratios sit in 1:3..1:6
  let ratioOk = 0, assignedOk = 0;
  for (const r of runs) {
    const f = r.out.truth.final;
    const loads = f.nurses.filter((n) => n.role === 'bedside').map((n) => n.assignedBedIds.length);
    if (loads.every((l) => l >= 3 && l <= 6)) ratioOk++;
    const covered = new Set(f.nurses.flatMap((n) => n.assignedBedIds));
    const occ = f.beds.filter((b) => b.patientId);
    assignedOk += occ.filter((b) => covered.has(b.id)).length / (occ.length || 1);
  }

  // realism: every patient on the floor gets vitals at least every 4 hours
  let vitalsGapOk = 0, patientsSeen = 0;
  for (const r of runs) {
    const mins = SCENARIOS[r.scenario].minutes;
    for (const p of r.out.truth.final.patients.filter((x) => x.status !== 'discharged')) {
      patientsSeen++;
      const ts = r.out.events.filter((e) => e.type === 'vitals' && e.patientId === p.id).map((e) => e.t);
      const admitT = r.out.events.find((e) => e.type === 'admit' && e.patientId === p.id)?.t ?? 0;
      const pts = [admitT, ...ts, mins];
      const maxGap = Math.max(...pts.slice(1).map((t, i) => t - pts[i]));
      if (ts.length && maxGap <= 240) vitalsGapOk++;
    }
  }

  // variety: event types covered across scenarios
  const typesSeen = new Set(events.map((e) => e.type));
  const coverage = ALL_EVENT_TYPES.filter((t) => typesSeen.has(t)).length / ALL_EVENT_TYPES.length;

  // detectability: every deterioration becomes visibly abnormal within 2h of onset
  let detectable = 0, dets = 0;
  for (const r of runs) for (const d of r.out.truth.deteriorations) {
    dets++;
    const hit = r.out.events.some((e) => e.type === 'vitals' && e.patientId === d.patientId && e.t >= d.onset && e.t <= d.onset + 120 && (e.payload.vitals.spo2 < 92 || e.payload.vitals.rr > 24 || e.payload.vitals.hr > 120));
    if (hit) detectable++;
  }

  const { ms } = timeIt(() => simulate({ scenario: 'night', seed: 7 }), 5);

  const metrics = {
    contract_valid: { value: contract, target: 1, direction: 'higher', weight: 1, guard: true },
    deterministic: { value: same ? 1 : 0, target: 1, direction: 'higher', weight: 1, guard: true },
    stable_vitals_normal: { value: round(normal / total), target: 0.97, direction: 'higher', weight: 2 },
    nurse_ratio_ok: { value: round(ratioOk / runs.length), target: 1, direction: 'higher', weight: 1 },
    beds_have_nurse: { value: round(assignedOk / runs.length), target: 1, direction: 'higher', weight: 2 },
    vitals_cadence_ok: { value: round(vitalsGapOk / patientsSeen), target: 1, direction: 'higher', weight: 2 },
    event_type_coverage: { value: round(coverage), target: 1, direction: 'higher', weight: 2 },
    deterioration_detectable: { value: round(detectable / dets), target: 1, direction: 'higher', weight: 2 },
    runtime_ms: { value: round(ms, 1), target: 50, direction: 'lower', weight: 0.5, noise: 0.5 },
  };
  return buildScorecard('simulation', VERSION, metrics, notes);
}
