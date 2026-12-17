import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../test/render";
import { API, customer, fail, http, ok, server } from "../test/server";
import { useUserStore } from "../userStore";
import Login from "./Login";

describe("Login", () => {
  it("validates required fields before calling the API", async () => {
    const { user } = renderWithProviders(<Login />);
    await user.click(screen.getByRole("button", { name: "Login" }));
    expect(await screen.findByText("Username is required")).toBeInTheDocument();
    expect(screen.getByText("Password is required")).toBeInTheDocument();
  });

  it("shows the translated API error for wrong credentials", async () => {
    server.use(
      http.post(`${API}/auth/login`, () =>
        fail(401, "auth.invalidCredentials"),
      ),
    );
    const { user } = renderWithProviders(<Login />);

    await user.type(screen.getByLabelText("Username"), "maria");
    await user.type(screen.getByLabelText("Password"), "wrong-password");
    await user.click(screen.getByRole("button", { name: "Login" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Wrong username or password",
    );
    expect(useUserStore.getState().user).toBeNull();
  });

  it("explains a lockout", async () => {
    server.use(
      http.post(`${API}/auth/login`, () => fail(429, "auth.accountLocked")),
    );
    const { user } = renderWithProviders(<Login />);

    await user.type(screen.getByLabelText("Username"), "maria");
    await user.type(screen.getByLabelText("Password"), "whatever!1");
    await user.click(screen.getByRole("button", { name: "Login" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /locked for 15 minutes/,
    );
  });

  it("stores the session user on success", async () => {
    let body: unknown;
    server.use(
      http.post(`${API}/auth/login`, async ({ request }) => {
        body = await request.json();
        return ok(customer);
      }),
    );
    const { user } = renderWithProviders(<Login />);

    await user.type(screen.getByLabelText("Username"), "maria");
    await user.type(screen.getByLabelText("Password"), "Str0ng!pass");
    await user.click(screen.getByRole("button", { name: "Login" }));

    await vi.waitFor(() =>
      expect(useUserStore.getState().user).toEqual(customer),
    );
    expect(body).toEqual({ username: "maria", password: "Str0ng!pass" });
  });
});
