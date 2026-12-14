# Contracts

The shared language between stations. If two stations agree on these shapes, either one can be rewritten
(by Claude, Codex, or a person) without the other noticing. Humans own this folder.

| Schema | What |
|---|---|
| `floor` | Whole-floor state: beds, patients, nurses, minute `t` |
| `bed` | `5W-01`..`5W-24`, station A/B/C, status occupied/clean/dirty/blocked |
| `patient` | Synthetic patient with latest `vitals`, acuity 1-5, status |
| `nurse` | charge / bedside / tech, with assigned beds |
| `event` | Something that happened (the only thing that flows out of the simulation) |
| `task` | Work an agent puts in front of staff, with a plain-language `reason` |
| `scorecard` | What every station's eval emits |

## Event payloads

| type | payload |
|---|---|
| `vitals` | `{ vitals: { hr, rr, spo2, sbp, temp } }` |
| `call_light` | `{ reason }` |
| `med_due` | `{ med }` |
| `admit` | `{ patient }` (full patient object, `bedId` set on the event) |
| `discharge_order`, `discharge` | `{}` |
| `bed_status` | `{ status }` |
| `nurse_assign` | `{}` (uses `nurseId` + `bedId`) |
| `fall_risk` | `{ score }` (not emitted yet) |

## Changing a contract

1. Edit the schema, bump the version note in your PR, and update every station that breaks (`npm test` tells you).
2. If simulation output changes, regenerate fixtures: `npm run fixtures`.
3. If a scorecard's meaning changes, bump its `VERSION` so old and new scores aren't compared.

`fixtures/` are frozen shifts. Every station's scorecard reads them, so a station's score only moves when
*that station's* code changes.
