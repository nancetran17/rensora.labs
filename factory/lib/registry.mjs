import { readFileSync } from 'node:fs';

export const ROOT = new URL('../../', import.meta.url);
export const registry = JSON.parse(readFileSync(new URL('factory/components.json', ROOT), 'utf8'));
export const componentIds = registry.components.map((c) => c.id);

/** Glob-lite: "components/*\/eval/" style prefixes, where * matches one path segment. */
export function isProtected(file) {
  return registry.protectedPaths.some((p) => {
    const re = new RegExp('^' + p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]+') + (p.endsWith('/') ? '' : '$'));
    return re.test(file);
  });
}

/** Which component lane a file belongs to, or null. */
export function laneOf(file) {
  const c = registry.components.find((x) => file.startsWith(x.path + '/'));
  return c ? c.id : null;
}

/** agent/<agent>/<component>/<anything> -> { agent, component } */
export function parseAgentBranch(ref = '') {
  const m = /^agent\/([^/]+)\/([^/]+)\//.exec(ref);
  return m ? { agent: m[1], component: m[2] } : null;
}
