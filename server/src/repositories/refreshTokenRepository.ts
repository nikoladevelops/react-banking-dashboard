import type { ClientSession, Types } from "mongoose";
import RefreshToken, { type IRefreshToken } from "../models/RefreshToken.js";

class RefreshTokenRepository {
  async create(
    data: Omit<IRefreshToken, "_id" | "createdAt" | "updatedAt">,
  ): Promise<void> {
    await RefreshToken.create(data);
  }

  async findByHash(tokenHash: string): Promise<IRefreshToken | null> {
    return RefreshToken.findOne({ tokenHash }).lean<IRefreshToken>();
  }

  /** Atomically marks an active token as used. Null if it was already revoked. */
  async revokeIfActive(
    tokenHash: string,
    replacedByHash?: string,
  ): Promise<IRefreshToken | null> {
    return RefreshToken.findOneAndUpdate(
      { tokenHash, revokedAt: { $exists: false } },
      {
        $set: {
          revokedAt: new Date(),
          ...(replacedByHash ? { replacedByHash } : {}),
        },
      },
      { returnDocument: "after" },
    ).lean<IRefreshToken>();
  }

  async revokeFamily(familyId: string): Promise<void> {
    await RefreshToken.updateMany(
      { familyId, revokedAt: { $exists: false } },
      { $set: { revokedAt: new Date() } },
    );
  }

  async revokeAllForUser(
    user: Types.ObjectId | string,
    session?: ClientSession,
  ): Promise<void> {
    await RefreshToken.updateMany(
      { user, revokedAt: { $exists: false } },
      { $set: { revokedAt: new Date() } },
      session ? { session } : {},
    );
  }

  async deleteAllForUser(
    user: Types.ObjectId | string,
    session: ClientSession,
  ): Promise<void> {
    await RefreshToken.deleteMany({ user }, { session });
  }
}

export default new RefreshTokenRepository();
