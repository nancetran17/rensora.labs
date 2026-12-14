// Tiny JSON Schema validator (the subset our contracts use), so the repo has zero dependencies.
// Supports: type, required, properties, additionalProperties:false, enum, const, items,
// minimum, maximum, minLength, pattern, $ref to "#/$defs/x", nullable via type arrays.
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCHEMA_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'contracts', 'schemas');

let cache;
export function loadSchemas() {
  if (cache) return cache;
  cache = {};
  for (const f of readdirSync(SCHEMA_DIR)) {
    if (!f.endsWith('.schema.json')) continue;
    cache[f.replace('.schema.json', '')] = JSON.parse(readFileSync(join(SCHEMA_DIR, f), 'utf8'));
  }
  return cache;
}

const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);
const typeOk = (t, v) => t === typeOf(v) || (t === 'number' && typeof v === 'number');

function resolveRef(ref, root) {
  const all = loadSchemas();
  if (ref.startsWith('#/$defs/')) return root.$defs[ref.slice(8)];
  const name = ref.replace('.schema.json', '');
  if (all[name]) return all[name];
  throw new Error(`Unknown $ref ${ref}`);
}

function walk(schema, value, path, errors, root) {
  if (schema.$ref) {
    const target = resolveRef(schema.$ref, root);
    return walk(target, value, path, errors, schema.$ref.startsWith('#') ? root : target);
  }
  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((t) => typeOk(t, value))) {
      errors.push(`${path}: expected ${types.join('|')}, got ${typeOf(value)}`);
      return;
    }
  }
  if (schema.const !== undefined && value !== schema.const) errors.push(`${path}: must equal ${schema.const}`);
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${path}: ${JSON.stringify(value)} not in ${schema.enum.join(',')}`);
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) errors.push(`${path}: ${value} < ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) errors.push(`${path}: ${value} > ${schema.maximum}`);
  }
  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) errors.push(`${path}: too short`);
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) errors.push(`${path}: "${value}" !~ /${schema.pattern}/`);
  }
  if (Array.isArray(value) && schema.items) value.forEach((v, i) => walk(schema.items, v, `${path}[${i}]`, errors, root));
  if (typeOf(value) === 'object') {
    for (const k of schema.required || []) if (!(k in value)) errors.push(`${path}: missing "${k}"`);
    const props = schema.properties || {};
    for (const [k, v] of Object.entries(value)) {
      if (props[k]) walk(props[k], v, `${path}.${k}`, errors, root);
      else if (schema.additionalProperties === false) errors.push(`${path}: unexpected "${k}"`);
    }
  }
}

/** validate('patient', obj) -> [] when valid, else a list of error strings */
export function validate(name, value) {
  const schema = loadSchemas()[name];
  if (!schema) throw new Error(`No schema named ${name}`);
  const errors = [];
  walk(schema, value, name, errors, schema);
  return errors;
}

/** Fraction (0..1) of items that pass a schema. Used by every scorecard as a guard metric. */
export function validFraction(name, items) {
  if (!items.length) return 1;
  return items.filter((x) => validate(name, x).length === 0).length / items.length;
}
