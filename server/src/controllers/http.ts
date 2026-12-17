import type { Request, RequestHandler, Response } from "express";
import type { ClientInfo } from "../services/tokenService.js";

/** A request whose params / body / query were already parsed by `validate`. */
export type ValidatedRequest<
  P = Record<string, string>,
  B = unknown,
  Q = unknown,
> = Request<P, unknown, B, Q>;

export function clientInfo(req: {
  get(name: string): string | undefined;
  ip?: string | undefined;
}): ClientInfo {
  return { userAgent: req.get("user-agent"), ip: req.ip };
}

/**
 * Adapts a handler that reads validated query params to Express's handler type.
 * The cast is safe only because `validate({ query })` runs first on the route
 * and replaces `req.query` with the parsed value.
 */
export function withValidatedQuery<Q>(
  fn: (
    req: ValidatedRequest<Record<string, string>, unknown, Q>,
    res: Response,
  ) => Promise<void>,
): RequestHandler {
  return fn as unknown as RequestHandler;
}
