// Digital twin station: keeps a live copy of the floor by replaying events.
// Contract: createTwin(floor) -> { apply(event), snapshot() -> floor }
//   floor/snapshot follow floor.schema.json, events follow event.schema.json.
// The twin must never invent state: everything it knows comes from events.

const clone = (x) => structuredClone(x);

export function createTwin(initialFloor) {
  const s = clone(initialFloor);
  const bed = (id) => s.beds.find((b) => b.id === id);
  const pat = (id) => s.patients.find((p) => p.id === id);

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
      case 'nurse_assign': {
        // A bed has exactly one nurse: take it off everyone else, then give it to the new nurse.
        const n = s.nurses.find((x) => x.id === e.nurseId);
        if (!n || !e.bedId) break;
        for (const other of s.nurses) {
          if (other !== n && other.assignedBedIds.includes(e.bedId)) {
            other.assignedBedIds = other.assignedBedIds.filter((id) => id !== e.bedId);
          }
        }
        if (!n.assignedBedIds.includes(e.bedId)) n.assignedBedIds.push(e.bedId);
        break;
      }
      case 'bed_status': {
        // e.g. a dirty bed (left by a discharge) becomes clean once housekeeping finishes.
        const b = bed(e.bedId);
        if (b && e.payload && e.payload.status) b.status = e.payload.status;
        break;
      }
      default:
        break;
    }
  }

  return { apply, snapshot: () => clone(s) };
}
