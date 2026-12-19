import type { RequestHandler } from "express";
import { ErrorKeys } from "../constants/errorKeys.js";
import { ForbiddenError } from "../utils/errors.js";

/** Methods that change nothing, so forging one gains an attacker nothing. */
const READ_ONLY_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Cross-site request forgery, second line of defence.
 *
 * SameSite=strict cookies already keep requests from other sites signed out.
 * This also covers the cases they do not: a page on a sibling subdomain (same
 * site, different origin) and deployments that must use SameSite=None. Without
 * it, a hidden form on such a page could make a signed-in admin approve a
 * transfer: the approve endpoint takes no body, so the JSON-only parser would
 * not stop it.
 *
 * Browsers send an Origin header with every POST, PUT, PATCH and DELETE, so a
 * request that changes something, sent from a page we do not serve, is refused
 * before any route runs. "null" (sandboxed frames, file:// pages) is refused
 * too. Requests with no Origin at all come from non-browser clients (curl,
 * Bruno, the tests); they hold no victim's cookies, so they pass.
 */
export function requireTrustedOrigin(
  trustedOrigins: readonly string[],
): RequestHandler {
  return (req, _res, next) => {
    const origin = req.get("origin");
    if (
      READ_ONLY_METHODS.has(req.method) ||
      origin === undefined ||
      trustedOrigins.includes(origin)
    ) {
      next();
      return;
    }
    next(
      new ForbiddenError(
        "Request from an untrusted origin",
        ErrorKeys.auth.untrustedOrigin,
      ),
    );
  };
}
