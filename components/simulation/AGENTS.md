# Station: simulation

**Goal:** generate synthetic shifts on 5 West that feel real to a charge nurse: realistic vitals,
staffing, call lights, med passes, admits, discharges, falls, and patients who slowly get sicker.
Everything downstream (twin, agents, UI, the demo) runs on what this station produces.

**Contract:** `simulate({ scenario, seed }) -> { floor, events, truth }` (see `src/index.mjs` header).
`truth` is the answer key other stations are graded against, so it must match the events exactly.

**Scorecard (`eval/score.mjs`):**

| Metric | Meaning | Target |
|---|---|---|
| contract_valid (guard) | every event and floor matches the schemas | 1 |
| deterministic (guard) | same seed gives the identical shift | 1 |
| stable_vitals_normal | non-deteriorating patients stay in normal ranges | 0.97 |
| nurse_ratio_ok | bedside nurses carry 3 to 6 patients | 1 |
| beds_have_nurse | every occupied bed (incl. new admits) has a nurse | 1 |
| vitals_cadence_ok | every patient gets vitals at least every 4h (incl. new admits) | 1 |
| event_type_coverage | all event types in the contract show up across scenarios | 1 |
| deterioration_detectable | deteriorations become visibly abnormal within 2h | 1 |
| runtime_ms | time to simulate a night shift | ≤ 50 |

**Known gaps to go after:** new admits never get a nurse or vitals; no `fall_risk` events yet.

**Not your job:** changing fixtures. Humans regenerate them with `npm run fixtures` when the sim improves.
