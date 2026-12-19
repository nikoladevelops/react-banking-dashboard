import type { ClientSession, Types } from "mongoose";
import { ErrorKeys } from "../constants/errorKeys.js";
import { AuditAction } from "../enums/audit.enum.js";
import { Role } from "../enums/role.enum.js";
import type { IUser } from "../models/User.js";
import accountRepository from "../repositories/accountRepository.js";
import userRepository, {
  type UserUpdate,
} from "../repositories/userRepository.js";
import refreshTokenRepository from "../repositories/refreshTokenRepository.js";
import type { UserContext } from "../types/userContext.js";
import { runInTransaction } from "../utils/db.js";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "../utils/errors.js";
import { blindIndex, encryptPii, lastDigits } from "../utils/pii.js";
import { prefixRegex } from "../utils/regex.js";
import type { Pagination } from "../validation/common.js";
import type { RegisterInput } from "../validation/auth.schemas.js";
import type {
  AdminUpdateUserInput,
  UserSearchQuery,
} from "../validation/user.schemas.js";
import * as auditService from "./auditService.js";

export type CreateUserInput = RegisterInput & { role: Role };

async function assertUnique(
  fields: { username?: string; email?: string; egnHash?: string },
  exceptId?: string,
): Promise<void> {
  const isOther = (user: IUser | null) =>
    user !== null && user._id.toString() !== exceptId;

  const [byUsername, byEmail, byEgn] = await Promise.all([
    fields.username ? userRepository.findByUsername(fields.username) : null,
    fields.email ? userRepository.findByEmail(fields.email) : null,
    fields.egnHash ? userRepository.findByEgnHash(fields.egnHash) : null,
  ]);

  if (isOther(byUsername)) {
    throw new ConflictError(
      "Username already taken",
      ErrorKeys.auth.usernameAlreadyTaken,
    );
  }
  if (isOther(byEmail)) {
    throw new ConflictError(
      "Email already registered",
      ErrorKeys.users.emailAlreadyTaken,
    );
  }
  if (isOther(byEgn)) {
    throw new ConflictError(
      "EGN already registered",
      ErrorKeys.users.egnAlreadyTaken,
    );
  }
}

export async function createUser(
  input: CreateUserInput,
  session?: ClientSession,
): Promise<IUser> {
  const egnHash = blindIndex(input.egn);
  // Friendly errors for the common case; unique indexes still catch races.
  await assertUnique({ username: input.username, email: input.email, egnHash });

  return userRepository.create(
    {
      username: input.username,
      password: input.password,
      role: input.role,
      email: input.email,
      egnEncrypted: encryptPii(input.egn),
      egnHash,
      egnLast4: lastDigits(input.egn),
      ...(input.identityDoc
        ? {
            identityDocEncrypted: encryptPii(input.identityDoc),
            identityDocLast4: lastDigits(input.identityDoc),
          }
        : {}),
      fullNameCyrillic: input.fullNameCyrillic,
      fullNameLatin: input.fullNameLatin,
      phone: input.phone,
      address: input.address,
    },
    session,
  );
}

/** Admin actions and their audit entries commit together, or not at all. */
export async function adminCreateUser(
  actor: UserContext,
  input: CreateUserInput,
): Promise<IUser> {
  return runInTransaction(async (session) => {
    // A new document on every attempt, so the save hook hashes the password
    // even when the transaction is retried.
    const user = await createUser(input, session);
    await auditService.record(
      actor,
      AuditAction.USER_CREATED,
      "user",
      user._id,
      { username: user.username, role: user.role },
      session,
    );
    return user;
  });
}

export async function getUserByIdOrThrow(
  id: string | Types.ObjectId,
): Promise<IUser> {
  const user = await userRepository.findById(id);
  if (!user)
    throw new NotFoundError("User not found", ErrorKeys.users.userNotFound);
  return user;
}

export async function getUserByUsernameOrThrow(
  username: string,
): Promise<IUser> {
  const user = await userRepository.findByUsername(username);
  if (!user)
    throw new NotFoundError("User not found", ErrorKeys.users.userNotFound);
  return user;
}

/** Users may read their own profile; admins may read anyone's. */
export async function getVisibleUser(
  actor: UserContext,
  id: string,
): Promise<IUser> {
  if (actor.id !== id && actor.role !== Role.ADMIN) {
    throw new ForbiddenError(
      "You may only view your own profile",
      ErrorKeys.auth.forbiddenAccessToResource,
    );
  }
  return getUserByIdOrThrow(id);
}

export async function searchUsers(
  query: UserSearchQuery,
): Promise<{ items: IUser[]; total: number; page: Pagination }> {
  const page = { limit: query.limit, offset: query.offset };
  const result = await userRepository.search(
    {
      ...(query.username ? { username: prefixRegex(query.username) } : {}),
      ...(query.email ? { email: prefixRegex(query.email) } : {}),
      ...(query.fullName ? { fullName: prefixRegex(query.fullName) } : {}),
      ...(query.egn ? { egnHash: blindIndex(query.egn) } : {}),
      ...(query.role ? { role: query.role } : {}),
      ...(query.isBlocked !== undefined ? { isBlocked: query.isBlocked } : {}),
    },
    page,
  );
  return { ...result, page };
}

export async function updateUser(
  actor: UserContext,
  id: string,
  input: AdminUpdateUserInput,
): Promise<IUser> {
  await getUserByIdOrThrow(id);

  const update: UserUpdate = {};
  if (input.username !== undefined) update.username = input.username;
  if (input.email !== undefined) update.email = input.email;
  if (input.fullNameCyrillic !== undefined)
    update.fullNameCyrillic = input.fullNameCyrillic;
  if (input.fullNameLatin !== undefined)
    update.fullNameLatin = input.fullNameLatin;
  if (input.phone !== undefined) update.phone = input.phone;
  if (input.address !== undefined) update.address = input.address;
  if (input.egn !== undefined) {
    update.egnHash = blindIndex(input.egn);
    update.egnEncrypted = encryptPii(input.egn);
    update.egnLast4 = lastDigits(input.egn);
  }
  if ("identityDoc" in input) {
    update.identityDocEncrypted = input.identityDoc
      ? encryptPii(input.identityDoc)
      : null;
    update.identityDocLast4 = input.identityDoc
      ? lastDigits(input.identityDoc)
      : null;
  }

  await assertUnique(
    {
      ...(update.username ? { username: update.username } : {}),
      ...(update.email ? { email: update.email } : {}),
      ...(update.egnHash ? { egnHash: update.egnHash } : {}),
    },
    id,
  );

  return runInTransaction(async (session) => {
    const updated = await userRepository.update(id, update, session);
    if (!updated)
      throw new NotFoundError("User not found", ErrorKeys.users.userNotFound);

    await auditService.record(
      actor,
      AuditAction.USER_UPDATED,
      "user",
      updated._id,
      {
        fields: Object.keys(input)
          .filter((key) => key !== "egn" && key !== "identityDoc")
          .concat(
            input.egn !== undefined ? ["egn"] : [],
            "identityDoc" in input ? ["identityDoc"] : [],
          ),
      },
      session,
    );
    return updated;
  });
}

/**
 * Deleting a customer with accounts would orphan their money and history, so
 * it is refused: block the user instead. The check and the delete share a
 * transaction with the account opening's write to the user document (see
 * accountService.createAccount), so an account opened at that very moment
 * either makes this refuse or fails itself.
 */
export async function deleteUser(
  actor: UserContext,
  id: string,
): Promise<IUser> {
  if (actor.id === id) {
    throw new ForbiddenError(
      "You cannot delete your own account",
      ErrorKeys.users.cantDeleteSelf,
    );
  }

  return runInTransaction(async (session) => {
    const user = await userRepository.findById(id, session);
    if (!user)
      throw new NotFoundError("User not found", ErrorKeys.users.userNotFound);
    if ((await accountRepository.countByOwner(user._id, session)) > 0) {
      throw new ConflictError(
        "User still has bank accounts",
        ErrorKeys.users.hasAccounts,
      );
    }

    const deleted = await userRepository.delete(id, session);
    if (!deleted)
      throw new NotFoundError("User not found", ErrorKeys.users.userNotFound);
    await refreshTokenRepository.deleteAllForUser(deleted._id, session);
    await auditService.record(
      actor,
      AuditAction.USER_DELETED,
      "user",
      deleted._id,
      { username: deleted.username },
      session,
    );
    return deleted;
  });
}

async function setBlocked(
  actor: UserContext,
  username: string,
  isBlocked: boolean,
): Promise<IUser> {
  if (actor.username === username) {
    throw new ForbiddenError(
      "You cannot change the block status of your own account",
      isBlocked
        ? ErrorKeys.auth.cantBlockOwnAccount
        : ErrorKeys.auth.cantUnblockOwnAccount,
    );
  }
  const target = await getUserByUsernameOrThrow(username);

  return runInTransaction(async (session) => {
    const updated = await userRepository.setBlocked(
      target._id,
      isBlocked,
      session,
    );
    if (!updated) {
      throw new BadRequestError(
        isBlocked ? "User is already blocked" : "User is already active",
        isBlocked
          ? ErrorKeys.users.userAlreadyBlocked
          : ErrorKeys.users.userAlreadyActive,
      );
    }
    if (isBlocked) {
      // Ends every session immediately; access tokens are re-checked per request.
      await refreshTokenRepository.revokeAllForUser(target._id, session);
    }
    await auditService.record(
      actor,
      isBlocked ? AuditAction.USER_BLOCKED : AuditAction.USER_UNBLOCKED,
      "user",
      target._id,
      { username },
      session,
    );
    return updated;
  });
}

export const blockUserByUsername = (actor: UserContext, username: string) =>
  setBlocked(actor, username, true);

export const unblockUserByUsername = (actor: UserContext, username: string) =>
  setBlocked(actor, username, false);
