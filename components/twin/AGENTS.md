# Station: twin

**Goal:** be the single source of truth for "what is the floor like right now", built only from events.
The UI's 3D floor and the agents both lean on this picture, so it has to be exact and fast.

**Contract:** `createTwin(floor) -> { apply(event), snapshot() -> floor }`. Snapshots must be copies.

**Scorecard (`eval/score.mjs`):**

| Metric | Meaning | Target |
|---|---|---|
| snapshot_valid (guard) | snapshot matches `floor.schema.json` | 1 |
| state_accuracy | beds, patients, vitals, and nurse assignments match the simulator's answer key | 1 |
| us_per_event | microseconds to apply one event | ≤ 20 |

**Known gaps:** `nurse_assign` and `bed_status` events are ignored.
**Ideas after 100% accuracy:** O(1) lookups by id, time-travel (snapshot at minute t), derived fields.
