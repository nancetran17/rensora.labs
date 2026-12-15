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
