import { Types, type ClientSession } from "mongoose";
import type { AuditAction } from "../enums/audit.enum.js";
import type { IAuditLog } from "../models/AuditLog.js";
import auditLogRepository from "../repositories/auditLogRepository.js";
import type { UserContext } from "../types/userContext.js";
import type { Pagination } from "../validation/common.js";

/**
 * Records an admin action. Pass the session when the action itself runs in a
 * transaction, so the action and its audit entry commit (or fail) together.
 */
export async function record(
  actor: UserContext,
  action: AuditAction,
  targetType: IAuditLog["targetType"],
  targetId: Types.ObjectId,
  details?: Record<string, unknown>,
  session?: ClientSession,
): Promise<void> {
  await auditLogRepository.create(
    {
      actor: new Types.ObjectId(actor.id),
      actorUsername: actor.username,
      action,
      targetType,
      targetId,
      ...(details ? { details } : {}),
    },
    session,
  );
}

export function list(page: Pagination) {
  return auditLogRepository.list(page);
}
