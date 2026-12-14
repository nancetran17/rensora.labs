import { test } from 'node:test';
import assert from 'node:assert/strict';
import { render } from '../src/index.mjs';
import { loadFixtures } from '../../../factory/lib/fixtures.mjs';

test('render returns a full HTML document that shows every bed', () => {
  const fx = loadFixtures()[0];
  const html = render({ floor: fx.floor, tasks: [] });
  assert.match(html, /<html/i);
  for (const b of fx.floor.beds) assert.ok(html.includes(`data-bed-id="${b.id}"`), b.id);
});

test('render escapes text (no HTML injection from data)', () => {
  const fx = structuredClone(loadFixtures()[0]);
  fx.floor.patients[0].alias = '<script>x</script>';
  assert.ok(!render({ floor: fx.floor, tasks: [] }).includes('<script>x'));
});
