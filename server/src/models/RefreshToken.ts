import mongoose, { Schema, type Types } from "mongoose";

/**
 * Refresh tokens are opaque random strings; only their SHA-256 hash is stored.
 * Each login starts a "family". Every refresh rotates the token (old one
 * revoked, new one issued in the same family). If a revoked token is ever
 * presented again, someone is replaying a stolen token, so the whole family
 * is revoked.
 */
export interface IRefreshToken {
  _id: Types.ObjectId;
  user: Types.ObjectId;
  tokenHash: string;
  familyId: string;
  expiresAt: Date;
  revokedAt?: Date;
  replacedByHash?: string;
  /**
   * The user's session version when this token was issued. A token from an
   * older version is refused: this catches one stored by a refresh that ran
   * at the same moment as a block or password change. Missing counts as 0.
   */
  sessionVersion?: number;
  userAgent?: string;
  ip?: string;
  createdAt: Date;
  updatedAt: Date;
}

const refreshTokenSchema = new Schema<IRefreshToken>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    tokenHash: { type: String, required: true, unique: true },
    familyId: { type: String, required: true, index: true },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date },
    replacedByHash: { type: String },
    sessionVersion: { type: Number, default: 0 },
    userAgent: { type: String, maxlength: 300 },
    ip: { type: String, maxlength: 64 },
  },
  { timestamps: true },
);

// MongoDB deletes expired tokens on its own.
refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model<IRefreshToken>(
  "RefreshToken",
  refreshTokenSchema,
);
