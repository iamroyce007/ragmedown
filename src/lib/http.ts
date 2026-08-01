/**
 * Request-body helpers.
 *
 * Every route handler was doing `const body = await request.json()` and then
 * casting fields with `as string | undefined`. Both halves are unsafe: the
 * parse throws on a malformed body (surfacing as a 500 rather than the client
 * error it is), and the cast is a lie the compiler cannot check — a JSON
 * number reaching `.trim()` is a TypeError, also a 500.
 */

/** Parsed object, or null when the body is not a JSON object. */
export async function readJsonObject(
  request: Request
): Promise<Record<string, unknown> | null> {
  let parsed: unknown;
  try {
    parsed = await request.json();
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return null;
  }
  return parsed as Record<string, unknown>;
}

/**
 * A trimmed string field, or undefined when absent/blank/not a string.
 * Non-strings are treated as absent rather than coerced: silently storing
 * "123" for `name: 123` hides a client bug.
 */
export function optionalString(
  body: Record<string, unknown>,
  key: string
): string | undefined {
  const value = body[key];
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}
