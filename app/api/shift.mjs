// GET /api/shift?scenario=night|day&seed=1&tasks=50
// Runs one synthetic shift through the real stations (simulation -> twin + agents) and returns the
// floor at end of shift plus the agents' tasks. This is the app's backend; it grows with the stations.
import { assemble } from '../../factory/assemble.mjs';

export default function handler(req, res) {
  const url = new URL(req.url, 'http://local');
  const scenario = url.searchParams.get('scenario') === 'day' ? 'day' : 'night';
  const seed = Math.max(1, Math.min(9999, Number(url.searchParams.get('seed')) || 1));
  const limit = Math.max(1, Math.min(500, Number(url.searchParams.get('tasks')) || 50));
  const r = assemble({ scenario, seed, withState: true });
  res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=3600');
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({
    scenario, seed, events: r.events, stat: r.stat, problems: r.problems,
    floor: r.floor, tasks: r.taskList.slice(-limit),
  }));
}
