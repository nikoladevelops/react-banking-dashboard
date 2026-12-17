import { rateLimit } from "express-rate-limit";
import { ErrorKeys } from "../constants/errorKeys.js";
import { errorResponse } from "../utils/response.js";

const FIFTEEN_MINUTES = 15 * 60 * 1000;

export interface RateLimitOptions {
  /** Requests per IP per 15 minutes on login / register / refresh. */
  authMax: number;
  /** Requests per IP per minute on the rest of the API. */
  apiMax: number;
}

export function createAuthLimiter(max: number) {
  return rateLimit({
    windowMs: FIFTEEN_MINUTES,
    limit: max,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    // Successful logins do not count, so a user who types their password right
    // is never slowed down by someone else guessing from the same network.
    skipSuccessfulRequests: true,
    handler: (_req, res) => {
      res.status(429).json(errorResponse(ErrorKeys.auth.tooManyAttempts));
    },
  });
}

export function createApiLimiter(max: number) {
  return rateLimit({
    windowMs: 60 * 1000,
    limit: max,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json(errorResponse(ErrorKeys.server.tooManyRequests));
    },
  });
}
