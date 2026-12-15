import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAgents } from '../src/index.mjs';
import { validate } from '../../../factory/lib/schema.mjs';

const floor = () => ({
  id: '5W', name: '5 West', t: 0,
  beds: [
    { id: '5W-03', room: '503', station: 'A', status: 'occupied', patientId: 'P-003' },
    { id: '5W-07', room: '507', station: 'A', status: 'occupied', patientId: 'P-007' },
  ],
  patients: [],
  nurses: [
    { id: 'N-01', alias: 'RN A', role: 'charge', station: 'A', assignedBedIds: [] },
    { id: 'N-02', alias: 'RN B', role: 'bedside', station: 'A', assignedBedIds: ['5W-03', '5W-07'] },
    { id: 'N-03', alias: 'RN C', role: 'bedside', station: 'B', assignedBedIds: [] },
  ],
});
let eid = 100;
const msg = (t, nurseId, channel, from, text, extra = {}) =>
  ({ id: `E-${++eid}`, t, type: 'message', bedId: null, patientId: null, nurseId, payload: { channel, from, text }, ...extra });
const run = (a, e) => {
  const out = a.observe(e);
  for (const t of out) assert.deepEqual(validate('task', t), [], JSON.stringify(t));
  return out;
};

test('a pharmacy email becomes a to-do with a due time and plain reason', () => {
  const a = createAgents({ floor: floor() }); // night shift, starts 7 PM
  const e = msg(200, 'N-02', 'email', 'Pharmacy', 'Please draw vanc trough for 5W-03 by 4 AM');
  const [t, ...rest] = run(a, e);
  assert.equal(rest.length, 0);
  assert.equal(t.kind, 'todo');
  assert.equal(t.status, 'suggested');
  assert.equal(t.assigneeId, 'N-02');
  assert.equal(t.channel, 'email');
  assert.equal(t.sourceEventId, e.id);
  assert.equal(t.bedId, '5W-03');
  assert.equal(t.patientId, 'P-003');
  assert.equal(t.dueT, 540); // 7 PM + 540 min = 4 AM
  assert.equal(t.reason, 'Draw vanc trough for 5W-03 by 4 AM, pharmacy email');
});

test('no due time in the message: due comes from priority', () => {
  const a = createAgents({ floor: floor() });
  const [t] = run(a, msg(100, 'N-02', 'chat', 'N-01', 'Can you recheck BP in room 507 asap'));
  assert.equal(t.priority, 'stat');
  assert.equal(t.dueT, 115);
  assert.equal(t.bedId, '5W-07');
  assert.match(t.reason, /RN A chat$/);
});

test('FYIs and thanks make no to-do', () => {
  const a = createAgents({ floor: floor() });
  assert.deepEqual(run(a, msg(10, 'N-02', 'email', 'Pharmacy', 'FYI: vanc dosing updated in the EHR for 5W-03')), []);
  assert.deepEqual(run(a, msg(11, 'N-02', 'chat', 'N-01', 'Thanks for covering!')), []);
});

test('a later voice capture from the same nurse closes the matching to-do with evidence', () => {
  const a = createAgents({ floor: floor() });
  const [todo] = run(a, msg(200, 'N-02', 'email', 'Pharmacy', 'Please draw vanc trough for 5W-03 by 4 AM'));
  const [other] = run(a, msg(210, 'N-02', 'email', 'Pharmacy', 'Please hang the 2nd bag of cefepime for 5W-07'));
  const out = run(a, msg(545, 'N-02', 'voice', 'N-02', 'trough drawn, sent to lab', { bedId: '5W-03' }));
  assert.equal(out.length, 1);
  assert.equal(out[0].id, todo.id);
  assert.equal(out[0].status, 'done');
  assert.equal(out[0].evidence, 'Voice capture 4:05 AM: trough drawn, sent to lab');
  assert.notEqual(out[0].id, other.id);
  // already closed: saying it again does nothing
  assert.deepEqual(run(a, msg(550, 'N-02', 'voice', 'N-02', 'trough drawn', { bedId: '5W-03' })), []);
});

test('a capture from a different nurse, or about a different bed, does not close it', () => {
  const a = createAgents({ floor: floor() });
  run(a, msg(200, 'N-02', 'email', 'Pharmacy', 'Please draw vanc trough for 5W-03 by 4 AM'));
  assert.deepEqual(run(a, msg(240, 'N-03', 'voice', 'N-03', 'trough drawn', { bedId: '5W-03' })), []);
  assert.deepEqual(run(a, msg(241, 'N-02', 'voice', 'N-02', 'trough drawn', { bedId: '5W-07' })), []);
  assert.deepEqual(run(a, msg(242, 'N-02', 'voice', 'N-02', 'blood cultures drawn', { bedId: '5W-03' })), []);
});

test('clinical suggestions are never auto-closed', () => {
  const a = createAgents({ floor: floor() });
  const [alert] = run(a, { id: 'E-1', t: 50, type: 'vitals', bedId: '5W-03', patientId: 'P-003', nurseId: null,
    payload: { vitals: { hr: 120, rr: 26, spo2: 85, sbp: 95, temp: 38.5 } } });
  assert.equal(alert.kind, 'rapid_assessment');
  const out = run(a, msg(60, 'N-02', 'voice', 'N-02', 'rapid assessment done, SpO2 back up', { bedId: '5W-03', payload: { channel: 'voice', from: 'N-02', text: 'rapid assessment done', re: alert.id } }));
  assert.ok(out.every((t) => t.kind === 'todo'));
  assert.ok(!out.some((t) => t.id === alert.id));
});

test('a to-do a human already declined is not re-closed', () => {
  const a = createAgents({ floor: floor() });
  const [todo] = run(a, msg(200, 'N-02', 'email', 'Pharmacy', 'Please draw vanc trough for 5W-03 by 4 AM'));
  run(a, { id: 'E-900', t: 205, type: 'task_action', nurseId: null, payload: { taskId: todo.id, action: 'decline', by: 'N-02' } });
  assert.deepEqual(run(a, msg(245, 'N-02', 'voice', 'N-02', 'trough drawn', { bedId: '5W-03' })), []);
});

test('same input, same output', () => {
  const events = [msg(1, 'N-02', 'self', 'N-02', 'remind me to call family for 5W-07 by 9'), msg(130, 'N-02', 'voice', 'N-02', 'called the family for 507')];
  const go = () => {
    const a = createAgents({ floor: floor() });
    return events.flatMap((e) => a.observe(structuredClone(e)));
  };
  const x = go();
  assert.deepEqual(x, go());
  assert.equal(x.length, 2);
  assert.equal(x[0].dueT, 120); // "by 9" on a 7 PM shift = 9 PM
  assert.equal(x[1].status, 'done');
});
