import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../test/render";
import {
  API,
  admin,
  fail,
  http,
  makeAccount,
  makeTransaction,
  ok,
  server,
} from "../../test/server";
import { DepositModal } from "./DepositModal";

describe("DepositModal", () => {
  it("retries with the same idempotency key, so cash is never booked twice", async () => {
    const keys: (string | null)[] = [];
    const bodies: unknown[] = [];
    server.use(
      http.post(`${API}/admin/accounts/acc1/deposit`, async ({ request }) => {
        keys.push(request.headers.get("Idempotency-Key"));
        bodies.push(await request.json());
        // The first attempt hits a busy server; nothing was booked.
        return keys.length === 1
          ? fail(503, "server.busy")
          : ok(makeTransaction({ type: "deposit" }), undefined, {
              status: 201,
            });
      }),
    );
    const onClose = vi.fn();
    const { user } = renderWithProviders(
      <DepositModal account={makeAccount()} onClose={onClose} />,
      { user: admin },
    );

    await user.type(screen.getByLabelText(/Amount/), "1 250,50");
    await user.click(screen.getByRole("button", { name: "Book deposit" }));
    expect(
      await screen.findByText(/The bank is very busy right now/),
    ).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Book deposit" }));
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());

    expect(keys).toHaveLength(2);
    expect(keys[0]).toMatch(/^[A-Za-z0-9_-]{8,100}$/);
    expect(keys[1]).toBe(keys[0]);
    expect(bodies[0]).toEqual({ amount: "1250.50", title: "Cash deposit" });
  });

  it("says back the amount it will book", async () => {
    const { user } = renderWithProviders(
      <DepositModal account={makeAccount()} onClose={vi.fn()} />,
      { user: admin },
    );
    await user.type(screen.getByLabelText(/Amount/), "1 250,50");
    expect(
      screen.getByText("€1,250.50 will be added to the account"),
    ).toBeInTheDocument();
  });
});
