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

  failedLoginAttempts: number;
  lockUntil?: Date;
  passwordChangedAt?: Date;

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
  },
  { timestamps: true },
);

userSchema.index({ role: 1, isBlocked: 1 });

userSchema.pre("save", async function () {
  if (!this.isModified("password")) return;
  this.password = await bcrypt.hash(this.password, env().BCRYPT_ROUNDS);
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
