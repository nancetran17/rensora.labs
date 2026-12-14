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
      // TODO(twin agents): nurse_assign and bed_status are not handled yet, so the twin's
      // assignments and cleaned beds drift from reality. The scorecard's state_accuracy shows it.
      default:
        break;
    }
  }

  return { apply, snapshot: () => clone(s) };
}
