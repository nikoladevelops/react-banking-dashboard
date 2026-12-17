import type { IAuditLog } from "../models/AuditLog.js";

export function toAuditLogResponse(entry: IAuditLog) {
  return {
    id: entry._id.toString(),
    actor: entry.actor.toString(),
    actorUsername: entry.actorUsername,
    action: entry.action,
    targetType: entry.targetType,
    targetId: entry.targetId.toString(),
    details: entry.details ?? {},
    createdAt: entry.createdAt,
  };
}
