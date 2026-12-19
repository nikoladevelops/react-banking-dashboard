import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../test/render";
import { API, customer, fail, http, ok, server } from "../test/server";
import { useUserStore } from "../userStore";
import Register from "./Register";

async function fillValidForm(
  user: ReturnType<typeof renderWithProviders>["user"],
) {
  await user.type(screen.getByLabelText(/^Username/), "maria.ivanova");
  await user.type(screen.getByLabelText(/^Password/), "Str0ng!pass");
  await user.type(screen.getByLabelText(/^Confirm Password/), "Str0ng!pass");
  await user.type(screen.getByLabelText(/^EGN/), "8001011234");
  await user.type(
    screen.getByLabelText(/^Full Name \(Cyrillic\)/),
    "Мария Иванова",
  );
  await user.type(
    screen.getByLabelText(/^Full Name \(Latin\)/),
    "Maria Ivanova",
  );
  await user.type(screen.getByLabelText(/^Email/), "maria@example.com");
  await user.type(screen.getByLabelText(/^Phone/), "+359888123456");
  await user.type(screen.getByLabelText(/^Address/), "1 Vitosha Blvd, Sofia");
}

describe("Register", () => {
  it("applies the same password rule as the API", async () => {
    const { user } = renderWithProviders(<Register />);
    await user.type(screen.getByLabelText(/^Password/), "password");
    await user.tab();
    expect(
      await screen.findByText(
        /At least 8 characters \(max 72 bytes\), including a special character/,
      ),
    ).toBeInTheDocument();
  });

  it("shows API field errors next to the matching input", async () => {
    server.use(
      http.post(`${API}/auth/register`, () =>
        fail(409, "users.egnAlreadyTaken", [
          { path: "egn", errorKey: "users.egnAlreadyTaken" },
        ]),
      ),
    );
    const { user } = renderWithProviders(<Register />);
    await fillValidForm(user);
    await user.click(screen.getByRole("button", { name: "Register" }));

    expect(
      await screen.findByText("This EGN is already registered"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^EGN/)).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });

  it("registers, without sending an empty identity document", async () => {
    let body: Record<string, unknown> = {};
    server.use(
      http.post(`${API}/auth/register`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return ok(customer, undefined, { status: 201 });
      }),
    );
    const { user } = renderWithProviders(<Register />);
    await fillValidForm(user);
    await user.click(screen.getByRole("button", { name: "Register" }));

    await vi.waitFor(() =>
      expect(useUserStore.getState().user).toEqual(customer),
    );
    expect(body).toMatchObject({
      username: "maria.ivanova",
      egn: "8001011234",
    });
    expect(body).not.toHaveProperty("identityDoc");
  });
});
