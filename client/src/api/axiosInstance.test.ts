import { afterEach, describe, expect, it, vi } from "vitest";
import { API, fail, http, ok, server } from "../test/server";
import api, { setSessionExpiredHandler } from "./axiosInstance";

afterEach(() => setSessionExpiredHandler(null));

describe("silent session refresh", () => {
  it("refreshes an expired access token and retries the request once", async () => {
    let session = "expired";
    let refreshes = 0;
    server.use(
      http.get(`${API}/accounts`, () =>
        session === "fresh" ? ok(["account"]) : fail(401, "auth.tokenExpired"),
      ),
      http.post(`${API}/auth/refresh`, () => {
        refreshes++;
        session = "fresh";
        return ok({ id: "u1" });
      }),
    );

    const res = await api.get("/accounts");

    expect(res.data.data).toEqual(["account"]);
    expect(refreshes).toBe(1);
  });

  it("uses a single refresh for requests that fail at the same time", async () => {
    let session = "expired";
    let refreshes = 0;
    server.use(
      http.get(`${API}/accounts`, () =>
        session === "fresh" ? ok("accounts") : fail(401, "auth.tokenMissing"),
      ),
      http.get(`${API}/transactions`, () =>
        session === "fresh"
          ? ok("transactions")
          : fail(401, "auth.tokenMissing"),
      ),
      http.post(`${API}/auth/refresh`, async () => {
        refreshes++;
        await new Promise((resolve) => setTimeout(resolve, 20));
        session = "fresh";
        return ok({ id: "u1" });
      }),
    );

    const results = await Promise.all([
      api.get("/accounts"),
      api.get("/transactions"),
      api.get("/accounts"),
    ]);

    expect(results.map((r) => r.data.data)).toEqual([
      "accounts",
      "transactions",
      "accounts",
    ]);
    expect(refreshes).toBe(1);
  });

  it("ends the session when the refresh token is rejected too", async () => {
    const onExpired = vi.fn();
    setSessionExpiredHandler(onExpired);
    server.use(
      http.get(`${API}/accounts`, () => fail(401, "auth.tokenExpired")),
    );

    await expect(api.get("/accounts")).rejects.toMatchObject({
      response: { status: 401 },
    });
    expect(onExpired).toHaveBeenCalledExactlyOnceWith("toasts.sessionExpired");
  });

  it("keeps the session when another tab refreshed it a moment earlier", async () => {
    const onExpired = vi.fn();
    setSessionExpiredHandler(onExpired);
    let cookies = "expired";
    server.use(
      http.get(`${API}/accounts`, () =>
        cookies === "fresh" ? ok(["account"]) : fail(401, "auth.tokenExpired"),
      ),
      http.post(`${API}/auth/refresh`, () => {
        // The other tab's refresh won: its new cookies are in the browser now,
        // and the token this tab presented was just rotated.
        cookies = "fresh";
        return fail(401, "auth.refreshTokenInvalid");
      }),
    );

    const res = await api.get("/accounts");

    expect(res.data.data).toEqual(["account"]);
    expect(onExpired).not.toHaveBeenCalled();
  });

  it("keeps the session when the refresh fails for a server reason", async () => {
    const onExpired = vi.fn();
    setSessionExpiredHandler(onExpired);
    server.use(
      http.get(`${API}/accounts`, () => fail(401, "auth.tokenExpired")),
      http.post(`${API}/auth/refresh`, () =>
        fail(503, "server.databaseUnavailable"),
      ),
    );

    await expect(api.get("/accounts")).rejects.toMatchObject({
      response: { status: 401 },
    });
    expect(onExpired).not.toHaveBeenCalled();
  });

  it("ends the session when an admin blocked the account meanwhile", async () => {
    const onExpired = vi.fn();
    setSessionExpiredHandler(onExpired);
    server.use(
      http.get(`${API}/accounts`, () => fail(403, "auth.accountBlocked")),
    );

    await expect(api.get("/accounts")).rejects.toMatchObject({
      response: { status: 403 },
    });
    expect(onExpired).toHaveBeenCalledExactlyOnceWith(
      "errors.auth.accountBlocked",
    );
  });

  it("leaves a blocked user's login error to the login form", async () => {
    const onExpired = vi.fn();
    setSessionExpiredHandler(onExpired);
    server.use(
      http.post(`${API}/auth/login`, () => fail(403, "auth.accountBlocked")),
    );

    await expect(api.post("/auth/login", {})).rejects.toBeDefined();
    expect(onExpired).not.toHaveBeenCalled();
  });

  it("never refreshes for login failures or other errors", async () => {
    const refresh = vi.fn(() => ok(null));
    server.use(
      http.post(`${API}/auth/refresh`, refresh),
      http.post(`${API}/auth/login`, () =>
        fail(401, "auth.invalidCredentials"),
      ),
      http.get(`${API}/admin/stats`, () =>
        fail(403, "auth.forbiddenAccessToResource"),
      ),
    );

    await expect(api.post("/auth/login", {})).rejects.toBeDefined();
    await expect(api.get("/admin/stats")).rejects.toBeDefined();
    expect(refresh).not.toHaveBeenCalled();
  });
});
