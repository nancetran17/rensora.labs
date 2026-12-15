// Contract v1: the new event types and fields validate, and the old shapes still do (additive change).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate } from '../lib/schema.mjs';

const ok = (name, v) => assert.deepEqual(validate(name, v), [], `${name} ${JSON.stringify(v)}`);

test('v1 event types validate', () => {
  ok('event', { id: 'E-1', t: 30, type: 'nurse_absent', nurseId: 'N-03', bedId: null, patientId: null, payload: { reason: 'sick call' } });
  ok('event', { id: 'E-2', t: 95, type: 'nurse_arrive', nurseId: 'N-09', bedId: null, patientId: null,
    payload: { nurse: { id: 'N-09', alias: 'Float RN', role: 'bedside', station: 'B', assignedBedIds: [], float: true } } });
  ok('event', { id: 'E-3', t: 120, type: 'order', bedId: '5W-06', patientId: 'P-006', nurseId: null, payload: { kind: 'lab', item: 'lactate' } });
  ok('event', { id: 'E-4', t: 121, type: 'task_action', nurseId: 'N-01', bedId: null, patientId: null, payload: { taskId: 'T-7', action: 'approve', by: 'N-01' } });
});

test('v1 task and nurse fields validate, and are optional', () => {
  const task = { id: 'T-7', t: 120, kind: 'rapid_assessment', priority: 'urgent', reason: 'HR up 30 in 2h', source: 'agent' };
  ok('task', task);
  ok('task', { ...task, status: 'suggested', dueT: 135 });
  assert.notDeepEqual(validate('task', { ...task, status: 'maybe' }), []);
  const nurse = { id: 'N-03', alias: 'RN C', role: 'bedside', station: 'A', assignedBedIds: [] };
  ok('nurse', nurse);
  ok('nurse', { ...nurse, status: 'absent' });
});

test('v1.1 messages and self-closing to-dos validate', () => {
  ok('event', { id: 'E-9', t: 200, type: 'message', nurseId: 'N-02', bedId: '5W-03', patientId: 'P-003',
    payload: { channel: 'email', from: 'Pharmacy', text: 'Vancomycin trough due 04:00 for 5W-03' } });
  ok('event', { id: 'E-10', t: 245, type: 'message', nurseId: 'N-02', bedId: '5W-03', patientId: null,
    payload: { channel: 'voice', from: 'N-02', text: 'trough drawn, sent to lab', re: 'T-40' } });
  ok('task', { id: 'T-40', t: 200, kind: 'todo', priority: 'routine', reason: 'Draw vanc trough for 5W-03 by 4 AM (pharmacy email)',
    source: 'agent', channel: 'email', sourceEventId: 'E-9', status: 'done', evidence: 'Voice capture 4:05 AM: trough drawn, sent to lab' });
  assert.notDeepEqual(validate('task', { id: 'T-1', t: 0, kind: 'todo', priority: 'low', reason: 'x', source: 'agent', channel: 'fax' }), []);
});
