import { Router } from "express";
import { isDbReady } from "../config/db.js";
import { successResponse, errorResponse } from "../utils/response.js";
import { ErrorKeys } from "../constants/errorKeys.js";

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

export default router;
