import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeFeedback } from '../lib/feedback.mjs';

test('feedback station comes from a label or the issue form', () => {
  const out = normalizeFeedback([
    { number: 1, title: 'a', body: 'x', labels: [{ name: 'feedback' }, { name: 'station:ui' }] },
    { number: 2, title: 'b', body: '### Station\n\nagents\n\n### Kind\n\nRaise the bar\n', labels: ['feedback'] },
    { number: 3, title: 'c', body: 'no station', labels: [] },
    { number: 4, title: 'pr', body: '', pull_request: {} },
  ]);
  assert.deepEqual(out.map((f) => [f.number, f.station, f.kind]), [[1, 'ui', 'feedback'], [2, 'agents', 'Raise the bar'], [3, null, 'feedback']]);
});
