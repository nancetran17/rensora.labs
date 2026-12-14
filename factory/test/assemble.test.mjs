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
