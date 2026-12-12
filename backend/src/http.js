// HTTP helpers: response envelopes, error mapping and input validation.
// Success: { data, meta: { requestId } }. Error: { error: { code, message, fieldErrors? }, requestId }.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class ApiError extends Error {
  constructor(status, code, message, fieldErrors) {
    super(message);
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

/** Maps PostgreSQL errors raised by PlayGo RPCs onto HTTP errors. Unknown errors become 500 without detail. */
export function toApiError(err) {
  if (err instanceof ApiError) return err;
  switch (err?.code) {
    case '42501': return new ApiError(403, 'forbidden', err.message || 'not allowed');
    case '22023': return new ApiError(422, 'rule_violation', err.message || 'request breaks a platform rule');
    case '23505': return new ApiError(409, 'conflict', 'already exists or conflicting request');
    case '23503': return new ApiError(422, 'rule_violation', 'referenced record does not exist');
    case '22P02': return new ApiError(400, 'invalid_input', 'malformed identifier');
    case '55000': return new ApiError(409, 'conflict', 'record is immutable');
    default: return new ApiError(500, 'internal', 'internal error');
  }
}

export function sendData(res, status, data, requestId, meta = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'X-Request-Id': requestId });
  res.end(JSON.stringify({ data: data ?? null, meta: { requestId, ...meta } }));
}

export function sendError(res, err, requestId) {
  res.writeHead(err.status, { 'Content-Type': 'application/json; charset=utf-8', 'X-Request-Id': requestId });
  const body = { error: { code: err.code, message: err.message }, requestId };
  if (err.fieldErrors) body.error.fieldErrors = err.fieldErrors;
  res.end(JSON.stringify(body));
}

/** Reads a raw request body (audio uploads), capped at `limit` bytes. */
export function readRaw(req, limit = 50 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new ApiError(413, 'payload_too_large', 'file is too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

export function readJson(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new ApiError(413, 'payload_too_large', 'request body is too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return reject(new ApiError(400, 'invalid_input', 'body must be a JSON object'));
        }
        resolve(parsed);
      } catch {
        reject(new ApiError(400, 'invalid_input', 'body is not valid JSON'));
      }
    });
    req.on('error', reject);
  });
}

/** Collects field errors, then throws once with all of them. */
export class Validator {
  constructor(body = {}) {
    this.body = body;
    this.errors = {};
  }
  fail(name, message) {
    this.errors[name] = message;
  }
  str(name, { max = 200, min = 1, optional = false, pattern } = {}) {
    const v = this.body[name];
    if (v === undefined || v === null || v === '') {
      if (!optional) this.fail(name, 'required');
      return null;
    }
    if (typeof v !== 'string') {
      this.fail(name, 'must be a string');
      return null;
    }
    const t = v.trim();
    if (t.length < min || t.length > max) {
      this.fail(name, `must be ${min}-${max} characters`);
      return null;
    }
    if (pattern && !pattern.test(t)) {
      this.fail(name, 'has an invalid format');
      return null;
    }
    return t;
  }
  int(name, { min = 0, max = Number.MAX_SAFE_INTEGER, optional = false } = {}) {
    const v = this.body[name];
    if (v === undefined || v === null) {
      if (!optional) this.fail(name, 'required');
      return null;
    }
    if (!Number.isInteger(v) || v < min || v > max) {
      this.fail(name, `must be an integer ${min}-${max}`);
      return null;
    }
    return v;
  }
  oneOf(name, options, { optional = false } = {}) {
    const v = this.body[name];
    if (v === undefined || v === null) {
      if (!optional) this.fail(name, 'required');
      return null;
    }
    if (!options.includes(v)) {
      this.fail(name, `must be one of ${options.join(', ')}`);
      return null;
    }
    return v;
  }
  done() {
    if (Object.keys(this.errors).length) {
      throw new ApiError(400, 'invalid_input', 'some fields are invalid', this.errors);
    }
  }
}

export const isUuid = (v) => typeof v === 'string' && UUID_RE.test(v);
export function requireUuid(v, name = 'id') {
  if (!isUuid(v)) throw new ApiError(400, 'invalid_input', `${name} must be a UUID`);
  return v;
}
