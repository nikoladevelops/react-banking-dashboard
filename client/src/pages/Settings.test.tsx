import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../test/render";
import { API, customer, fail, http, ok, server } from "../test/server";
import type { UserProfile } from "../types/api";
import Settings from "./Settings";

const profile: UserProfile = {
  ...customer,
  isBlocked: false,
  egnMasked: "••••••1234",
  identityDocMasked: "•••••6789",
  fullNameCyrillic: "Мария Иванова",
  fullNameLatin: "Maria Ivanova",
  email: "maria@example.com",
  phone: "+359888123456",
  address: "1 Vitosha Blvd, Sofia",
  createdAt: "2026-01-10T10:00:00.000Z",
  updatedAt: "2026-01-10T10:00:00.000Z",
};

describe("Settings", () => {
  it("shows personal details with masked identifiers", async () => {
    server.use(http.get(`${API}/users/u1`, () => ok(profile)));
    renderWithProviders(<Settings />, { user: customer });

    expect(await screen.findByText("••••••1234")).toBeInTheDocument();
    expect(screen.getByText("Maria Ivanova")).toBeInTheDocument();
    expect(screen.getByText("Active")).toBeInTheDocument();
  });

  it("changes the password and reports a wrong current password on its field", async () => {
    let attempts = 0;
    server.use(
      http.get(`${API}/users/u1`, () => ok(profile)),
      http.post(`${API}/auth/change-password`, () =>
        ++attempts === 1
          ? fail(400, "auth.currentPasswordIncorrect", [
              {
                path: "currentPassword",
                errorKey: "auth.currentPasswordIncorrect",
              },
            ])
          : ok(null),
      ),
    );
    const { user } = renderWithProviders(<Settings />, { user: customer });

    await user.type(screen.getByLabelText(/^Current password/), "Wrong!pass1");
    await user.type(screen.getByLabelText(/^New password/), "N3w!password");
    await user.type(
      screen.getByLabelText(/^Confirm new password/),
      "N3w!password",
    );
    await user.click(screen.getByRole("button", { name: "Update password" }));
    expect(
      await screen.findByText("Current password is incorrect"),
    ).toBeInTheDocument();

    await user.clear(screen.getByLabelText(/^Current password/));
    await user.type(screen.getByLabelText(/^Current password/), "Str0ng!pass");
    await user.click(screen.getByRole("button", { name: "Update password" }));
    expect(await screen.findByText(/Password changed/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^New password/)).toHaveValue("");
  });
});
