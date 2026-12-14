// UI station: turns a twin snapshot + agent tasks into the mission-control screen.
// Contract: render({ floor, tasks }) -> string (a complete, self-contained HTML document)
//   floor follows floor.schema.json, tasks follow task.schema.json.
//   Every bed must carry data-bed-id, every visible task data-task-id (the scorecard looks for them).
// The isometric 3D twin mockup lives in project files (mockups/mission-control); porting it here
// is the big next step for this station.

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function render({ floor, tasks = [] }) {
  const patients = Object.fromEntries(floor.patients.map((p) => [p.id, p]));
  const beds = floor.beds.map((b) => {
    const p = b.patientId ? patients[b.patientId] : null;
    return `<div class="bed ${b.status}" data-bed-id="${b.id}">
      <b>${esc(b.room)}</b> ${p ? `${esc(p.alias)} · SpO2 ${p.vitals.spo2}% · HR ${p.vitals.hr}` : esc(b.status)}
    </div>`;
  }).join('\n');
  const list = tasks.map((t) => `<li data-task-id="${t.id}" class="${t.priority}">[${t.priority}] ${esc(t.reason)} ${t.bedId ? `(${t.bedId})` : ''}</li>`).join('\n');
  return `<!doctype html>
<html><head><meta charset="utf-8"><title>${esc(floor.name)} mission control</title>
<style>
body{font-family:system-ui,sans-serif;margin:16px;background:#0f1419;color:#e6e6e6}
.grid{display:grid;grid-template-columns:repeat(8,1fr);gap:6px}
.bed{padding:8px;border-radius:6px;background:#1c2530;font-size:12px}
.bed.dirty{background:#4a3a1a}.bed.clean{background:#16351f}
li.stat{color:#ff6b6b}li.urgent{color:#ffb347}
</style></head>
<body><h1>${esc(floor.name)} · minute ${floor.t}</h1>
<div class="grid">${beds}</div>
<h2>Tasks</h2><ul>${list}</ul>
</body></html>`;
}
