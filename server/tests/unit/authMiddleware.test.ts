import express from "express";
import { Types } from "mongoose";
import request from "supertest";
import cookieParser from "cookie-parser";
import { describe, expect, it, vi } from "vitest";
import { ErrorKeys } from "../../src/constants/errorKeys.js";
import { Role } from "../../src/enums/role.enum.js";

vi.mock("../../src/repositories/userRepository.js", () => ({
  default: { findById: vi.fn() },
}));

const { default: userRepository } =
  await import("../../src/repositories/userRepository.js");
const { adminProtect, protect } = await import("../../src/middleware/auth.js");
const { errorHandler } = await import("../../src/middleware/errorHandler.js");
const { signAccessToken } = await import("../../src/services/tokenService.js");

const findById = vi.mocked(userRepository.findById);

function app() {
  const a = express();
  a.use(cookieParser());
  a.get("/me", protect, (req, res) => res.json(req.user));
  a.get("/admin", adminProtect, (_req, res) => res.json({ ok: true }));
  a.use(errorHandler);
  return a;
}

function userDoc(overrides: Record<string, unknown> = {}) {
  return {
    _id: new Types.ObjectId(),
    username: "ivan",
    role: Role.USER,
    isBlocked: false,
    ...overrides,
  };
}

const cookieFor = (id: Types.ObjectId) =>
  `access_token=${signAccessToken(id.toString())}`;

describe("protect", () => {
  it("rejects requests without a token", async () => {
    const res = await request(app()).get("/me");
    expect(res.status).toBe(401);
    expect(res.body.errorCode).toBe(ErrorKeys.auth.tokenMissing);
  });

  it("loads the user from the database, so role changes apply immediately", async () => {
    const user = userDoc({ role: Role.ADMIN });
    findById.mockResolvedValueOnce(user as never);
    const res = await request(app())
      .get("/me")
      .set("Cookie", cookieFor(user._id));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: user._id.toString(),
      username: "ivan",
      role: Role.ADMIN,
    });
  });

  it("locks out a blocked user even with a valid token", async () => {
    const user = userDoc({ isBlocked: true });
    findById.mockResolvedValueOnce(user as never);
    const res = await request(app())
      .get("/me")
      .set("Cookie", cookieFor(user._id));
    expect(res.status).toBe(403);
    expect(res.body.errorCode).toBe(ErrorKeys.auth.accountBlocked);
  });

  it("rejects tokens of deleted users", async () => {
    findById.mockResolvedValueOnce(null);
    const res = await request(app())
      .get("/me")
      .set("Cookie", cookieFor(new Types.ObjectId()));
    expect(res.status).toBe(401);
  });
});

describe("adminProtect", () => {
  it("returns 403 for regular users", async () => {
    const user = userDoc();
    findById.mockResolvedValueOnce(user as never);
    const res = await request(app())
      .get("/admin")
      .set("Cookie", cookieFor(user._id));
    expect(res.status).toBe(403);
    expect(res.body.errorCode).toBe(ErrorKeys.auth.forbiddenAccessToResource);
  });

  it("lets admins through", async () => {
    const user = userDoc({ role: Role.ADMIN });
    findById.mockResolvedValueOnce(user as never);
    await request(app())
      .get("/admin")
      .set("Cookie", cookieFor(user._id))
      .expect(200);
  });
});
