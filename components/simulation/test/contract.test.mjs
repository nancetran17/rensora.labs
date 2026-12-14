import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate, SCENARIOS } from '../src/index.mjs';
import { validate } from '../../../factory/lib/schema.mjs';

for (const scenario of Object.keys(SCENARIOS)) {
  test(`simulation(${scenario}) honors the contract`, () => {
    const out = simulate({ scenario, seed: 5 });
    assert.deepEqual(validate('floor', out.floor), []);
    assert.deepEqual(validate('floor', out.truth.final), []);
    for (const e of out.events) assert.deepEqual(validate('event', e), [], e.id);
    for (let i = 1; i < out.events.length; i++) assert.ok(out.events[i].t >= out.events[i - 1].t, 'events are time-ordered');
    assert.ok(Array.isArray(out.truth.deteriorations));
  });
}

test('same seed, same shift', () => {
  assert.equal(JSON.stringify(simulate({ seed: 9 })), JSON.stringify(simulate({ seed: 9 })));
});
