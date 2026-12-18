import type { ErrorRequestHandler, RequestHandler } from "express";
import mongoose from "mongoose";
import { ErrorKeys, type ErrorKey } from "../constants/errorKeys.js";
import {
  duplicateKeyField,
  isDocumentValidationError,
  isDuplicateKeyError,
  isTransientTransactionError,
} from "../utils/db.js";
import { AppError } from "../utils/errors.js";
import { errorResponse } from "../utils/response.js";

const DUPLICATE_FIELD_KEYS: Record<string, ErrorKey> = {
  username: ErrorKeys.auth.usernameAlreadyTaken,
  email: ErrorKeys.users.emailAlreadyTaken,
  egnHash: ErrorKeys.users.egnAlreadyTaken,
};

function isDatabaseUnreachable(err: unknown): boolean {
  return (
    err instanceof mongoose.mongo.MongoNetworkError ||
    err instanceof mongoose.mongo.MongoServerSelectionError ||
    err instanceof mongoose.Error.MongooseServerSelectionError ||
    // Mongoose queues queries while disconnected, then gives up with this.
    (err instanceof mongoose.Error && /buffering timed out/.test(err.message))
  );
}

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json(errorResponse(ErrorKeys.server.routeNotFound));
};

export const errorHandler: ErrorRequestHandler = (
  err: unknown,
  req,
  res,
  _next,
) => {
  if (err instanceof AppError) {
    if (err.statusCode === 503) res.set("Retry-After", "1");
    res
      .status(err.statusCode)
      .json(
        errorResponse(
          err.errorKey,
          err.details ? { details: err.details } : {},
        ),
      );
    return;
  }

  // Errors raised by express.json() before our code runs.
  const bodyParserType =
    typeof err === "object" && err !== null && "type" in err
      ? err.type
      : undefined;
  if (bodyParserType === "entity.parse.failed") {
    res.status(400).json(errorResponse(ErrorKeys.validation.invalidJson));
    return;
  }
  if (bodyParserType === "entity.too.large") {
    res.status(413).json(errorResponse(ErrorKeys.validation.payloadTooLarge));
    return;
  }

  if (err instanceof mongoose.Error.CastError) {
    res.status(400).json(errorResponse(ErrorKeys.validation.invalidId));
    return;
  }

  // A unique index caught a race that the service-level checks could not.
  if (isDuplicateKeyError(err)) {
    const field = duplicateKeyField(err);
    const key =
      (field && DUPLICATE_FIELD_KEYS[field]) ??
      ErrorKeys.validation.duplicateValue;
    res.status(409).json(errorResponse(key));
    return;
  }

  // Write conflicts that outlasted the driver's retries, or a primary election
  // mid-request: nothing was committed, so retrying (with the same
  // Idempotency-Key) is safe.
  if (isTransientTransactionError(err)) {
    req.log?.warn({ err }, "Transaction could not complete, client may retry");
    res.set("Retry-After", "1");
    res.status(503).json(errorResponse(ErrorKeys.server.busy));
    return;
  }
  if (isDatabaseUnreachable(err)) {
    req.log?.error({ err }, "Database unavailable");
    res.set("Retry-After", "5");
    res.status(503).json(errorResponse(ErrorKeys.server.databaseUnavailable));
    return;
  }

  if (isDocumentValidationError(err)) {
    // A collection validator (config/dbGuards.ts) stopped a write that would
    // have broken a money invariant: a bug, caught by the last line of defence.
    req.log?.error(
      { err, errInfo: (err as { errInfo?: unknown }).errInfo },
      "Database refused a write that breaks an invariant",
    );
  } else {
    req.log?.error({ err }, "Unhandled error");
  }
  res.status(500).json(
    errorResponse(ErrorKeys.server.internalServerError, {
      requestId: String(req.id ?? ""),
    }),
  );
};
