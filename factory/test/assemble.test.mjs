import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assemble } from '../assemble.mjs';

for (const scenario of ['night', 'day']) {
  test(`all stations snap together end to end (${scenario})`, () => {
    const r = assemble({ scenario, seed: 3 });
    assert.deepEqual(r.problems, []);
    assert.ok(r.tasks > 0);
  });
}

test('the product backend gets the floor and task list too', async () => {
  const { assemble } = await import('../assemble.mjs');
  const r = assemble({ scenario: 'day', seed: 2, withState: true });
  assert.equal(r.problems.length, 0);
  assert.equal(r.floor.beds.length, 24);
  assert.equal(r.taskList.length, r.tasks);
});
