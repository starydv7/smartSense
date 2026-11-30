export const REDACTED = '[REDACTED]';

const sensitiveKeyPattern =
  /pass(word|phrase|code)?|secret|token|auth|cookie|session|credential|api[-_]?key|private[-_]?key|otp|^pin$/i;

const maxDepth = 6;

/** True when a property name suggests the value is sensitive. */
export function isSensitiveKey(key: string): boolean {
  return sensitiveKeyPattern.test(key);
}

/**
 * Returns a copy of `value` that is safe to log: values under sensitive keys are
 * replaced with `[REDACTED]`, errors are reduced to name/message/code, functions
 * are dropped, and cycles or deep nesting are truncated.
 *
 * Redaction is key-based. It cannot detect secrets embedded in free text, so
 * never interpolate sensitive values into log messages.
 */
export function redactSensitive(value: unknown): unknown {
  return redact(value, 0, new WeakSet());
}

function redact(value: unknown, depth: number, seen: WeakSet<object>): unknown {
  if (value === null || typeof value !== 'object') {
    return typeof value === 'function' ? undefined : value;
  }
  if (seen.has(value)) {
    return '[Circular]';
  }
  if (depth >= maxDepth) {
    return '[Truncated]';
  }
  seen.add(value);

  if (value instanceof Error) {
    const code = (value as { code?: unknown }).code;
    return typeof code === 'string'
      ? { name: value.name, message: value.message, code }
      : { name: value.name, message: value.message };
  }
  if (Array.isArray(value)) {
    return value.map((item) => redact(item, depth + 1, seen));
  }
  if (value instanceof Date) {
    return value.toISOString();
  }

  const result: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === 'function') continue;
    result[key] = isSensitiveKey(key) ? REDACTED : redact(entry, depth + 1, seen);
  }
  return result;
}
