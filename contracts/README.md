# Contracts

**Version 1.1** (1.0 locked Dec 15 2026; 1.1 adds messages and to-dos). After the lock, changes are additive only (new optional fields,
new event types) unless the DRI signs off on a breaking change.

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
| `fall_risk` | `{ score }` (Morse-style 0-125; 45+ is high risk) |
| `nurse_absent` | `{ reason }` (uses `nurseId`; a sick call. Their beds need a new nurse) |
| `nurse_arrive` | `{ nurse }` (full nurse object, e.g. a float nurse; `float: true`) |
| `order` | `{ kind, item, taskId? }` kind = `lab` / `pharmacy` / `supply` / `transport` / `consult` |
| `message` | `{ channel, from, text, re? }` channel = `self` / `email` / `sms` / `chat` / `voice` / `video` / `ehr`. Anything a nurse receives, sends to themselves, or says that a capture tool picked up. `nurseId` = whose inbox. `re` = a taskId the message is about (e.g. a captured "done") |
| `task_action` | `{ taskId, action, by, note? }` action = `approve` / `decline` / `done` / `reassign` (`nurseId` = new assignee on reassign). `by` = staff id or `"system"` |

## Rules that come with v1

- **Agents suggest, humans approve.** Agents emit tasks with `status: "suggested"`. Only a `task_action`
  event moves a task to `approved`, `declined`, or `done`. No station changes a task's status on its own.
- **Every action is logged.** The event stream is the audit log: replaying it from minute 0 rebuilds the
  floor and every decision, in order.
- **To-dos can close themselves, with proof.** Tasks of kind `todo` (made from `message` events, with
  `channel` and `sourceEventId`) are the one exception to "only humans move status": an agent may re-emit the
  same task id with `status: "done"` and a plain-language `evidence` line when a later message or capture shows
  the work happened. Clinical suggestions (every other kind) still need a human.
- **Absent nurses keep no beds.** After `nurse_absent`, the twin marks the nurse `status: "absent"` and their
  beds stay unassigned until a `nurse_assign` (or `task_action` reassign) covers them.

## Changing a contract

1. Edit the schema, bump the version note in your PR, and update every station that breaks (`npm test` tells you).
2. If simulation output changes, regenerate fixtures: `npm run fixtures`.
3. If a scorecard's meaning changes, bump its `VERSION` so old and new scores aren't compared.

`fixtures/` are frozen shifts. Every station's scorecard reads them, so a station's score only moves when
*that station's* code changes.
