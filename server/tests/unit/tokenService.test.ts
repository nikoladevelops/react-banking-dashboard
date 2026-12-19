import jwt from "jsonwebtoken";
import { describe, expect, it } from "vitest";
import { ErrorKeys } from "../../src/constants/errorKeys.js";
import {
  hashToken,
  signAccessToken,
  verifyAccessToken,
} from "../../src/services/tokenService.js";

const secret = process.env.JWT_SECRET!;

function expectKey(fn: () => unknown, key: string) {
  try {
    fn();
    expect.unreachable();
  } catch (err) {
    expect((err as { errorKey: string }).errorKey).toBe(key);
  }
}

describe("access tokens", () => {
  it("round-trips the user id", () => {
    expect(verifyAccessToken(signAccessToken("abc123")).sub).toBe("abc123");
  });

  it("carries the session version; tokens from before versions count as 0", () => {
    expect(verifyAccessToken(signAccessToken("u1", 3)).sv).toBe(3);
    const legacy = jwt.sign({}, secret, { subject: "u1", expiresIn: 60 });
    expect(verifyAccessToken(legacy).sv).toBe(0);
  });

  it("reports expiry separately, so the client knows to refresh", () => {
    const expired = jwt.sign({}, secret, { subject: "u1", expiresIn: -10 });
    expectKey(() => verifyAccessToken(expired), ErrorKeys.auth.tokenExpired);
  });

  it("rejects tokens signed with another secret", () => {
    const forged = jwt.sign({}, "another-secret-of-sufficient-length!!", {
      subject: "u1",
    });
    expectKey(() => verifyAccessToken(forged), ErrorKeys.auth.tokenInvalid);
  });

  it('rejects unsigned "alg: none" tokens', () => {
    const header = Buffer.from(
      JSON.stringify({ alg: "none", typ: "JWT" }),
    ).toString("base64url");
    const payload = Buffer.from(JSON.stringify({ sub: "admin" })).toString(
      "base64url",
    );
    expectKey(
      () => verifyAccessToken(`${header}.${payload}.`),
      ErrorKeys.auth.tokenInvalid,
    );
  });

  it("rejects tokens without a subject", () => {
    expectKey(
      () => verifyAccessToken(jwt.sign({ foo: 1 }, secret)),
      ErrorKeys.auth.tokenInvalid,
    );
  });
});

describe("hashToken", () => {
  it("stores refresh tokens as SHA-256 hashes", () => {
    expect(hashToken("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});
