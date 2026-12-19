import { pino, type SerializedRequest } from "pino";
import { env } from "./env.js";

export const logger = pino({
  level: env().logLevel,
  redact: {
    paths: [
      "req.headers.cookie",
      "req.headers.authorization",
      'res.headers["set-cookie"]',
      "*.password",
      "*.egn",
    ],
    remove: true,
  },
});

/**
 * Query parameters that can carry personal data: an admin searching users by
 * EGN, email or name. The access log keeps that a search happened, not for whom.
 */
const SENSITIVE_QUERY_PARAMS = ["egn", "email", "fullName"];

export function redactUrl(url: string): string {
  const start = url.indexOf("?");
  if (start === -1) return url;
  const params = new URLSearchParams(url.slice(start + 1));
  const sensitive = SENSITIVE_QUERY_PARAMS.filter((name) => params.has(name));
  if (sensitive.length === 0) return url;
  for (const name of sensitive) params.set(name, "redacted");
  return `${url.slice(0, start)}?${params.toString()}`;
}

/**
 * The standard request serializer, with personal data masked in the URL.
 * Its `query` field repeats the query string unmasked, so it is left out.
 */
export function serializeRequest(req: SerializedRequest) {
  const { query: _query, ...rest } = req;
  return { ...rest, url: redactUrl(req.url) };
}
