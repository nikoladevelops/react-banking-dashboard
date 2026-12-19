import { describe, expect, it } from "vitest";
import { ErrorKeys } from "../../src/constants/errorKeys.js";
import AuditLog from "../../src/models/AuditLog.js";
import { openAccount, signInAdmin, signUp, testApp } from "../helpers/api.js";
import { useTestDatabase } from "../helpers/db.js";

useTestDatabase();
const app = testApp();

describe("profiles", () => {
  it("lets users read their own profile with personal data masked", async () => {
    const { agent, user, body } = await signUp(app, {
      identityDoc: "ab1234567",
    });
    const res = await agent.get(`/api/users/${user.id}`).expect(200);

    expect(res.body.data).toMatchObject({
      username: body.username,
      email: body.email,
      phone: body.phone,
      egnMasked: `••••••${body.egn.slice(-4)}`,
      identityDocMasked: "•••••4567",
    });
    const raw = JSON.stringify(res.body);
    expect(raw).not.toContain(body.egn);
    expect(raw).not.toContain("password");
    expect(raw).not.toContain("egnHash");
  });

  it("returns 403 (not 401) for someone else's profile", async () => {
    const { agent } = await signUp(app);
    const { user: other } = await signUp(app);
    const res = await agent.get(`/api/users/${other.id}`);
    expect(res.status).toBe(403);
    expect(res.body.errorCode).toBe(ErrorKeys.auth.forbiddenAccessToResource);
  });
});

describe("admin-only user management", () => {
  it("is closed to regular users", async () => {
    const { agent, user } = await signUp(app);
    for (const res of [
      await agent.get("/api/users"),
      await agent.get(`/api/users/username/${user.username}`),
      await agent.patch(`/api/users/block/${user.username}`),
      await agent.delete(`/api/users/${user.id}`),
      await agent.get("/api/admin/stats"),
    ]) {
      expect(res.status).toBe(403);
    }
  });

  it("searches by prefix, safely, with pagination", async () => {
    const { agent: admin } = await signInAdmin(app);
    await signUp(app, { username: "petar.one" });
    await signUp(app, { username: "petar.two" });
    await signUp(app, { username: "maria" });

    const res = await admin
      .get("/api/users?username=petar&limit=1")
      .expect(200);
    expect(res.body.meta).toEqual({ limit: 1, offset: 0, total: 2 });

    // Regex metacharacters are literal now (and cannot hang the database).
    const evil = await admin
      .get(`/api/users?username=${encodeURIComponent("(a+)+$")}`)
      .expect(200);
    expect(evil.body.data).toEqual([]);
    const all = await admin
      .get(`/api/users?username=${encodeURIComponent(".*")}`)
      .expect(200);
    expect(all.body.data).toEqual([]);
  });

  it("finds a user by full EGN but not by fragments", async () => {
    const { agent: admin } = await signInAdmin(app);
    const { body } = await signUp(app);

    const exact = await admin.get(`/api/users?egn=${body.egn}`).expect(200);
    expect(
      exact.body.data.map((u: { username: string }) => u.username),
    ).toEqual([body.username]);
    await admin.get(`/api/users?egn=${body.egn.slice(0, 4)}`).expect(400);
  });

  it("updates profile data but not role or password", async () => {
    const { agent: admin } = await signInAdmin(app);
    const { user } = await signUp(app);

    const res = await admin
      .patch(`/api/users/${user.id}`)
      .send({ phone: "+359 2 123 4567" })
      .expect(200);
    expect(res.body.data.phone).toBe("+359 2 123 4567");

    for (const field of ["role", "password", "isBlocked"]) {
      const attempt = await admin
        .patch(`/api/users/${user.id}`)
        .send({ [field]: "admin" });
      expect(attempt.body.errorCode).toBe(ErrorKeys.validation.unknownField);
    }
  });

  it("refuses an email that another user has", async () => {
    const { agent: admin } = await signInAdmin(app);
    const { user } = await signUp(app);
    const { body: other } = await signUp(app);
    const res = await admin
      .patch(`/api/users/${user.id}`)
      .send({ email: other.email });
    expect(res.status).toBe(409);
    expect(res.body.errorCode).toBe(ErrorKeys.users.emailAlreadyTaken);
  });

  it("can create other admins", async () => {
    const { agent: admin } = await signInAdmin(app);
    const res = await admin
      .post("/api/users")
      .send({
        username: "second.admin",
        password: "Str0ng!pass",
        confirmPassword: "Str0ng!pass",
        email: "second@example.com",
        egn: "7001010000",
        fullNameCyrillic: "Втори Админ",
        fullNameLatin: "Second Admin",
        phone: "+359888000000",
        address: "Head office",
        role: "admin",
      })
      .expect(201);
    expect(res.body.data.role).toBe("admin");
  });
});

describe("blocking", () => {
  it("blocks and unblocks, and writes an audit entry for each", async () => {
    const { agent: admin, user: adminUser } = await signInAdmin(app);
    const { user } = await signUp(app);

    await admin.patch(`/api/users/block/${user.username}`).expect(200);
    const again = await admin.patch(`/api/users/block/${user.username}`);
    expect(again.body.errorCode).toBe(ErrorKeys.users.userAlreadyBlocked);
    await admin.patch(`/api/users/unblock/${user.username}`).expect(200);

    const entries = await AuditLog.find().sort({ createdAt: 1 }).lean();
    expect(entries.map((e) => e.action)).toEqual([
      "user.blocked",
      "user.unblocked",
    ]);
    expect(entries[0]).toMatchObject({
      actorUsername: adminUser.username,
      targetType: "user",
    });
  });

  it("does not let admins block themselves", async () => {
    const { agent: admin, user } = await signInAdmin(app);
    const res = await admin.patch(`/api/users/block/${user.username}`);
    expect(res.status).toBe(403);
    expect(res.body.errorCode).toBe(ErrorKeys.auth.cantBlockOwnAccount);
  });
});

describe("deleting users", () => {
  it("refuses to delete customers who have accounts", async () => {
    const { agent: admin } = await signInAdmin(app);
    const { agent, user } = await signUp(app);
    await openAccount(agent);
    const res = await admin.delete(`/api/users/${user.id}`);
    expect(res.status).toBe(409);
    expect(res.body.errorCode).toBe(ErrorKeys.users.hasAccounts);
  });

  it("deletes users without accounts, but never the admin themselves", async () => {
    const { agent: admin, user: self } = await signInAdmin(app);
    const { user } = await signUp(app);
    await admin.delete(`/api/users/${user.id}`).expect(200);
    await admin.get(`/api/users/${user.id}`).expect(404);

    const res = await admin.delete(`/api/users/${self.id}`);
    expect(res.body.errorCode).toBe(ErrorKeys.users.cantDeleteSelf);
  });
});
