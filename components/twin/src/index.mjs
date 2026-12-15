// Digital twin station: keeps a live copy of the floor by replaying events.
// Contract: createTwin(floor) -> { apply(event), snapshot() -> floor }
//   floor/snapshot follow floor.schema.json, events follow event.schema.json.
// The twin must never invent state: everything it knows comes from events.

const clone = (x) => structuredClone(x);

export function createTwin(initialFloor) {
  const s = clone(initialFloor);
  const bed = (id) => s.beds.find((b) => b.id === id);
  const pat = (id) => s.patients.find((p) => p.id === id);
  const nurse = (id) => s.nurses.find((n) => n.id === id);

  function apply(e) {
    s.t = Math.max(s.t, e.t);
    switch (e.type) {
      case 'vitals': {
        const p = pat(e.patientId);
        if (p) p.vitals = { ...e.payload.vitals };
        break;
      }
      case 'discharge_order': {
        const p = pat(e.patientId);
        if (p) p.status = 'discharge_pending';
        break;
      }
      case 'discharge': {
        const p = pat(e.patientId);
        if (p) { p.status = 'discharged'; p.bedId = null; }
        const b = bed(e.bedId);
        if (b) { b.status = 'dirty'; b.patientId = null; }
        break;
      }
      case 'admit': {
        const p = clone(e.payload.patient);
        p.bedId = e.bedId;
        s.patients.push(p);
        const b = bed(e.bedId);
        if (b) { b.status = 'occupied'; b.patientId = p.id; }
        break;
      }
      case 'nurse_absent': {
        // Sick call: the nurse stays on the roster as absent and keeps no beds,
        // so those beds show as uncovered until someone is assigned.
        const n = nurse(e.nurseId);
        if (n) { n.status = 'absent'; n.assignedBedIds = []; }
        break;
      }
      case 'nurse_arrive': {
        // A nurse joins mid-shift (e.g. a float). Keep the nurse object as sent,
        // including float: true; replace if the same id is already on the roster.
        const incoming = e.payload && e.payload.nurse;
        if (!incoming || !incoming.id) break;
        const n = clone(incoming);
        if (!Array.isArray(n.assignedBedIds)) n.assignedBedIds = [];
        const i = s.nurses.findIndex((x) => x.id === n.id);
        if (i >= 0) s.nurses[i] = n; else s.nurses.push(n);
        break;
      }
      // order and task_action events don't change floor state yet; they fall through to default.
      // TODO(twin agents): nurse_assign and bed_status are not handled yet, so the twin's
      // assignments and cleaned beds drift from reality. The scorecard's state_accuracy shows it.
      default:
        break;
    }
  }

  return { apply, snapshot: () => clone(s) };
}
