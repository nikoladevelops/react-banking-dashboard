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
  /** The user's session version when the token was issued (see User). */
  sv: number;
}

/** What a token is issued for: the user and their current session version. */
export interface TokenSubject {
  _id: Types.ObjectId;
  sessionVersion?: number | undefined;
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

export function signAccessToken(userId: string, sessionVersion = 0): string {
  return jwt.sign({ sv: sessionVersion }, env().JWT_SECRET, {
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
    // Tokens signed before session versions existed carry none: version 0.
    const sv = typeof decoded.sv === "number" ? decoded.sv : 0;
    return { sub: decoded.sub, iat: decoded.iat, sv };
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
  sessionVersion: number,
): Promise<void> {
  await refreshTokenRepository.create({
    user: userId,
    tokenHash: hashToken(token),
    familyId,
    sessionVersion,
    expiresAt: refreshExpiry(),
    ...(client.userAgent ? { userAgent: client.userAgent.slice(0, 300) } : {}),
    ...(client.ip ? { ip: client.ip.slice(0, 64) } : {}),
  });
}

/** Starts a new session (a new refresh token family). */
export async function issueTokens(
  user: TokenSubject,
  client: ClientInfo,
): Promise<IssuedTokens> {
  const refreshToken = newRefreshToken();
  await storeRefreshToken(
    user._id,
    randomUUID(),
    refreshToken,
    client,
    user.sessionVersion ?? 0,
  );
  return {
    accessToken: signAccessToken(user._id.toString(), user.sessionVersion),
    refreshToken,
  };
}

/**
 * Exchanges a refresh token for a new pair. The presented token is revoked;
 * presenting it again later revokes the whole session family.
 */
export async function rotateRefreshToken(
  presented: string,
  client: ClientInfo,
  /** The user's current session version, or null if they may not sign in. */
  sessionVersionOf: (userId: Types.ObjectId) => Promise<number | null>,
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

  const sessionVersion = await sessionVersionOf(consumed.user);
  // Null: blocked or deleted. A different version: the token belongs to
  // sessions a block or password change ended.
  if (
    sessionVersion === null ||
    (consumed.sessionVersion ?? 0) !== sessionVersion
  ) {
    await refreshTokenRepository.revokeFamily(consumed.familyId);
    throw new UnauthorizedError(
      "User can no longer sign in",
      ErrorKeys.auth.refreshTokenInvalid,
    );
  }

  await storeRefreshToken(
    consumed.user,
    consumed.familyId,
    nextToken,
    client,
    sessionVersion,
  );
  return {
    userId: consumed.user,
    accessToken: signAccessToken(consumed.user.toString(), sessionVersion),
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
