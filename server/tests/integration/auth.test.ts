import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ErrorKeys } from "../../src/constants/errorKeys.js";
import User from "../../src/models/User.js";
import {
  PASSWORD,
  registration,
  signInAdmin,
  signUp,
  testApp,
} from "../helpers/api.js";
import { useTestDatabase } from "../helpers/db.js";

useTestDatabase();
const app = testApp();

function cookies(res: request.Response): string[] {
  const header = res.headers["set-cookie"] as unknown;
  return Array.isArray(header) ? header : [];
}

function cookieValue(res: request.Response, name: string): string | undefined {
  const raw = cookies(res).find((c) => c.startsWith(`${name}=`));
  return raw?.split(";")[0]?.slice(name.length + 1);
}

afterEach(() => {
  vi.useRealTimers();
});

describe("registration", () => {
  it("creates a user, starts a session and stores personal data encrypted", async () => {
    const body = registration();
    const res = await request(app)
      .post("/api/auth/register")
      .send(body)
      .expect(201);

    expect(res.body.data).toEqual({
      id: expect.any(String),
      username: body.username,
      role: "user",
    });
    const access = cookies(res).find((c) => c.startsWith("access_token="))!;
    const refresh = cookies(res).find((c) => c.startsWith("refresh_token="))!;
    expect(access).toMatch(/HttpOnly/);
    expect(access).toMatch(/SameSite=Strict/);
    expect(access).toMatch(/Path=\/api/);
    expect(refresh).toMatch(/Path=\/api\/auth/);

    const stored = await User.findOne({ username: body.username })
      .select("+password")
      .lean();
    expect(stored!.password).not.toBe(PASSWORD);
    expect(JSON.stringify(stored)).not.toContain(body.egn);
    expect(stored!.egnLast4).toBe(body.egn.slice(-4));
  });

  it("cannot be used to become an admin", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ ...registration(), role: "admin" });
    expect(res.status).toBe(400);
    expect(res.body.errorCode).toBe(ErrorKeys.validation.unknownField);
  });

  it("returns 409 for a duplicate username, email or EGN (EGN used to crash with 500)", async () => {
    const first = registration();
    await request(app).post("/api/auth/register").send(first).expect(201);

    const cases = [
      [{ username: first.username }, ErrorKeys.auth.usernameAlreadyTaken],
      [{ email: first.email.toUpperCase() }, ErrorKeys.users.emailAlreadyTaken],
      [{ egn: first.egn }, ErrorKeys.users.egnAlreadyTaken],
    ] as const;
    for (const [override, key] of cases) {
      const res = await request(app)
        .post("/api/auth/register")
        .send(registration(override));
      expect(res.status).toBe(409);
      expect(res.body.errorCode).toBe(key);
    }
  });

  it("returns every validation problem with its field", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ ...registration(), egn: "12", phone: "?" });
    expect(res.status).toBe(400);
    expect(res.body.details).toEqual(
      expect.arrayContaining([
        { path: "egn", errorKey: ErrorKeys.auth.egnInvalid },
        { path: "phone", errorKey: ErrorKeys.auth.phoneInvalid },
      ]),
    );
  });
});

describe("login", () => {
  it("signs in with the right password", async () => {
    const { body } = await signUp(app);
    const res = await request(app)
      .post("/api/auth/login")
      .send({ username: body.username, password: PASSWORD })
      .expect(200);
    expect(res.body.data.username).toBe(body.username);
    expect(cookieValue(res, "access_token")).toBeTruthy();
  });

  it("rejects NoSQL operator injection instead of matching the first user", async () => {
    await signUp(app);
    const res = await request(app)
      .post("/api/auth/login")
      .send({ username: { $gt: "" }, password: PASSWORD });
    expect(res.status).toBe(400);
    expect(res.body.errorCode).toBe(ErrorKeys.auth.usernameRequired);
  });

  it("locks the account after 5 wrong passwords, even for the right one", async () => {
    const { body } = await signUp(app);
    for (let i = 0; i < 4; i++) {
      await request(app)
        .post("/api/auth/login")
        .send({ username: body.username, password: "Wrong!pass1" })
        .expect(401);
    }
    const fifth = await request(app)
      .post("/api/auth/login")
      .send({ username: body.username, password: "Wrong!pass1" });
    expect(fifth.status).toBe(429);
    expect(fifth.body.errorCode).toBe(ErrorKeys.auth.accountLocked);

    const correct = await request(app)
      .post("/api/auth/login")
      .send({ username: body.username, password: PASSWORD });
    expect(correct.status).toBe(429);

    // 15 minutes later the lock has expired, and the count starts over.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 16 * 60 * 1000);
    await request(app)
      .post("/api/auth/login")
      .send({ username: body.username, password: "Wrong!pass1" })
      .expect(401);
    await request(app)
      .post("/api/auth/login")
      .send({ username: body.username, password: PASSWORD })
      .expect(200);
    const after = await User.findOne({ username: body.username }).lean();
    expect(after).toMatchObject({ failedLoginAttempts: 0 });
    expect(after?.lockUntil).toBeUndefined();
  });

  it("never locks anyone out for good, even after a crash mid-login", async () => {
    // Attempts used up but no lock, as a failure between two writes could
    // once leave it: no expiry would ever have cleared this.
    const { body } = await signUp(app);
    await User.updateOne(
      { username: body.username },
      { $set: { failedLoginAttempts: 5 }, $unset: { lockUntil: 1 } },
    );
    await request(app)
      .post("/api/auth/login")
      .send({ username: body.username, password: PASSWORD })
      .expect(200);
  });
});

describe("session lifecycle", () => {
  it("me returns the signed-in user", async () => {
    const { agent, user } = await signUp(app);
    const res = await agent.get("/api/auth/me").expect(200);
    expect(res.body.data).toEqual(user);
  });

  it("refresh rotates the refresh token", async () => {
    const { agent } = await signUp(app);
    const first = await agent.post("/api/auth/refresh").expect(200);
    const second = await agent.post("/api/auth/refresh").expect(200);
    expect(cookieValue(first, "refresh_token")).not.toBe(
      cookieValue(second, "refresh_token"),
    );
    await agent.get("/api/auth/me").expect(200);
  });

  it("detects a replayed refresh token and ends the whole session", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send(registration())
      .expect(201);
    const stolen = cookieValue(res, "refresh_token")!;

    const rotated = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", `refresh_token=${stolen}`)
      .expect(200);
    const current = cookieValue(rotated, "refresh_token")!;

    // Within a few seconds a reuse is treated as a race between two tabs.
    const race = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", `refresh_token=${stolen}`);
    expect(race.status).toBe(401);
    expect(race.body.errorCode).toBe(ErrorKeys.auth.refreshTokenInvalid);
    // ...and the legitimate session is unaffected.
    const again = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", `refresh_token=${current}`)
      .expect(200);
    const latest = cookieValue(again, "refresh_token")!;

    // Later, it is theft: the replay revokes the whole family, legitimate token included.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 60_000);
    const replay = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", `refresh_token=${stolen}`);
    expect(replay.status).toBe(401);
    expect(replay.body.errorCode).toBe(ErrorKeys.auth.refreshTokenReused);

    await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", `refresh_token=${latest}`)
      .expect(401);
  });

  it("logout works without a valid access token and revokes the refresh token", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send(registration())
      .expect(201);
    const refresh = cookieValue(res, "refresh_token")!;

    const out = await request(app)
      .post("/api/auth/logout")
      .set("Cookie", `refresh_token=${refresh}`);
    expect(out.status).toBe(200);
    expect(cookies(out).some((c) => c.startsWith("access_token=;"))).toBe(true);

    await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", `refresh_token=${refresh}`)
      .expect(401);
  });

  it("blocking a user ends their sessions immediately", async () => {
    const { agent, body } = await signUp(app);
    const { agent: admin } = await signInAdmin(app);

    await admin.patch(`/api/users/block/${body.username}`).expect(200);

    const me = await agent.get("/api/auth/me");
    expect(me.status).toBe(403);
    expect(me.body.errorCode).toBe(ErrorKeys.auth.accountBlocked);
    await agent.post("/api/auth/refresh").expect(401);
  });

  // A block is often the answer to a stolen session: unblocking the account
  // must not hand that session back. The user signs in again instead.
  it("an unblock does not bring back the sessions the block ended", async () => {
    const { agent, body } = await signUp(app);
    const { agent: admin } = await signInAdmin(app);
    await admin.patch(`/api/users/block/${body.username}`).expect(200);
    await admin.patch(`/api/users/unblock/${body.username}`).expect(200);

    const me = await agent.get("/api/auth/me");
    expect(me.status).toBe(401);
    expect(me.body.errorCode).toBe(ErrorKeys.auth.sessionEnded);
    await agent.post("/api/auth/refresh").expect(401);

    const fresh = request.agent(app);
    await fresh
      .post("/api/auth/login")
      .send({ username: body.username, password: PASSWORD })
      .expect(200);
    await fresh.get("/api/auth/me").expect(200);
  });
});

describe("refresh tokens stored while sessions were ending", () => {
  // A refresh that runs at the same moment as a block (or a password change)
  // can store its new refresh token just after the "revoke all" committed.
  // Bumping the session version without revoking stands in for that token.
  it("cannot outlive the block, even after an unblock", async () => {
    const { agent, user } = await signUp(app);
    await User.updateOne({ _id: user.id }, { $inc: { sessionVersion: 1 } });

    const res = await agent.post("/api/auth/refresh");
    expect(res.status).toBe(401);
    expect(res.body.errorCode).toBe(ErrorKeys.auth.refreshTokenInvalid);
  });
});

describe("change password", () => {
  it("requires the current password", async () => {
    const { agent } = await signUp(app);
    const res = await agent.post("/api/auth/change-password").send({
      currentPassword: "Wrong!pass1",
      newPassword: "N3w!password",
      confirmNewPassword: "N3w!password",
    });
    expect(res.status).toBe(400);
    expect(res.body.errorCode).toBe(ErrorKeys.auth.currentPasswordIncorrect);
  });

  it("changes the password and signs out other sessions", async () => {
    const { agent, body } = await signUp(app);
    const otherDevice = request.agent(app);
    await otherDevice
      .post("/api/auth/login")
      .send({ username: body.username, password: PASSWORD })
      .expect(200);

    await agent
      .post("/api/auth/change-password")
      .send({
        currentPassword: PASSWORD,
        newPassword: "N3w!password",
        confirmNewPassword: "N3w!password",
      })
      .expect(200);

    await agent.get("/api/auth/me").expect(200); // this session keeps working
    await agent.post("/api/auth/refresh").expect(200); // and can refresh
    await agent.get("/api/auth/me").expect(200);
    await otherDevice.post("/api/auth/refresh").expect(401);
    await request(app)
      .post("/api/auth/login")
      .send({ username: body.username, password: PASSWORD })
      .expect(401);
    await request(app)
      .post("/api/auth/login")
      .send({ username: body.username, password: "N3w!password" })
      .expect(200);
  });
});
