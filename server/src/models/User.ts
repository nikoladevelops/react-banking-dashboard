import bcrypt from "bcrypt";
import mongoose, { Schema, type Types } from "mongoose";
import { Role } from "../enums/role.enum.js";
import { env } from "../config/env.js";

export interface IUser {
  _id: Types.ObjectId;
  username: string;
  /** bcrypt hash. Not selected by default: use `.select("+password")`. */
  password: string;
  role: Role;
  isBlocked: boolean;

  /** Personal Identification Number (ЕГН), stored as ciphertext + blind index. */
  egnEncrypted: string;
  egnHash: string;
  egnLast4: string;
  /** ЛНЧ or passport number, only for foreigners. */
  identityDocEncrypted?: string;
  identityDocLast4?: string;

  fullNameCyrillic: string;
  fullNameLatin: string;
  email: string;
  phone: string;
  address: string;

  /** Logins started since the last success; capped atomically at MAX_FAILED_LOGINS. */
  failedLoginAttempts: number;
  lockUntil?: Date;
  passwordChangedAt?: Date;
  /**
   * Stamped into every access and refresh token. A block or a password change
   * increments it, so tokens issued before stay refused (also after an
   * unblock). A missing value (users from before this field) counts as 0.
   */
  sessionVersion?: number;

  /**
   * Bumped inside the transaction that opens an account for this user. The
   * write makes two simultaneous openings (or an opening and the deletion of
   * the user) conflict, so the open-account limit cannot be raced and no
   * account can be left without an owner.
   */
  accountsRevision: number;

  createdAt: Date;
  updatedAt: Date;
  comparePassword(enteredPassword: string): Promise<boolean>;
}

const userSchema = new Schema<IUser>(
  {
    username: { type: String, required: true, unique: true, trim: true },
    password: { type: String, required: true, select: false },
    role: {
      type: String,
      enum: Object.values(Role),
      default: Role.USER,
      required: true,
    },
    isBlocked: { type: Boolean, default: false },

    egnEncrypted: { type: String, required: true },
    egnHash: { type: String, required: true, unique: true },
    egnLast4: { type: String, required: true },
    identityDocEncrypted: { type: String },
    identityDocLast4: { type: String },

    fullNameCyrillic: { type: String, required: true, trim: true },
    fullNameLatin: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    phone: { type: String, required: true, trim: true },
    address: { type: String, required: true, trim: true },

    failedLoginAttempts: { type: Number, default: 0 },
    lockUntil: { type: Date },
    passwordChangedAt: { type: Date },
    sessionVersion: { type: Number, default: 0 },
    accountsRevision: { type: Number, default: 0 },
  },
  { timestamps: true },
);

userSchema.index({ role: 1, isBlocked: 1 });

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, env().BCRYPT_ROUNDS);
}

userSchema.pre("save", async function () {
  if (!this.isModified("password")) return;
  this.password = await hashPassword(this.password);
  if (!this.isNew) this.passwordChangedAt = new Date();
});

userSchema.method(
  "comparePassword",
  async function (this: IUser, enteredPassword: string) {
    if (!this.password) {
      throw new Error("comparePassword called without selecting +password");
    }
    return bcrypt.compare(enteredPassword, this.password);
  },
);

export default mongoose.model<IUser>("User", userSchema);
