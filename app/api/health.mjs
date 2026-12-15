// GET /api/health -> which build is live. Handy for checking a deploy.
// Open to any origin (synthetic data only) so the control room can tell whether a preview is reachable
// or still behind Vercel's sign-in before it tries to show it in a frame.
export default function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify({ ok: true, commit: process.env.VERCEL_GIT_COMMIT_SHA || null, branch: process.env.VERCEL_GIT_COMMIT_REF || null }));
}
