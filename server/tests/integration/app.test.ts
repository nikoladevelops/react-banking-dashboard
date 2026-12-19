import request from "supertest";
import { describe, expect, it } from "vitest";
import { ErrorKeys } from "../../src/constants/errorKeys.js";
import { testApp } from "../helpers/api.js";
import { useTestDatabase } from "../helpers/db.js";

useTestDatabase();
const app = testApp();

describe("app basics", () => {
  it("serves health and readiness probes", async () => {
    await request(app)
      .get("/api/health")
      .expect(200, { success: true, data: { status: "ok" } });
    await request(app).get("/api/ready").expect(200);
  });

  it("exposes the public client configuration without authentication", async () => {
    const res = await request(app).get("/api/config").expect(200);
    expect(res.body.data).toEqual({
      largeTransferThresholdCents: expect.any(Number),
      maxAccountsPerUser: expect.any(Number),
      currencies: ["EUR", "USD", "GBP"],
    });
  });

  it("sets security headers and a request id", async () => {
    const res = await request(app).get("/api/health");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-frame-options"]).toBe("SAMEORIGIN");
    expect(res.headers["x-powered-by"]).toBeUndefined();
    expect(res.headers["x-request-id"]).toMatch(/^[\w-]+$/);
    // Balances and personal data are never stored by a browser cache.
    expect(res.headers["cache-control"]).toBe("no-store");
  });

  it("allows the configured frontend origin with credentials, and no other", async () => {
    const allowed = await request(app)
      .get("/api/health")
      .set("Origin", "http://localhost:5173");
    expect(allowed.headers["access-control-allow-origin"]).toBe(
      "http://localhost:5173",
    );
    expect(allowed.headers["access-control-allow-credentials"]).toBe("true");

    const other = await request(app)
      .get("/api/health")
      .set("Origin", "https://evil.example");
    expect(other.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("refuses changes sent from pages it does not serve, before any route runs", async () => {
    const forged = await request(app)
      .post("/api/auth/login")
      .set("Origin", "https://evil.example")
      .send({ username: "anyone", password: "whatever" });
    expect(forged.status).toBe(403);
    expect(forged.body.errorCode).toBe(ErrorKeys.auth.untrustedOrigin);

    // Reads, the real frontend and clients that send no Origin all pass.
    await request(app)
      .get("/api/health")
      .set("Origin", "https://evil.example")
      .expect(200);
    for (const origin of ["http://localhost:5173", undefined]) {
      const req = request(app).post("/api/auth/login");
      if (origin) req.set("Origin", origin);
      const res = await req.send({ username: "anyone", password: "whatever" });
      expect(res.status).toBe(401);
    }
  });

  it("answers unknown routes and bad JSON with error keys", async () => {
    const missing = await request(app).get("/api/nope");
    expect(missing.status).toBe(404);
    expect(missing.body.errorCode).toBe(ErrorKeys.server.routeNotFound);

    const badJson = await request(app)
      .post("/api/auth/login")
      .set("Content-Type", "application/json")
      .send('{"username": ');
    expect(badJson.status).toBe(400);
    expect(badJson.body.errorCode).toBe(ErrorKeys.validation.invalidJson);
  });

  it("rate limits failed authentication attempts per IP", async () => {
    const limited = testApp({ rateLimit: { authMax: 3 } });
    for (let i = 0; i < 3; i++) {
      await request(limited)
        .post("/api/auth/login")
        .send({ username: "x", password: "y" })
        .expect(401);
    }
    const res = await request(limited)
      .post("/api/auth/login")
      .send({ username: "x", password: "y" });
    expect(res.status).toBe(429);
    expect(res.body.errorCode).toBe(ErrorKeys.auth.tooManyAttempts);
  });
});
