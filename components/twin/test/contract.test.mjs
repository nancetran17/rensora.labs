import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTwin } from '../src/index.mjs';
import { loadFixtures } from '../../../factory/lib/fixtures.mjs';
import { validate } from '../../../factory/lib/schema.mjs';

test('twin snapshots honor the floor contract after replaying every fixture', () => {
  for (const fx of loadFixtures()) {
    const tw = createTwin(fx.floor);
    for (const e of fx.events) tw.apply(e);
    assert.deepEqual(validate('floor', tw.snapshot()), [], fx.name);
  }
});

test('snapshot is a copy, not a live reference', () => {
  const fx = loadFixtures()[0];
  const tw = createTwin(fx.floor);
  const before = JSON.stringify(tw.snapshot());
  tw.snapshot().beds[0].status = 'mutated-by-caller';
  assert.equal(JSON.stringify(tw.snapshot()), before);
});
