/** Escapes user input so it can be embedded in a RegExp as a literal string. */
export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Case-insensitive "starts with" filter that is safe against ReDoS. */
export function prefixRegex(value: string): RegExp {
  return new RegExp(`^${escapeRegExp(value.trim())}`, "i");
}
