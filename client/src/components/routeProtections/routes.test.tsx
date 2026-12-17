import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import AppRoutes from "../../AppRoutes";
import { renderWithProviders } from "../../test/render";
import {
  API,
  admin,
  customer,
  http,
  ok,
  page,
  server,
} from "../../test/server";

describe("route guards", () => {
  it("sends guests from protected pages to the login page", async () => {
    renderWithProviders(<AppRoutes />, { route: "/profile", user: null });
    expect(
      await screen.findByRole("heading", { name: "Login" }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent("/login");
  });

  it("hides the admin area from customers behind a 404", () => {
    renderWithProviders(<AppRoutes />, { route: "/admin", user: customer });
    expect(screen.getByText("Page not found")).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent("/admin");
  });

  it("sends logged-in users away from the login page", async () => {
    renderWithProviders(<AppRoutes />, { route: "/login", user: customer });
    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent("/profile"),
    );
    expect(
      await screen.findByRole("heading", { name: "Hello, maria" }),
    ).toBeInTheDocument();
  });

  it("sends admins to the admin dashboard after login", async () => {
    server.use(
      http.get(`${API}/admin/stats`, () =>
        ok({
          users: { total: 1, blocked: 0, admins: 1 },
          accounts: { active: 0, frozen: 0, closed: 0 },
          pendingTransfers: 0,
          balancesByCurrency: [],
        }),
      ),
      http.get(`${API}/admin/transactions/pending`, () => page([])),
      http.get(`${API}/admin/reconciliation`, () =>
        ok({
          checkedAccounts: 0,
          mismatches: [],
          checkedAt: "2026-03-01T10:00:00.000Z",
        }),
      ),
      http.get(`${API}/admin/audit-log`, () => page([])),
      http.get(`${API}/users`, () => page([])),
    );
    renderWithProviders(<AppRoutes />, { route: "/login", user: admin });
    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent("/admin"),
    );
    expect(
      await screen.findByRole("heading", { name: "Admin dashboard" }),
    ).toBeInTheDocument();
  });
});
