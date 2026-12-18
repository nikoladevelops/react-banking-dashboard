import { Types } from "mongoose";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ErrorKeys } from "../../src/constants/errorKeys.js";

vi.mock("../../src/repositories/userRepository.js", () => ({
  default: {
    findByUsernameWithPassword: vi.fn(),
    reserveLoginAttempt: vi.fn(),
    clearLoginFailures: vi.fn(),
  },
}));
vi.mock("../../src/services/tokenService.js", () => ({
  issueTokens: vi.fn(async () => ({
    accessToken: "access",
    refreshToken: "refresh",
  })),
}));

const { default: userRepository } =
  await import("../../src/repositories/userRepository.js");
const tokenService = await import("../../src/services/tokenService.js");
const { login } = await import("../../src/services/authService.js");

const repo = vi.mocked(userRepository);

function fakeUser(overrides: Record<string, unknown> = {}) {
  return {
    _id: new Types.ObjectId(),
    username: "ivan",
    role: "user",
    isBlocked: false,
    failedLoginAttempts: 0,
    lockUntil: undefined as Date | undefined,
    comparePassword: vi.fn(async (pw: string) => pw === "right!pass1"),
    ...overrides,
  };
}

async function loginError(username: string, password: string) {
  try {
    await login({ username, password }, {});
  } catch (err) {
    return err as { statusCode: number; errorKey: string };
  }
  throw new Error("expected login to fail");
}

describe("authService.login", () => {
  beforeEach(() => {
    // The real query refuses locked accounts and exhausted attempts.
    repo.reserveLoginAttempt.mockResolvedValue({
      failedLoginAttempts: 1,
    } as never);
  });

  it("gives the same answer for an unknown user and a wrong password", async () => {
    repo.findByUsernameWithPassword.mockResolvedValueOnce(null as never);
    const unknown = await loginError("ghost", "whatever!1");

    repo.findByUsernameWithPassword.mockResolvedValueOnce(fakeUser() as never);
    const wrong = await loginError("ivan", "wrong!pass1");

    expect(unknown).toMatchObject({
      statusCode: 401,
      errorKey: ErrorKeys.auth.invalidCredentials,
    });
    expect(wrong).toMatchObject({
      statusCode: 401,
      errorKey: ErrorKeys.auth.invalidCredentials,
    });
  });

  it("reports the lock when the last allowed attempt fails", async () => {
    const user = fakeUser();
    repo.findByUsernameWithPassword.mockResolvedValue(user as never);
    // The claim of the last attempt locked the account in the same update.
    repo.reserveLoginAttempt.mockResolvedValueOnce({
      failedLoginAttempts: 5,
      lockUntil: new Date(Date.now() + 15 * 60 * 1000),
    } as never);

    const err = await loginError("ivan", "wrong!pass1");
    expect(repo.reserveLoginAttempt).toHaveBeenCalledWith(
      user._id,
      5,
      15 * 60 * 1000,
    );
    expect(err).toMatchObject({
      statusCode: 429,
      errorKey: ErrorKeys.auth.accountLocked,
    });
  });

  it("refuses a locked account even with the right password, without checking it", async () => {
    const user = fakeUser();
    repo.findByUsernameWithPassword.mockResolvedValue(user as never);
    repo.reserveLoginAttempt.mockResolvedValueOnce(null as never);

    const err = await loginError("ivan", "right!pass1");
    expect(err.errorKey).toBe(ErrorKeys.auth.accountLocked);
    expect(user.comparePassword).not.toHaveBeenCalled();
  });

  it("only reveals that an account is blocked to someone who knows the password", async () => {
    repo.findByUsernameWithPassword.mockResolvedValue(
      fakeUser({ isBlocked: true }) as never,
    );
    expect((await loginError("ivan", "wrong!pass1")).errorKey).toBe(
      ErrorKeys.auth.invalidCredentials,
    );
    expect((await loginError("ivan", "right!pass1")).errorKey).toBe(
      ErrorKeys.auth.accountBlocked,
    );
  });

  it("issues tokens and clears earlier failures on success", async () => {
    const user = fakeUser({ failedLoginAttempts: 3 });
    repo.findByUsernameWithPassword.mockResolvedValue(user as never);

    const result = await login(
      { username: "ivan", password: "right!pass1" },
      { ip: "1.2.3.4" },
    );

    expect(result.user).toEqual({
      _id: user._id,
      username: "ivan",
      role: "user",
    });
    expect(result.tokens.accessToken).toBe("access");
    expect(repo.clearLoginFailures).toHaveBeenCalledWith(user._id);
    expect(tokenService.issueTokens).toHaveBeenCalledWith(user._id, {
      ip: "1.2.3.4",
    });
  });
});
