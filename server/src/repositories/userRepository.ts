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
  async findById(id: string | Types.ObjectId): Promise<IUser | null> {
    return User.findById(id).lean<IUser>();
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

  async create(data: NewUser): Promise<IUser> {
    const user = await new User(data).save();
    return user.toObject();
  }

  async update(id: string, data: UserUpdate): Promise<IUser | null> {
    const $set: Record<string, unknown> = {};
    const $unset: Record<string, 1> = {};
    for (const [key, value] of Object.entries(data)) {
      if (value === null) $unset[key] = 1;
      else if (value !== undefined) $set[key] = value;
    }
    return User.findByIdAndUpdate(
      id,
      { $set, ...(Object.keys($unset).length ? { $unset } : {}) },
      { returnDocument: "after", runValidators: true },
    ).lean<IUser>();
  }

  async delete(id: string): Promise<IUser | null> {
    return User.findByIdAndDelete(id).lean<IUser>();
  }

  /** Atomic: returns null if the user was already in the requested state. */
  async setBlocked(
    id: Types.ObjectId,
    isBlocked: boolean,
    session: ClientSession,
  ): Promise<IUser | null> {
    return User.findOneAndUpdate(
      { _id: id, isBlocked: !isBlocked },
      { $set: { isBlocked } },
      { returnDocument: "after", session },
    ).lean<IUser>();
  }

  async recordFailedLogin(
    id: Types.ObjectId,
    maxAttempts: number,
    lockoutMs: number,
  ): Promise<{ locked: boolean }> {
    const user = await User.findByIdAndUpdate(
      id,
      { $inc: { failedLoginAttempts: 1 } },
      { returnDocument: "after" },
    ).lean<IUser>();

    if (user && user.failedLoginAttempts >= maxAttempts) {
      await User.updateOne(
        { _id: id },
        {
          $set: {
            lockUntil: new Date(Date.now() + lockoutMs),
            failedLoginAttempts: 0,
          },
        },
      );
      return { locked: true };
    }
    return { locked: false };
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
