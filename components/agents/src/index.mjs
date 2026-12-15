// Agents station: watches the event stream and turns it into a short, prioritized task list
// for nurses. The goal is LESS cognitive load: catch real deterioration early, without crying wolf.
// Contract: createAgents({ floor }) -> { observe(event) -> task[] }
//   tasks follow task.schema.json. Every task needs a plain-language reason.
//   Optional: shiftStart = minutes after midnight the shift began (default 7 PM), used to read "by 4 AM".
import { createTodos } from './todos.mjs';

export function createAgents({ floor, shiftStart }) {
  let n = 0;
  const assignee = {}; // bedId -> nurseId
  for (const nr of floor.nurses) for (const b of nr.assignedBedIds) assignee[b] = nr.id;
  const task = (e, kind, priority, reason) => ({
    id: `T-${++n}`, t: e.t, kind, priority, bedId: e.bedId ?? null, patientId: e.patientId ?? null,
    assigneeId: (e.bedId && assignee[e.bedId]) || null, reason, source: 'agent', agent: 'baseline-rules',
  });

  const todos = createTodos({ floor, assignee, shiftStart });

  function observe(e) {
    todos.onEvent(e);
    switch (e.type) {
      case 'message':
        return todos.onMessage(e, () => `T-${++n}`);
      case 'nurse_assign':
        assignee[e.bedId] = e.nurseId;
        return [];
      case 'vitals': {
        const v = e.payload.vitals;
        // Baseline early warning: one threshold, one reading. Simple, and noisy on purpose.
        if (v.spo2 < 90) return [task(e, 'rapid_assessment', 'stat', `SpO2 ${v.spo2}% is below 90%`)];
        return [];
      }
      case 'call_light':
        return [task(e, 'answer_call_light', 'routine', `Call light: ${e.payload.reason}`)];
      case 'med_due':
        return [task(e, 'give_med', 'routine', `Due: ${e.payload.med}`)];
      case 'discharge':
        return [task(e, 'bed_turnover', 'urgent', 'Patient left, bed needs cleaning for next admit')];
      default:
        return [];
    }
  }
  return { observe };
}
