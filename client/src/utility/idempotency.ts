/**
 * A fresh key per transfer form: the API remembers it, so pressing "Send"
 * twice or retrying after a timeout can never move the money twice.
 * `crypto.randomUUID` only exists on HTTPS/localhost, hence the fallback.
 */
export function newIdempotencyKey(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
