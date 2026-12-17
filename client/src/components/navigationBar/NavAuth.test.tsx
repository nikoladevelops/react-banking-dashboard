import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../../test/render";
import { admin, customer } from "../../test/server";
import NavAuth from "./NavAuth";

describe("NavAuth", () => {
  it("offers register and login to guests", () => {
    renderWithProviders(<NavAuth />, { user: null });
    expect(screen.getByRole("link", { name: "Register" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Login" })).toBeInTheDocument();
  });

  it("does not show the admin link to customers", () => {
    renderWithProviders(<NavAuth />, { user: customer });
    expect(screen.getByRole("link", { name: "Profile" })).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Admin" }),
    ).not.toBeInTheDocument();
  });

  it("shows the admin link to admins", () => {
    renderWithProviders(<NavAuth />, { user: admin });
    expect(screen.getByRole("link", { name: "Admin" })).toHaveAttribute(
      "href",
      "/admin",
    );
  });
});
