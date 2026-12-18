import type { Request, RequestHandler, Response } from "express";
import { toValidationError } from "../middleware/validate.js";
import type { MoneyMovementResult } from "../services/idempotency.js";
import type { ClientInfo } from "../services/tokenService.js";
import { successResponse } from "../utils/response.js";
import { idempotencyKeySchema } from "../validation/transaction.schemas.js";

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

/** The optional `Idempotency-Key` header, validated. */
export function idempotencyKeyOf(req: {
  get(name: string): string | undefined;
}): string | undefined {
  const key = idempotencyKeySchema.safeParse(req.get("idempotency-key"));
  if (!key.success) throw toValidationError(key.error);
  return key.data;
}

/**
 * 201 for a new transfer or deposit; 200 plus `Idempotent-Replayed: true` when
 * the request repeated one that had already succeeded.
 */
export function sendMoneyMovement<T>(
  res: Response,
  { transaction, replayed }: MoneyMovementResult,
  toResponse: (tx: MoneyMovementResult["transaction"]) => T,
): void {
  if (replayed) res.set("Idempotent-Replayed", "true");
  res
    .status(replayed ? 200 : 201)
    .json(successResponse(toResponse(transaction)));
}
