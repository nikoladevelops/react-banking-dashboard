import type UserResponseDTO from "../dtos/user/UserResponseDTO.js";
import type { IUser } from "../models/User.js";
import { maskPii } from "../utils/pii.js";

export function toUserResponse(user: IUser): UserResponseDTO {
  return {
    id: user._id.toString(),
    username: user.username,
    role: user.role,
    isBlocked: user.isBlocked,
    egnMasked: maskPii(user.egnLast4, 10),
    ...(user.identityDocLast4
      ? { identityDocMasked: maskPii(user.identityDocLast4, 9) }
      : {}),
    fullNameCyrillic: user.fullNameCyrillic,
    fullNameLatin: user.fullNameLatin,
    email: user.email,
    phone: user.phone,
    address: user.address,
    ...(user.lockUntil && user.lockUntil.getTime() > Date.now()
      ? { lockedUntil: user.lockUntil }
      : {}),
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

/** What the client needs to know about the signed-in user. */
export function toSessionUser(user: Pick<IUser, "_id" | "username" | "role">) {
  return { id: user._id.toString(), username: user.username, role: user.role };
}
