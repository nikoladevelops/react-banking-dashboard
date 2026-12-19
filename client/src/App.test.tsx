import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { queryClient } from "./api/queryClient";
import App from "./App";
import { API, HttpResponse, customer, http, ok, server } from "./test/server";

const renderApp = () =>
  render(
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>,
  );

describe("App", () => {
  it("offers a retry when the bank cannot be reached, instead of signing out", async () => {
    server.use(http.get(`${API}/auth/me`, () => HttpResponse.error()));
    renderApp();
    expect(
      await screen.findByText("We cannot reach the bank right now."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Login" }),
    ).not.toBeInTheDocument();

    server.use(http.get(`${API}/auth/me`, () => ok(customer)));
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(
      await screen.findByRole("link", { name: "Profile" }),
    ).toBeInTheDocument();
  });

  it("closes the mobile menu on any navigation, footer links included", async () => {
    server.use(http.get(`${API}/auth/me`, () => ok(customer)));
    const user = userEvent.setup();
    renderApp();
    const menu = await screen.findByRole("button", { name: "Menu" });
    await user.click(menu);
    expect(menu).toHaveAttribute("aria-expanded", "true");

    await user.click(screen.getByRole("link", { name: "About" }));
    expect(
      await screen.findByRole("heading", { level: 1, name: /About/ }),
    ).toBeInTheDocument();
    expect(menu).toHaveAttribute("aria-expanded", "false");
  });
});
