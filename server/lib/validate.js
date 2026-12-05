// Minimal request-body validation. Deliberately dependency-free — the whole
// API surface is five routes wide, and a schema library would be a larger
// install than the rules it replaces.
//
// Every validator throws ValidationError, which server.js maps to HTTP 400
// with the offending field name, so routes can read as straight-line code.

class ValidationError extends Error {
  constructor(message, field) {
    super(message)
    this.name = 'ValidationError'
    this.status = 400
    this.field = field
  }
}

function fail(field, message) {
  throw new ValidationError(message, field)
}

function missing(value) {
  return value === undefined || value === null || value === ''
}

/** Trimmed, length-checked string. Returns undefined for absent optionals. */
function string(value, field, { min = 1, max = 255, required = true } = {}) {
  if (missing(value)) {
    if (required) fail(field, `${field} is required`)
    return undefined
  }
  if (typeof value !== 'string') fail(field, `${field} must be text`)
  const trimmed = value.trim()
  if (trimmed.length < min) fail(field, `${field} must be at least ${min} character${min === 1 ? '' : 's'}`)
  if (trimmed.length > max) fail(field, `${field} must be at most ${max} characters`)
  return trimmed
}

/** Whole number within range. Accepts numeric strings from form inputs. */
function integer(value, field, { min = 0, max = Number.MAX_SAFE_INTEGER, required = true, fallback } = {}) {
  if (missing(value)) {
    if (required) fail(field, `${field} is required`)
    return fallback
  }
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) fail(field, `${field} must be a number`)
  if (!Number.isInteger(n)) fail(field, `${field} must be a whole number`)
  if (n < min) fail(field, `${field} must be at least ${min}`)
  if (n > max) fail(field, `${field} must be at most ${max}`)
  return n
}

function boolean(value, field, { required = true, fallback } = {}) {
  if (value === undefined || value === null) {
    if (required) fail(field, `${field} is required`)
    return fallback
  }
  if (typeof value === 'boolean') return value
  if (value === 'true') return true
  if (value === 'false') return false
  fail(field, `${field} must be true or false`)
}

/** Value restricted to a closed set — see lib/constants.js. */
function oneOf(value, field, allowed, { required = true, fallback } = {}) {
  if (missing(value)) {
    if (required) fail(field, `${field} is required`)
    return fallback
  }
  if (!allowed.includes(value)) fail(field, `${field} must be one of: ${allowed.join(', ')}`)
  return value
}

function array(value, field, { min = 1, max = 200 } = {}) {
  if (!Array.isArray(value)) fail(field, `${field} must be a list`)
  if (value.length < min) fail(field, `${field} must contain at least ${min} item${min === 1 ? '' : 's'}`)
  if (value.length > max) fail(field, `${field} must contain at most ${max} items`)
  return value
}

/**
 * Thai mobile/landline numbers, stored as digits with optional +, spaces and
 * dashes stripped so lookup by phone is an exact match on a canonical form.
 */
function phone(value, field, { required = true } = {}) {
  const raw = string(value, field, { min: 1, max: 20, required })
  if (raw === undefined) return undefined
  const digits = raw.replace(/[\s-()]/g, '')
  if (!/^\+?\d{8,15}$/.test(digits)) fail(field, 'Phone must be 8–15 digits')
  return digits
}

function email(value, field, { required = false } = {}) {
  const raw = string(value, field, { min: 3, max: 100, required })
  if (raw === undefined) return undefined
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) fail(field, 'Email is not a valid address')
  return raw
}

/** A single emoji (or short glyph) — the menu card icon. */
function emoji(value, field, { fallback = '☕' } = {}) {
  if (missing(value)) return fallback
  const raw = string(value, field, { min: 1, max: 10 })
  return raw
}

module.exports = {
  ValidationError, fail,
  string, integer, boolean, oneOf, array, phone, email, emoji,
}
