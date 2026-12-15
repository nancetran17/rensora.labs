// Digital twin station: keeps a live copy of the floor by replaying events.
// Contract: createTwin(floor) -> { apply(event), snapshot() -> floor }
//   floor/snapshot follow floor.schema.json, events follow event.schema.json.
// The twin must never invent state: everything it knows comes from events.
//
// Extra methods (ticket #20: rewind + fast lookup). Everything returned is a copy.
//   snapshotAt(t)     -> floor as it was at minute t: the starting floor plus every event applied so
//                        far with e.t <= t (in arrival order). t is clamped to [start minute, now].
//                        Cost: a replay of the event log, so ~1 µs per logged event.
//   find(id)          -> { kind: 'bed' | 'patient' | 'nurse', item } or null. O(1). Ids are
//                        disjoint by pattern (5W-.., P-..., N-..), e.g. find('P-006'), find('5W-12').
//   bed(id), patient(id), nurse(id) -> that record or null. O(1).
//   nurseForBed(bedId) -> the nurse assigned to that bed, or null. O(1). "Who has 5W-12?"

const clone = (x) => structuredClone(x);

// The state machine. Kept separate so snapshotAt can replay into a scratch copy.
function createState(initialFloor) {
  const s = clone(initialFloor);
  const beds = new Map(s.beds.map((b) => [b.id, b]));
  const patients = new Map();
  for (const p of s.patients) if (!patients.has(p.id)) patients.set(p.id, p);
  const nurses = new Map(s.nurses.map((n) => [n.id, n]));
  const nurseByBed = new Map();
  for (const n of s.nurses) for (const b of n.assignedBedIds) nurseByBed.set(b, n);
  // nurseByBed is kept in sync with assignedBedIds by nurse_assign / nurse_absent / nurse_arrive.

  function step(e) {
    s.t = Math.max(s.t, e.t);
    switch (e.type) {
      case 'vitals': {
        const p = patients.get(e.patientId);
        if (p) p.vitals = { ...e.payload.vitals };
        break;
      }
      case 'discharge_order': {
        const p = patients.get(e.patientId);
        if (p) p.status = 'discharge_pending';
        break;
      }
      case 'discharge': {
        const p = patients.get(e.patientId);
        if (p) { p.status = 'discharged'; p.bedId = null; }
        const b = beds.get(e.bedId);
        if (b) { b.status = 'dirty'; b.patientId = null; }
        break;
      }
      case 'admit': {
        const p = clone(e.payload.patient);
        p.bedId = e.bedId;
        s.patients.push(p);
        if (!patients.has(p.id)) patients.set(p.id, p);
        const b = beds.get(e.bedId);
        if (b) { b.status = 'occupied'; b.patientId = p.id; }
        break;
      }
      case 'nurse_assign': {
        // A bed has exactly one nurse: take it off everyone else, then give it to the new nurse.
        const n = nurses.get(e.nurseId);
        if (!n || !e.bedId) break;
        for (const other of s.nurses) {
          if (other !== n && other.assignedBedIds.includes(e.bedId)) {
            other.assignedBedIds = other.assignedBedIds.filter((id) => id !== e.bedId);
          }
        }
        if (!n.assignedBedIds.includes(e.bedId)) n.assignedBedIds.push(e.bedId);
        nurseByBed.set(e.bedId, n);
        break;
      }
      case 'bed_status': {
        // e.g. a dirty bed (left by a discharge) becomes clean once housekeeping finishes.
        const b = beds.get(e.bedId);
        if (b && e.payload && e.payload.status) b.status = e.payload.status;
        break;
      }
      case 'nurse_absent': {
        // Sick call: the nurse stays on the roster as absent and keeps no beds,
        // so those beds show as uncovered until someone is assigned.
        const n = nurses.get(e.nurseId);
        if (!n) break;
        for (const b of n.assignedBedIds) if (nurseByBed.get(b) === n) nurseByBed.delete(b);
        n.status = 'absent';
        n.assignedBedIds = [];
        break;
      }
      case 'nurse_arrive': {
        // A nurse joins mid-shift (e.g. a float). Keep the nurse object as sent, including float: true.
        const incoming = e.payload && e.payload.nurse;
        if (!incoming || !incoming.id) break;
        const n = clone(incoming);
        if (!Array.isArray(n.assignedBedIds)) n.assignedBedIds = [];
        const i = s.nurses.findIndex((x) => x.id === n.id);
        if (i >= 0) s.nurses[i] = n; else s.nurses.push(n);
        nurses.set(n.id, n);
        for (const [b, owner] of nurseByBed) if (owner.id === n.id) nurseByBed.delete(b);
        for (const b of n.assignedBedIds) nurseByBed.set(b, n);
        break;
      }
      // order, message and task_action events don't change floor state; they fall through to default.
      default:
        break;
    }
  }

  return { s, step, beds, patients, nurses, nurseByBed };
}

export function createTwin(initialFloor) {
  const start = clone(initialFloor);
  const st = createState(start);
  const log = [];

  function apply(e) {
    log.push(clone(e)); // own copy, so later caller edits can't rewrite history
    st.step(e);
  }

  function snapshotAt(t) {
    const at = Math.min(Math.max(Number(t) || 0, start.t), st.s.t);
    const past = createState(start);
    for (const e of log) if (e.t <= at) past.step(e);
    past.s.t = at;
    return clone(past.s);
  }

  const copyOrNull = (x) => (x ? clone(x) : null);
  const bed = (id) => copyOrNull(st.beds.get(id));
  const patient = (id) => copyOrNull(st.patients.get(id));
  const nurse = (id) => copyOrNull(st.nurses.get(id));
  const nurseForBed = (bedId) => copyOrNull(st.nurseByBed.get(bedId));

  function find(id) {
    let item = st.beds.get(id);
    if (item) return { kind: 'bed', item: clone(item) };
    item = st.patients.get(id);
    if (item) return { kind: 'patient', item: clone(item) };
    item = st.nurses.get(id);
    if (item) return { kind: 'nurse', item: clone(item) };
    return null;
  }

  return { apply, snapshot: () => clone(st.s), snapshotAt, find, bed, patient, nurse, nurseForBed };
}
