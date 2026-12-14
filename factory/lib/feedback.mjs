// Feedback = GitHub issues labeled "feedback". The station comes from a "station:<id>" label or,
// for issues filed with the form, from its "### Station" field.
import { componentIds } from './registry.mjs';

export function stationOf(issue) {
  const labels = (issue.labels || []).map((l) => (typeof l === 'string' ? l : l.name));
  const fromLabel = labels.find((l) => l.startsWith('station:'))?.slice(8);
  if (componentIds.includes(fromLabel)) return fromLabel;
  const m = /###\s*Station\s*\n+\s*([a-z]+)/i.exec(issue.body || '');
  return m && componentIds.includes(m[1].toLowerCase()) ? m[1].toLowerCase() : null;
}

export function kindOf(issue) {
  const m = /###\s*Kind\s*\n+\s*(.+)/i.exec(issue.body || '');
  return m ? m[1].trim() : 'feedback';
}

/** Raw GitHub issues JSON -> [{ number, title, body, url, station, kind, createdAt, comments }] */
export function normalizeFeedback(issues = []) {
  return issues
    .filter((i) => !i.pull_request)
    .map((i) => ({
      number: i.number, title: i.title, body: (i.body || '').slice(0, 1500), url: i.html_url,
      station: stationOf(i), kind: kindOf(i), createdAt: i.created_at, comments: i.comments ?? 0,
      author: i.user?.login ?? null,
    }));
}
