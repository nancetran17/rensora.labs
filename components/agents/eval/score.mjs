// Agents scorecard. "Better" = catches every deteriorating patient early, rarely raises false
// alarms, and puts fewer, better-explained tasks on each nurse.
import { createAgents } from '../src/index.mjs';
import { loadFixtures } from '../../../factory/lib/fixtures.mjs';
import { validFraction } from '../../../factory/lib/schema.mjs';
import { buildScorecard, timeIt, round } from '../../../factory/lib/scorecard.mjs';

export const VERSION = 1;
const WINDOW = 120; // an alert counts if it lands within 2h of onset

export function score() {
  let detected = 0, episodes = 0, alerts = 0, trueAlerts = 0, valid = 0;
  const lags = [];
  const allTasks = [];
  let nurseHours = 0, ms = 0;
  for (const fx of loadFixtures()) {
    const { ms: t, result: tasks } = timeIt(() => {
      const a = createAgents({ floor: structuredClone(fx.floor) });
      return fx.events.flatMap((e) => a.observe(structuredClone(e)) || []);
    }, 3);
    ms += t;
    allTasks.push(...tasks);
    const minutes = Math.max(...fx.events.map((e) => e.t)) || 1;
    nurseHours += (fx.floor.nurses.filter((x) => x.role === 'bedside').length * minutes) / 60;

    const rapid = tasks.filter((x) => x.kind === 'rapid_assessment');
    alerts += rapid.length;
    const claimed = new Set();
    for (const d of fx.truth.deteriorations) {
      episodes++;
      const hits = rapid.filter((x) => x.patientId === d.patientId && x.t >= d.onset && x.t <= d.onset + WINDOW);
      if (hits.length) {
        detected++;
        lags.push(Math.min(...hits.map((h) => h.t)) - d.onset);
        trueAlerts++; // one alert per episode is useful; repeats are noise
        hits.forEach((h) => claimed.add(h.id));
      }
    }
  }
  valid = validFraction('task', allTasks);
  lags.sort((a, b) => a - b);
  const medianLag = lags.length ? lags[Math.floor(lags.length / 2)] : WINDOW;
  const explained = allTasks.filter((x) => typeof x.reason === 'string' && x.reason.length >= 12).length / (allTasks.length || 1);
  const assigned = allTasks.filter((x) => x.assigneeId).length / (allTasks.length || 1);

  const metrics = {
    task_valid: { value: round(valid, 4), target: 1, direction: 'higher', weight: 1, guard: true },
    deterioration_recall: { value: round(detected / episodes), target: 1, direction: 'higher', weight: 4 },
    alert_precision: { value: round(alerts ? trueAlerts / alerts : 0), target: 0.9, direction: 'higher', weight: 3 },
    minutes_to_alert: { value: medianLag, target: 30, direction: 'lower', weight: 2 },
    tasks_per_nurse_hour: { value: round(allTasks.length / nurseHours, 2), target: 2, direction: 'lower', weight: 1 },
    tasks_assigned: { value: round(assigned), target: 1, direction: 'higher', weight: 1 },
    reasons_explained: { value: round(explained), target: 1, direction: 'higher', weight: 1 },
    runtime_ms: { value: round(ms, 1), target: 50, direction: 'lower', weight: 0.25, noise: 0.5 },
  };
  return buildScorecard('agents', VERSION, metrics);
}
