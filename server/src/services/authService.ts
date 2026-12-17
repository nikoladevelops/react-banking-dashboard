import bcrypt from "bcrypt";
import { env } from "../config/env.js";
import { ErrorKeys } from "../constants/errorKeys.js";
import { Role } from "../enums/role.enum.js";
import type { IUser } from "../models/User.js";
import userRepository from "../repositories/userRepository.js";
import {
  BadRequestError,
  ForbiddenError,
  TooManyRequestsError,
  UnauthorizedError,
} from "../utils/errors.js";
import type {
  ChangePasswordInput,
  LoginInput,
  RegisterInput,
} from "../validation/auth.schemas.js";
import * as tokenService from "./tokenService.js";
import type { ClientInfo, IssuedTokens } from "./tokenService.js";
import * as userService from "./userService.js";

export interface AuthResult {
  user: Pick<IUser, "_id" | "username" | "role">;
  tokens: IssuedTokens;
}

let dummyHash: string | undefined;

/**
 * When the username does not exist we still run bcrypt once, so the response
 * time does not reveal which usernames are registered.
 */
async function burnPasswordCheck(password: string): Promise<void> {
  dummyHash ??= await bcrypt.hash("not-a-real-password!", env().BCRYPT_ROUNDS);
  await bcrypt.compare(password, dummyHash);
}

export async function register(
  input: RegisterInput,
  client: ClientInfo,
): Promise<AuthResult> {
  const user = await userService.createUser({ ...input, role: Role.USER });
  const tokens = await tokenService.issueTokens(user._id, client);
  return { user, tokens };
}

export async function login(
  input: LoginInput,
  client: ClientInfo,
): Promise<AuthResult> {
  const user = await userRepository.findByUsernameWithPassword(input.username);

  if (!user) {
    await burnPasswordCheck(input.password);
    throw new UnauthorizedError(
      "Invalid credentials",
      ErrorKeys.auth.invalidCredentials,
    );
  }

  if (user.lockUntil && user.lockUntil.getTime() > Date.now()) {
    throw new TooManyRequestsError(
      "Account temporarily locked",
      ErrorKeys.auth.accountLocked,
    );
  }

  if (!(await user.comparePassword(input.password))) {
    const { locked } = await userRepository.recordFailedLogin(
      user._id,
      env().MAX_FAILED_LOGINS,
      env().LOCKOUT_MINUTES * 60 * 1000,
    );
    if (locked) {
      throw new TooManyRequestsError(
        "Account temporarily locked",
        ErrorKeys.auth.accountLocked,
      );
    }
    throw new UnauthorizedError(
      "Invalid credentials",
      ErrorKeys.auth.invalidCredentials,
    );
  }

  // Only revealed to someone who knows the password.
  if (user.isBlocked) {
    throw new ForbiddenError(
      "Account is blocked",
      ErrorKeys.auth.accountBlocked,
    );
  }

  if (user.failedLoginAttempts > 0 || user.lockUntil) {
    await userRepository.clearLoginFailures(user._id);
  }

  const tokens = await tokenService.issueTokens(user._id, client);
  return {
    user: { _id: user._id, username: user.username, role: user.role },
    tokens,
  };
}

export async function refresh(
  refreshToken: string | undefined,
  client: ClientInfo,
) {
  if (!refreshToken) {
    throw new UnauthorizedError(
      "No refresh token",
      ErrorKeys.auth.refreshTokenInvalid,
    );
  }
  const rotated = await tokenService.rotateRefreshToken(
    refreshToken,
    client,
    async (userId) => {
      const user = await userRepository.findById(userId);
      return user !== null && !user.isBlocked;
    },
  );
  const user = await userService.getUserByIdOrThrow(rotated.userId);
  return {
    user,
    tokens: {
      accessToken: rotated.accessToken,
      refreshToken: rotated.refreshToken,
    },
  };
}

export async function logout(refreshToken: string | undefined): Promise<void> {
  if (refreshToken) await tokenService.revokeRefreshToken(refreshToken);
}

/** Changes the password and signs out every other session. */
export async function changePassword(
  userId: string,
  input: ChangePasswordInput,
  client: ClientInfo,
): Promise<IssuedTokens> {
  const user = await userRepository.findByIdWithPassword(userId);
  if (!user) {
    throw new UnauthorizedError("User not found", ErrorKeys.auth.tokenInvalid);
  }
  if (!(await user.comparePassword(input.currentPassword))) {
    throw new BadRequestError(
      "Current password is incorrect",
      ErrorKeys.auth.currentPasswordIncorrect,
    );
  }
  if (await user.comparePassword(input.newPassword)) {
    throw new BadRequestError(
      "New password must differ from the current one",
      ErrorKeys.auth.newPasswordSameAsOld,
    );
  }

  user.password = input.newPassword;
  await user.save();

  await tokenService.revokeAllSessions(user._id);
  return tokenService.issueTokens(user._id, client);
}
