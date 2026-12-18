import { createHash, randomBytes, randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import type { Types } from "mongoose";
import { env } from "../config/env.js";
import { ErrorKeys } from "../constants/errorKeys.js";
import refreshTokenRepository from "../repositories/refreshTokenRepository.js";
import { UnauthorizedError } from "../utils/errors.js";

export interface AccessTokenPayload {
  sub: string;
  /** Issued at, in seconds since the epoch. */
  iat: number;
}

export interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
}

export interface ClientInfo {
  userAgent?: string | undefined;
  ip?: string | undefined;
}

/**
 * A refresh token that was rotated less than this long ago is answered with a
 * plain 401 instead of being treated as theft. This covers two browser tabs
 * refreshing at the same moment with the same cookie.
 */
const REUSE_GRACE_MS = 10_000;

const ALGORITHM = "HS256";

export function signAccessToken(userId: string): string {
  return jwt.sign({}, env().JWT_SECRET, {
    algorithm: ALGORITHM,
    subject: userId,
    expiresIn: env().ACCESS_TOKEN_TTL_SECONDS,
  });
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  try {
    const decoded = jwt.verify(token, env().JWT_SECRET, {
      algorithms: [ALGORITHM], // never accept "none" or another algorithm
    });
    if (
      typeof decoded === "string" ||
      typeof decoded.sub !== "string" ||
      typeof decoded.iat !== "number"
    ) {
      throw new UnauthorizedError(
        "Malformed token",
        ErrorKeys.auth.tokenInvalid,
      );
    }
    return { sub: decoded.sub, iat: decoded.iat };
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      throw new UnauthorizedError("Token expired", ErrorKeys.auth.tokenExpired);
    }
    if (err instanceof UnauthorizedError) throw err;
    throw new UnauthorizedError("Invalid token", ErrorKeys.auth.tokenInvalid);
  }
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function newRefreshToken(): string {
  return randomBytes(32).toString("base64url");
}

function refreshExpiry(): Date {
  return new Date(
    Date.now() + env().REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  );
}

async function storeRefreshToken(
  userId: Types.ObjectId,
  familyId: string,
  token: string,
  client: ClientInfo,
): Promise<void> {
  await refreshTokenRepository.create({
    user: userId,
    tokenHash: hashToken(token),
    familyId,
    expiresAt: refreshExpiry(),
    ...(client.userAgent ? { userAgent: client.userAgent.slice(0, 300) } : {}),
    ...(client.ip ? { ip: client.ip.slice(0, 64) } : {}),
  });
}

/** Starts a new session (a new refresh token family). */
export async function issueTokens(
  userId: Types.ObjectId,
  client: ClientInfo,
): Promise<IssuedTokens> {
  const refreshToken = newRefreshToken();
  await storeRefreshToken(userId, randomUUID(), refreshToken, client);
  return { accessToken: signAccessToken(userId.toString()), refreshToken };
}

/**
 * Exchanges a refresh token for a new pair. The presented token is revoked;
 * presenting it again later revokes the whole session family.
 */
export async function rotateRefreshToken(
  presented: string,
  client: ClientInfo,
  isUserAllowed: (userId: Types.ObjectId) => Promise<boolean>,
): Promise<IssuedTokens & { userId: Types.ObjectId }> {
  const presentedHash = hashToken(presented);
  const nextToken = newRefreshToken();
  const nextHash = hashToken(nextToken);

  const consumed = await refreshTokenRepository.revokeIfActive(
    presentedHash,
    nextHash,
  );

  if (!consumed) {
    const known = await refreshTokenRepository.findByHash(presentedHash);
    if (!known) {
      throw new UnauthorizedError(
        "Unknown refresh token",
        ErrorKeys.auth.refreshTokenInvalid,
      );
    }
    const revokedAgo = Date.now() - (known.revokedAt?.getTime() ?? 0);
    if (known.replacedByHash && revokedAgo < REUSE_GRACE_MS) {
      throw new UnauthorizedError(
        "Refresh token already rotated",
        ErrorKeys.auth.refreshTokenInvalid,
      );
    }
    await refreshTokenRepository.revokeFamily(known.familyId);
    throw new UnauthorizedError(
      "Refresh token reused",
      ErrorKeys.auth.refreshTokenReused,
    );
  }

  if (consumed.expiresAt.getTime() <= Date.now()) {
    throw new UnauthorizedError(
      "Refresh token expired",
      ErrorKeys.auth.refreshTokenInvalid,
    );
  }

  if (!(await isUserAllowed(consumed.user))) {
    await refreshTokenRepository.revokeFamily(consumed.familyId);
    throw new UnauthorizedError(
      "User can no longer sign in",
      ErrorKeys.auth.refreshTokenInvalid,
    );
  }

  await storeRefreshToken(consumed.user, consumed.familyId, nextToken, client);
  return {
    userId: consumed.user,
    accessToken: signAccessToken(consumed.user.toString()),
    refreshToken: nextToken,
  };
}

export async function revokeRefreshToken(presented: string): Promise<void> {
  const known = await refreshTokenRepository.findByHash(hashToken(presented));
  if (known) await refreshTokenRepository.revokeFamily(known.familyId);
}

export async function revokeAllSessions(
  userId: Types.ObjectId | string,
): Promise<void> {
  await refreshTokenRepository.revokeAllForUser(userId);
}
