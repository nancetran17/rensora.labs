// Turns raw metric values into a 0-100 score, the same way for every component.
//
// Each metric: { value, target, direction: 'higher'|'lower', weight, guard?, noise? }
//  - normalized = how close value is to target, clamped to 0..1
//  - guard metrics (like "contract valid") must hit target, or the whole score is 0
//  - noise = how much this metric may wobble between runs before the gate calls it a regression
import { performance } from 'node:perf_hooks';

export function normalize(m) {
  if (m.target <= 0) throw new Error('target must be > 0');
  if (m.direction === 'higher') return Math.max(0, Math.min(1, m.value / m.target));
  return m.value <= m.target ? 1 : Math.max(0, m.target / m.value);
}

export function buildScorecard(component, version, metrics, notes = []) {
  let wsum = 0;
  let total = 0;
  let guardFailed = false;
  for (const [name, m] of Object.entries(metrics)) {
    if (!['higher', 'lower'].includes(m.direction)) throw new Error(`${name}: direction`);
    m.normalized = round(normalize(m), 4);
    if (m.guard && m.normalized < 1) {
      guardFailed = true;
      notes.push(`GUARD FAILED: ${name} = ${m.value} (target ${m.target})`);
    }
    wsum += m.weight ?? 0;
    total += (m.weight ?? 0) * m.normalized;
  }
  const score = guardFailed ? 0 : round((100 * total) / (wsum || 1), 2);
  return { component, version, score, guardFailed, metrics, notes };
}

export const round = (x, d = 3) => Math.round(x * 10 ** d) / 10 ** d;

/** Median runtime in ms over n runs (median beats mean on noisy CI machines). */
export function timeIt(fn, n = 5) {
  const times = [];
  let result;
  for (let i = 0; i < n; i++) {
    const t0 = performance.now();
    result = fn();
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  return { ms: times[Math.floor(n / 2)], result };
}
