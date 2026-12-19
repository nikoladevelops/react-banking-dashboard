import type { ClientSession, QueryFilter, Types } from "mongoose";
import User, { type IUser } from "../models/User.js";
import type { Role } from "../enums/role.enum.js";
import type { Pagination } from "../validation/common.js";

export type NewUser = Pick<
  IUser,
  | "username"
  | "password"
  | "role"
  | "egnEncrypted"
  | "egnHash"
  | "egnLast4"
  | "fullNameCyrillic"
  | "fullNameLatin"
  | "email"
  | "phone"
  | "address"
> &
  Partial<Pick<IUser, "identityDocEncrypted" | "identityDocLast4">>;

export type UserUpdate = Partial<
  Omit<
    NewUser,
    "password" | "role" | "identityDocEncrypted" | "identityDocLast4"
  > & {
    /** null removes the field. */
    identityDocEncrypted: string | null;
    identityDocLast4: string | null;
  }
>;

export interface UserFilters {
  username?: RegExp;
  email?: RegExp;
  fullName?: RegExp;
  egnHash?: string;
  role?: Role;
  isBlocked?: boolean;
}

class UserRepository {
  async findById(
    id: string | Types.ObjectId,
    session?: ClientSession,
  ): Promise<IUser | null> {
    return User.findById(id)
      .session(session ?? null)
      .lean<IUser>();
  }

  async findByIdWithPassword(id: string | Types.ObjectId) {
    return User.findById(id).select("+password");
  }

  async findByUsername(username: string): Promise<IUser | null> {
    return User.findOne({ username }).lean<IUser>();
  }

  async findByUsernameWithPassword(username: string) {
    return User.findOne({ username }).select("+password");
  }

  async findByEmail(email: string): Promise<IUser | null> {
    return User.findOne({ email: email.toLowerCase() }).lean<IUser>();
  }

  async findByEgnHash(egnHash: string): Promise<IUser | null> {
    return User.findOne({ egnHash }).lean<IUser>();
  }

  async search(
    filters: UserFilters,
    page: Pagination,
  ): Promise<{ items: IUser[]; total: number }> {
    const query: QueryFilter<IUser> = {};
    if (filters.username) query.username = filters.username;
    if (filters.email) query.email = filters.email;
    if (filters.fullName) {
      query.$or = [
        { fullNameLatin: filters.fullName },
        { fullNameCyrillic: filters.fullName },
      ];
    }
    if (filters.egnHash) query.egnHash = filters.egnHash;
    if (filters.role) query.role = filters.role;
    if (filters.isBlocked !== undefined) query.isBlocked = filters.isBlocked;

    const [items, total] = await Promise.all([
      User.find(query)
        .sort({ createdAt: -1, _id: -1 })
        .skip(page.offset)
        .limit(page.limit)
        .lean<IUser[]>(),
      User.countDocuments(query),
    ]);
    return { items, total };
  }

  async create(data: NewUser, session?: ClientSession): Promise<IUser> {
    const user = await new User(data).save({ session: session ?? null });
    return user.toObject();
  }

  async update(
    id: string,
    data: UserUpdate,
    session?: ClientSession,
  ): Promise<IUser | null> {
    const $set: Record<string, unknown> = {};
    const $unset: Record<string, 1> = {};
    for (const [key, value] of Object.entries(data)) {
      if (value === null) $unset[key] = 1;
      else if (value !== undefined) $set[key] = value;
    }
    return User.findByIdAndUpdate(
      id,
      { $set, ...(Object.keys($unset).length ? { $unset } : {}) },
      {
        returnDocument: "after",
        runValidators: true,
        session: session ?? null,
      },
    ).lean<IUser>();
  }

  async delete(id: string, session: ClientSession): Promise<IUser | null> {
    return User.findByIdAndDelete(id, { session }).lean<IUser>();
  }

  /**
   * Writes to the user document inside an account-opening transaction (see
   * IUser.accountsRevision). Null if the user no longer exists.
   */
  async lockForAccountChange(
    id: string | Types.ObjectId,
    session: ClientSession,
  ): Promise<IUser | null> {
    return User.findByIdAndUpdate(
      id,
      { $inc: { accountsRevision: 1 } },
      { returnDocument: "after", session },
    ).lean<IUser>();
  }

  /** Atomic: returns null if the user was already in the requested state. */
  async setBlocked(
    id: Types.ObjectId,
    isBlocked: boolean,
    session: ClientSession,
  ): Promise<IUser | null> {
    return User.findOneAndUpdate(
      { _id: id, isBlocked: !isBlocked },
      // A block also invalidates every access token issued so far.
      isBlocked
        ? { $set: { isBlocked }, $inc: { sessionVersion: 1 } }
        : { $set: { isBlocked } },
      { returnDocument: "after", session },
    ).lean<IUser>();
  }

  /**
   * Claims one password check, atomically; null while the account is locked.
   *
   * The claim that uses up the last allowed attempt locks the account in the
   * same update, before its password is even checked (a right password then
   * unlocks it), and the first claim after a lock expires counts from zero
   * again. One write and no follow-up: a crash or a failed request at any
   * moment cannot leave "attempts used up, but never locked", which no lock
   * expiry would ever clear.
   */
  async reserveLoginAttempt(
    id: Types.ObjectId,
    maxAttempts: number,
    lockoutMs: number,
  ): Promise<IUser | null> {
    const now = new Date();
    const lockExpired = {
      $and: [
        { $eq: [{ $type: "$lockUntil" }, "date"] },
        { $lte: ["$lockUntil", now] },
      ],
    };
    return User.findOneAndUpdate(
      { _id: id, $or: [{ lockUntil: null }, { lockUntil: { $lte: now } }] },
      [
        {
          $set: {
            failedLoginAttempts: {
              $add: [
                {
                  $cond: [
                    lockExpired,
                    0,
                    { $ifNull: ["$failedLoginAttempts", 0] },
                  ],
                },
                1,
              ],
            },
          },
        },
        {
          $set: {
            lockUntil: {
              $cond: [
                { $gte: ["$failedLoginAttempts", maxAttempts] },
                new Date(now.getTime() + lockoutMs),
                "$$REMOVE",
              ],
            },
          },
        },
      ],
      { returnDocument: "after", updatePipeline: true },
    ).lean<IUser>();
  }

  /** Sets the password and ends every session; returns the new session version. */
  async setPassword(
    id: Types.ObjectId,
    passwordHash: string,
    session: ClientSession,
  ): Promise<number> {
    const updated = await User.findOneAndUpdate(
      { _id: id },
      {
        $set: { password: passwordHash, passwordChangedAt: new Date() },
        $inc: { sessionVersion: 1 },
      },
      { returnDocument: "after", projection: { sessionVersion: 1 }, session },
    ).lean<Pick<IUser, "sessionVersion">>();
    return updated?.sessionVersion ?? 0;
  }

  async clearLoginFailures(id: Types.ObjectId): Promise<void> {
    await User.updateOne(
      { _id: id },
      { $set: { failedLoginAttempts: 0 }, $unset: { lockUntil: 1 } },
    );
  }

  async count(filter: QueryFilter<IUser> = {}): Promise<number> {
    return User.countDocuments(filter);
  }
}

export default new UserRepository();
