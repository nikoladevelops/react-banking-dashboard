import mongoose, { Schema, type Types } from "mongoose";
import { AuditAction } from "../enums/audit.enum.js";

/** Append-only record of every privileged (admin) action. */
export interface IAuditLog {
  _id: Types.ObjectId;
  actor: Types.ObjectId;
  actorUsername: string;
  action: AuditAction;
  targetType: "user" | "account" | "transaction";
  targetId: Types.ObjectId;
  details?: Record<string, unknown>;
  createdAt: Date;
}

const auditLogSchema = new Schema<IAuditLog>(
  {
    actor: { type: Schema.Types.ObjectId, ref: "User", required: true },
    actorUsername: { type: String, required: true },
    action: {
      type: String,
      enum: Object.values(AuditAction),
      required: true,
    },
    targetType: {
      type: String,
      enum: ["user", "account", "transaction"],
      required: true,
    },
    targetId: { type: Schema.Types.ObjectId, required: true },
    details: { type: Schema.Types.Mixed },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ targetId: 1, createdAt: -1 });

export default mongoose.model<IAuditLog>("AuditLog", auditLogSchema);
