import { describe, expect, it } from "vitest";
import {
  API,
  HttpResponse,
  customer,
  fail,
  http,
  ok,
  server,
} from "./test/server";
import { useUserStore } from "./userStore";

describe("fetchUser", () => {
  it("signs out when there is no valid session", async () => {
    await useUserStore.getState().fetchUser();
    expect(useUserStore.getState()).toMatchObject({
      user: null,
      sessionCheckFailed: false,
    });
  });

  it("signs out a blocked user", async () => {
    server.use(
      http.get(`${API}/auth/me`, () => fail(403, "auth.accountBlocked")),
    );
    await useUserStore.getState().fetchUser();
    expect(useUserStore.getState().user).toBeNull();
  });

  it.each([
    ["unreachable", () => HttpResponse.error()],
    ["failing", () => fail(503, "server.busy")],
  ])("does not sign out when the server is %s", async (_, response) => {
    server.use(http.get(`${API}/auth/me`, response));
    await useUserStore.getState().fetchUser();
    expect(useUserStore.getState()).toMatchObject({
      user: undefined,
      sessionCheckFailed: true,
    });
  });

  it("loads the user", async () => {
    server.use(http.get(`${API}/auth/me`, () => ok(customer)));
    await useUserStore.getState().fetchUser();
    expect(useUserStore.getState().user).toEqual(customer);
  });
});
