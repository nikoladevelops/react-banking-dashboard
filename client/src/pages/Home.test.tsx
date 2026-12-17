import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import AppRoutes from "../AppRoutes";
import { renderWithProviders } from "../test/render";

describe("Home", () => {
  it("starts registration with the email from the hero box", async () => {
    const { user } = renderWithProviders(<AppRoutes />, { route: "/" });

    await user.type(
      screen.getByLabelText("Email address"),
      "maria@example.com",
    );
    await user.click(screen.getByRole("button", { name: "Open an account" }));

    expect(
      await screen.findByRole("heading", { name: "Register" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^Email/)).toHaveValue("maria@example.com");
  });

  it("asks for a valid email instead of pretending to sign up", async () => {
    const { user } = renderWithProviders(<AppRoutes />, { route: "/" });

    await user.type(screen.getByLabelText("Email address"), "not-an-email");
    await user.click(screen.getByRole("button", { name: "Open an account" }));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Please enter a valid email address.",
    );
    expect(screen.getByTestId("location")).toHaveTextContent(/^\/$/);
  });
});
