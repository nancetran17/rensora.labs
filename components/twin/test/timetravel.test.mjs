import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTwin } from '../src/index.mjs';
import { loadFixtures } from '../../../factory/lib/fixtures.mjs';
import { validate } from '../../../factory/lib/schema.mjs';

test('snapshotAt(t) equals a fresh twin fed only events up to t', () => {
  for (const fx of loadFixtures()) {
    const tw = createTwin(fx.floor);
    for (const e of fx.events) tw.apply(e);
    const end = tw.snapshot().t;
    for (const t of [0, Math.floor(end / 3), Math.floor(end / 2), end]) {
      const ref = createTwin(fx.floor);
      for (const e of fx.events) if (e.t <= t) ref.apply(e);
      const want = ref.snapshot(); want.t = Math.max(t, fx.floor.t);
      const got = tw.snapshotAt(t);
      assert.deepEqual(got, want, `${fx.name} @ ${t}`);
      assert.deepEqual(validate('floor', got), [], `${fx.name} @ ${t}`);
    }
    assert.deepEqual(tw.snapshotAt(end + 1000), tw.snapshot(), 'future clamps to now');
  }
});

test('find and id lookups match the snapshot and return copies', () => {
  const fx = loadFixtures()[0];
  const tw = createTwin(fx.floor);
  for (const e of fx.events) tw.apply(e);
  const snap = tw.snapshot();
  for (const b of snap.beds) assert.deepEqual(tw.find(b.id), { kind: 'bed', item: b });
  for (const n of snap.nurses) {
    assert.deepEqual(tw.nurse(n.id), n);
    for (const bedId of n.assignedBedIds) assert.equal(tw.nurseForBed(bedId).id, n.id);
  }
  for (const p of snap.patients) assert.equal(tw.patient(p.id).id, p.id);
  assert.equal(tw.find('nope'), null);
  tw.find(snap.beds[0].id).item.status = 'mutated';
  assert.equal(tw.bed(snap.beds[0].id).status, snap.beds[0].status);
});
