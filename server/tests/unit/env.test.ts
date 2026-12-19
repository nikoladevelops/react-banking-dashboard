import { describe, expect, it } from "vitest";
import { EnvValidationError, parseEnv } from "../../src/config/env.js";

const valid = {
  NODE_ENV: "production",
  MONGO_URI: "mongodb://localhost:27017/bank",
  FRONTEND_URL: "https://bank.example, https://admin.bank.example",
  JWT_SECRET: "x".repeat(32),
  PII_ENCRYPTION_KEY: "ab".repeat(32),
  PII_HASH_KEY: "y".repeat(32),
};

describe("parseEnv", () => {
  it("parses a valid production config with defaults", () => {
    const env = parseEnv(valid);
    expect(env.PORT).toBe(5900);
    expect(env.FRONTEND_URL).toEqual([
      "https://bank.example",
      "https://admin.bank.example",
    ]);
    expect(env.cookieSecure).toBe(true); // production defaults to secure cookies
    expect(env.BCRYPT_ROUNDS).toBe(12);
    expect(env.logLevel).toBe("info");
  });

  it("uses insecure cookies by default in development", () => {
    expect(parseEnv({ ...valid, NODE_ENV: "development" }).cookieSecure).toBe(
      false,
    );
  });

  it("is silent by default in tests", () => {
    expect(parseEnv({ ...valid, NODE_ENV: "test" }).logLevel).toBe("silent");
  });

  it("lists every problem at once", () => {
    try {
      parseEnv({ NODE_ENV: "production", JWT_SECRET: "short" });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(EnvValidationError);
      const problems = (err as EnvValidationError).problems.join("\n");
      expect(problems).toContain("MONGO_URI");
      expect(problems).toContain("JWT_SECRET must be at least 32 characters");
      expect(problems).toContain("PII_ENCRYPTION_KEY");
    }
  });

  it("rejects SameSite=None without secure cookies", () => {
    expect(() =>
      parseEnv({ ...valid, NODE_ENV: "development", COOKIE_SAMESITE: "none" }),
    ).toThrow(EnvValidationError);
  });

  it("refuses a weak password hashing cost in production only", () => {
    expect(() => parseEnv({ ...valid, BCRYPT_ROUNDS: "4" })).toThrow(
      "BCRYPT_ROUNDS must be at least 10 in production",
    );
    expect(
      parseEnv({ ...valid, NODE_ENV: "test", BCRYPT_ROUNDS: "4" })
        .BCRYPT_ROUNDS,
    ).toBe(4);
  });

  it("requires FRONTEND_URL to list bare origins, as browsers send them", () => {
    for (const bad of [
      "http://localhost:5173/",
      "https://bank.example/app",
      "bank.example",
      ",",
    ]) {
      expect(() => parseEnv({ ...valid, FRONTEND_URL: bad })).toThrow(
        "FRONTEND_URL must list origins",
      );
    }
  });

  it("rejects a non-numeric port", () => {
    expect(() => parseEnv({ ...valid, PORT: "abc" })).toThrow(
      EnvValidationError,
    );
  });
});
