// One small way to say what shape a piece of data has, and to check it: the same description gives the check and the type (JSDoc), so the two cannot drift. Pure functions, no
// browser globals (the server and the page both use it). A schema is `{ check(value, path) -> { ok: true, value } | { ok: false, errors } }`; `parse` runs it.
//
// Not a general library: only what the requests of the server and the records of the page need. Unknown fields of an object are an error by default (a misspelt field is a mistake the
// sender wants to hear of), or are dropped with `{ unknown: 'strip' }`; the result holds only the fields the schema names, so nothing else gets through by accident.

/**
 * @template T
 * @typedef {{ ok: true, value: T } | { ok: false, errors: { path: string, message: string }[] }} Result
 */
/**
 * @template T
 * @typedef {{ check: (value: unknown, path?: string) => Result<T>, optional?: boolean }} Schema
 */
/** @template S @typedef {S extends Schema<infer U> ? U : never} Infer */

/** @param {string} path @param {string} message @returns {{ ok: false, errors: { path: string, message: string }[] }} */
const fail = (path, message) => ({ ok: false, errors: [{ path, message }] });
/** The problems of a result that failed (the checker does not narrow `ok` here: the code is not checked with strictNullChecks). @param {Result<any>} result @returns {{ path: string, message: string }[]} */
const failures = (result) => /** @type {any} */ (result).errors || [];
/** @template T @param {T} value @returns {{ ok: true, value: T }} */
const good = (value) => ({ ok: true, value });

/** @param {{ min?: number, max?: number, pattern?: RegExp, trim?: boolean, oneOf?: readonly string[] }} [options] @returns {Schema<string>} */
export function string({ min = 0, max = 100_000, pattern = null, trim = false, oneOf = null } = {}) {
  return {
    check(value, path = '') {
      if (typeof value !== 'string') return fail(path, 'must be a text');
      const text = trim ? value.trim() : value;
      if (text.length < min) return fail(path, min === 1 ? 'must not be empty' : `must be at least ${min} characters`);
      if (text.length > max) return fail(path, `must be at most ${max} characters`);
      if (pattern && !pattern.test(text)) return fail(path, 'is not in the right form');
      if (oneOf && !oneOf.includes(text)) return fail(path, `must be one of ${oneOf.join(', ')}`);
      return good(text);
    }
  };
}

/** @param {{ min?: number, max?: number }} [options] @returns {Schema<number>} */
export function integer({ min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER } = {}) {
  return {
    check(value, path = '') {
      if (typeof value !== 'number' || !Number.isInteger(value)) return fail(path, 'must be a whole number');
      if (value < min || value > max) return fail(path, `must be from ${min} to ${max}`);
      return good(value);
    }
  };
}

/** @returns {Schema<boolean>} */
export function boolean() {
  return { check: (value, path = '') => (typeof value === 'boolean' ? good(value) : fail(path, 'must be true or false')) };
}

/** A value that is exactly one of the given texts. @template {string} T @param {readonly T[]} values @returns {Schema<T>} */
export function literal(...values) {
  return { check: (value, path = '') => (values.includes(/** @type {any} */ (value)) ? good(/** @type {any} */ (value)) : fail(path, `must be one of ${values.join(', ')}`)) };
}

/** A field that may be left out (the key is then not in the result). @template T @param {Schema<T>} schema @returns {Schema<T | undefined>} */
export function optional(schema) {
  return { check: (value, path) => (value === undefined ? good(undefined) : schema.check(value, path)), optional: true };
}

/** @template T @param {Schema<T>} item @param {{ max?: number }} [options] @returns {Schema<T[]>} */
export function array(item, { max = 1000 } = {}) {
  return {
    check(value, path = '') {
      if (!Array.isArray(value)) return fail(path, 'must be a list');
      if (value.length > max) return fail(path, `must have at most ${max} items`);
      /** @type {any[]} */
      const out = [];
      /** @type {{ path: string, message: string }[]} */
      const errors = [];
      value.forEach((entry, index) => {
        const result = item.check(entry, `${path}[${index}]`);
        if (result.ok === true) out.push(result.value);
        else errors.push(...failures(result));
      });
      return errors.length ? { ok: false, errors } : good(out);
    }
  };
}

/**
 * An object with the fields of `shape`. @template {Record<string, Schema<any>>} S
 * @param {S} shape @param {{ unknown?: 'error' | 'strip' }} [options]
 * @returns {Schema<{ [K in keyof S]: Infer<S[K]> }>}
 */
export function object(shape, { unknown = 'error' } = {}) {
  return {
    check(value, path = '') {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return fail(path, 'must be an object');
      const here = (name) => (path ? `${path}.${name}` : name);
      /** @type {Record<string, any>} */
      const out = {};
      /** @type {{ path: string, message: string }[]} */
      const errors = [];
      for (const [name, schema] of Object.entries(shape)) {
        const given = Object.hasOwn(value, name) ? value[name] : undefined;
        const result = schema.check(given, here(name));
        if (result.ok !== true) errors.push(...(given === undefined && !schema.optional ? [{ path: here(name), message: 'is needed' }] : failures(result)));
        else if (result.value !== undefined) out[name] = result.value;
      }
      if (unknown === 'error') for (const name of Object.keys(value)) if (!Object.hasOwn(shape, name)) errors.push({ path: here(name), message: 'is not a known field' });
      return errors.length ? { ok: false, errors } : good(/** @type {any} */ (out));
    }
  };
}

/** Any value for which `test` says yes; `message` says what was wanted. @param {(value: any) => boolean} test @param {string} message @returns {Schema<any>} */
export function custom(test, message) {
  return { check: (value, path = '') => (test(value) ? good(value) : fail(path, message)) };
}

/** A list with at least `min` and at most `max` items (`perItem`: the bad ones are named one by one), said with one message (the way a request names it: "a list of 1 to 20 file ids"). @template T @param {Schema<T>} item @param {{ min?: number, max?: number, message?: string, perItem?: boolean }} options @returns {Schema<T[]>} */
export function listOf(item, { min = 0, max = 1000, message = `must be a list of ${min} to ${max} items`, perItem = false } = {}) {
  return {
    check(value, path = '') {
      if (!Array.isArray(value) || value.length < min || value.length > max) return fail(path, message);
      // `perItem`: a bad item is named by its own place (`parts[2]`) and its own message; otherwise the list is the one that is wrong.
      /** @type {{ path: string, message: string }[]} */
      const errors = [];
      value.forEach((entry, index) => {
        const result = item.check(entry, perItem ? `${path}[${index}]` : path);
        if (result.ok !== true && (perItem || errors.length === 0)) errors.push(...(perItem ? failures(result) : [{ path, message }]));
      });
      return errors.length ? { ok: false, errors } : good(value);
    }
  };
}

/** Runs a schema at `path` for code that collects its problems with `fail(path, message)`; gives the value, or null when there were problems. @template T @param {Schema<T>} schema @param {unknown} value @param {string} path @param {(path: string, message: string) => void} report @returns {T | null} */
export function reportTo(schema, value, path, report) {
  const result = schema.check(value, path);
  if (result.ok === true) return result.value;
  for (const error of failures(result)) report(error.path, error.message);
  return null;
}

/** @template T @param {Schema<T>} schema @param {unknown} value @returns {Result<T>} */
export function parse(schema, value) {
  return schema.check(value, '');
}
