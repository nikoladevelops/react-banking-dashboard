import type { RequestHandler } from "express";
import type { z } from "zod";
import {
  ErrorKeys,
  isErrorKey,
  type ErrorKey,
} from "../constants/errorKeys.js";
import { BadRequestError, type ErrorDetail } from "../utils/errors.js";

type Schemas = {
  body?: z.ZodType;
  query?: z.ZodType;
  params?: z.ZodType;
};

export function issueToErrorKey(issue: z.core.$ZodIssue): ErrorKey {
  if (issue.code === "unrecognized_keys")
    return ErrorKeys.validation.unknownField;
  return isErrorKey(issue.message)
    ? issue.message
    : ErrorKeys.validation.invalidData;
}

export function toValidationError(error: z.ZodError): BadRequestError {
  const details: ErrorDetail[] = error.issues.map((issue) => ({
    path:
      issue.code === "unrecognized_keys"
        ? issue.keys.join(",")
        : issue.path.join("."),
    errorKey: issueToErrorKey(issue),
  }));
  const first = error.issues[0];
  return new BadRequestError(
    "Validation failed",
    first ? issueToErrorKey(first) : ErrorKeys.validation.invalidData,
    details,
  );
}

/**
 * Parses params, query and body with zod and replaces them with the parsed
 * output, so controllers only ever see validated, typed and stripped data.
 */
export const validate =
  (schemas: Schemas): RequestHandler =>
  (req, _res, next) => {
    for (const part of ["params", "query", "body"] as const) {
      const schema = schemas[part];
      if (!schema) continue;

      const result = schema.safeParse(req[part] ?? {});
      if (!result.success) throw toValidationError(result.error);

      if (part === "body") {
        req.body = result.data;
      } else {
        // Express 5 exposes req.query through a getter: shadow it with the parsed value.
        Object.defineProperty(req, part, {
          value: result.data,
          writable: true,
          enumerable: true,
          configurable: true,
        });
      }
    }
    next();
  };
