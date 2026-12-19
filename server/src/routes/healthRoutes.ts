import { Router } from "express";
import { isDbReady } from "../config/db.js";
import { successResponse, errorResponse } from "../utils/response.js";
import { ErrorKeys } from "../constants/errorKeys.js";
import { env } from "../config/env.js";
import { OPENABLE_CURRENCIES } from "../enums/currency.enum.js";

const router = Router();

/** Liveness: the process is up. */
router.get("/health", (_req, res) => {
  res.status(200).json(successResponse({ status: "ok" }));
});

/** Readiness: the process can serve traffic (database connected). */
router.get("/ready", (_req, res) => {
  if (!isDbReady()) {
    res.status(503).json(errorResponse(ErrorKeys.server.internalServerError));
    return;
  }
  res.status(200).json(successResponse({ status: "ready" }));
});

/** Public settings the web client needs to explain the rules before a request fails. */
router.get("/config", (_req, res) => {
  const config = env();
  res.status(200).json(
    successResponse({
      largeTransferThresholdCents: config.LARGE_TRANSFER_THRESHOLD_CENTS,
      maxAccountsPerUser: config.MAX_ACCOUNTS_PER_USER,
      currencies: OPENABLE_CURRENCIES,
    }),
  );
});

export default router;
