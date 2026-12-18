import type { Request, RequestHandler } from "express";
import { ErrorKeys } from "../constants/errorKeys.js";
import { Role } from "../enums/role.enum.js";
import userRepository from "../repositories/userRepository.js";
import { verifyAccessToken } from "../services/tokenService.js";
import type { UserContext } from "../types/userContext.js";
import { ACCESS_COOKIE } from "../utils/cookies.js";
import { ForbiddenError, UnauthorizedError } from "../utils/errors.js";

async function authenticate(req: Request): Promise<UserContext> {
  const token: unknown = req.cookies?.[ACCESS_COOKIE];
  if (typeof token !== "string" || !token) {
    throw new UnauthorizedError(
      "No token provided",
      ErrorKeys.auth.tokenMissing,
    );
  }

  const { sub, iat } = verifyAccessToken(token);

  // Loaded on every request so that blocking a user or changing their role
  // takes effect immediately, not when their token expires.
  const user = await userRepository.findById(sub);
  if (!user) {
    throw new UnauthorizedError("User not found", ErrorKeys.auth.tokenInvalid);
  }
  if (user.isBlocked) {
    throw new ForbiddenError(
      "User account is blocked",
      ErrorKeys.auth.accountBlocked,
    );
  }
  // A password change ends every session, including access tokens issued
  // before it (JWT times are whole seconds, so compare in seconds).
  if (
    user.passwordChangedAt &&
    iat < Math.floor(user.passwordChangedAt.getTime() / 1000)
  ) {
    throw new UnauthorizedError(
      "Token issued before the password changed",
      ErrorKeys.auth.tokenInvalid,
    );
  }

  const context: UserContext = {
    id: user._id.toString(),
    username: user.username,
    role: user.role,
  };
  req.user = context;
  return context;
}

export const protect: RequestHandler = async (req, _res, next) => {
  await authenticate(req);
  next();
};

export const adminProtect: RequestHandler = async (req, _res, next) => {
  const user = await authenticate(req);
  if (user.role !== Role.ADMIN) {
    throw new ForbiddenError(
      "Admin privileges required",
      ErrorKeys.auth.forbiddenAccessToResource,
    );
  }
  next();
};

/** For handlers behind `protect`: returns the caller or fails loudly. */
export function currentUser(req: {
  user?: UserContext | undefined;
}): UserContext {
  if (!req.user) {
    throw new UnauthorizedError(
      "Authentication required",
      ErrorKeys.auth.tokenMissing,
    );
  }
  return req.user;
}
