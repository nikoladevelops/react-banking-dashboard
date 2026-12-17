import type { ClientSession } from "mongoose";
import AuditLog, { type IAuditLog } from "../models/AuditLog.js";
import type { Pagination } from "../validation/common.js";

class AuditLogRepository {
  async create(
    entry: Omit<IAuditLog, "_id" | "createdAt">,
    session?: ClientSession,
  ): Promise<void> {
    await AuditLog.create([entry], session ? { session } : {});
  }

  async list(page: Pagination): Promise<{ items: IAuditLog[]; total: number }> {
    const [items, total] = await Promise.all([
      AuditLog.find()
        .sort({ createdAt: -1, _id: -1 })
        .skip(page.offset)
        .limit(page.limit)
        .lean<IAuditLog[]>(),
      AuditLog.countDocuments(),
    ]);
    return { items, total };
  }
}

export default new AuditLogRepository();
