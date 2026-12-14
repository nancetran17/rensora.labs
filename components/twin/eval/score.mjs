// Twin scorecard. "Better" = the twin's picture of the floor matches the simulator's answer key,
// stays on-contract, and keeps up with the event stream.
import { createTwin } from '../src/index.mjs';
import { loadFixtures } from '../../../factory/lib/fixtures.mjs';
import { validate } from '../../../factory/lib/schema.mjs';
import { buildScorecard, timeIt, round } from '../../../factory/lib/scorecard.mjs';

export const VERSION = 1;

function compare(snap, truth) {
  let ok = 0, n = 0;
  const check = (a, b) => { n++; if (JSON.stringify(a) === JSON.stringify(b)) ok++; };
  for (const b of truth.beds) {
    const mine = snap.beds.find((x) => x.id === b.id) || {};
    check(mine.status, b.status);
    check(mine.patientId, b.patientId);
  }
  for (const p of truth.patients) {
    const mine = snap.patients.find((x) => x.id === p.id) || {};
    check(mine.status, p.status);
    check(mine.bedId, p.bedId);
    check(mine.vitals, p.vitals);
  }
  for (const nr of truth.nurses) {
    const mine = snap.nurses.find((x) => x.id === nr.id) || {};
    check([...(mine.assignedBedIds || [])].sort(), [...nr.assignedBedIds].sort());
  }
  return { ok, n };
}

export function score() {
  const notes = [];
  let ok = 0, n = 0, valid = 0, events = 0, ms = 0;
  for (const fx of loadFixtures()) {
    const run = () => { const tw = createTwin(fx.floor); for (const e of fx.events) tw.apply(e); return tw.snapshot(); };
    const { ms: t, result: snap } = timeIt(run, 5);
    ms += t;
    events += fx.events.length;
    const errs = validate('floor', snap);
    if (!errs.length) valid++; else notes.push(`${fx.name}: ${errs.slice(0, 3).join('; ')}`);
    const c = compare(snap, fx.truth.final);
    ok += c.ok; n += c.n;
  }
  const fxCount = loadFixtures().length;
  const metrics = {
    snapshot_valid: { value: valid / fxCount, target: 1, direction: 'higher', weight: 1, guard: true },
    state_accuracy: { value: round(ok / n, 4), target: 1, direction: 'higher', weight: 5 },
    us_per_event: { value: round((ms * 1000) / events, 2), target: 20, direction: 'lower', weight: 0.5, noise: 0.5 },
  };
  return buildScorecard('twin', VERSION, metrics, notes);
}
