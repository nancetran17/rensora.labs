import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAgents } from '../src/index.mjs';
import { loadFixtures } from '../../../factory/lib/fixtures.mjs';
import { validate } from '../../../factory/lib/schema.mjs';

test('every task the agents emit honors the task contract', () => {
  for (const fx of loadFixtures()) {
    const a = createAgents({ floor: structuredClone(fx.floor) });
    for (const e of fx.events) {
      const out = a.observe(structuredClone(e));
      assert.ok(Array.isArray(out), 'observe returns an array');
      for (const t of out) assert.deepEqual(validate('task', t), [], JSON.stringify(t));
    }
  }
});
