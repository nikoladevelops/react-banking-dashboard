import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../test/render";
import {
  API,
  admin,
  fail,
  http,
  makeTransaction,
  ok,
  page,
  server,
} from "../test/server";
import AdminDashboard from "./AdminDashboard";

function adminApi(
  pending = [
    makeTransaction({
      id: "p1",
      title: "Car",
      status: "pending",
      amount: 1_500_000,
    }),
  ],
) {
  server.use(
    http.get(`${API}/admin/stats`, () =>
      ok({
        users: { total: 12, blocked: 1, admins: 1 },
        accounts: { active: 20, frozen: 2, closed: 3 },
        pendingTransfers: pending.length,
        balancesByCurrency: [
          { currency: "EUR", total: 9_000_000, accounts: 20 },
        ],
      }),
    ),
    http.get(`${API}/admin/transactions/pending`, () => page(pending)),
    http.get(`${API}/admin/reconciliation`, () =>
      ok({
        ok: true,
        checkedAccounts: 25,
        checkedTransactions: 140,
        mismatches: [],
        problems: [],
        currencies: [
          {
            currency: "EUR",
            deposited: 10_200_000,
            inAccounts: 9_000_000,
            held: 1_200_000,
            balanced: true,
          },
        ],
        checkedAt: "2026-03-01T10:00:00.000Z",
      }),
    ),
    http.get(`${API}/admin/audit-log`, () =>
      page([
        {
          id: "l1",
          actor: "a1",
          actorUsername: "admin",
          action: "deposit.booked",
          targetType: "account",
          targetId: "65f0c0ffee0000000000abcd",
          details: {},
          createdAt: "2026-03-01T09:00:00.000Z",
        },
      ]),
    ),
    http.get(`${API}/users`, () => page([])),
  );
}

describe("AdminDashboard", () => {
  it("shows stats, the ledger check and the audit log", async () => {
    adminApi();
    renderWithProviders(<AdminDashboard />, { user: admin });

    const holdings = await screen.findByText("Holdings in EUR");
    expect(holdings.parentElement).toHaveTextContent("€90,000.00");
    expect(
      await screen.findByText("✓ All 25 balances match their history."),
    ).toBeInTheDocument();
    // The proof behind it: cash in = in accounts + held for approval.
    expect(screen.getByRole("row", { name: /EUR/ })).toHaveTextContent(
      "€102,000.00€90,000.00€12,000.00",
    );
    expect(await screen.findByText(/booked a deposit/)).toBeInTheDocument();
  });

  it("approves a pending transfer", async () => {
    let approved = false;
    adminApi();
    server.use(
      http.post(`${API}/admin/transactions/p1/approve`, () => {
        approved = true;
        return ok(makeTransaction({ id: "p1", status: "completed" }));
      }),
    );
    const { user } = renderWithProviders(<AdminDashboard />, { user: admin });

    const row = (await screen.findByText("Car")).closest("li")!;
    expect(within(row).getByText("€15,000.00")).toBeInTheDocument();
    await user.click(within(row).getByRole("button", { name: "Approve" }));

    expect(await screen.findByText("Transfer approved")).toBeInTheDocument();
    expect(approved).toBe(true);
  });

  it("explains why an admin cannot approve their own transfer", async () => {
    adminApi();
    server.use(
      http.post(`${API}/admin/transactions/p1/approve`, () =>
        fail(403, "transactions.cannotReviewOwn"),
      ),
    );
    const { user } = renderWithProviders(<AdminDashboard />, { user: admin });

    await user.click(await screen.findByRole("button", { name: "Approve" }));
    expect(
      await screen.findByText(
        "You cannot review a transfer from or to your own accounts",
      ),
    ).toBeInTheDocument();
  });

  it("rejects a transfer with a reason", async () => {
    let reason: unknown;
    adminApi();
    server.use(
      http.post(`${API}/admin/transactions/p1/reject`, async ({ request }) => {
        reason = ((await request.json()) as { reason: string }).reason;
        return ok(makeTransaction({ id: "p1", status: "rejected" }));
      }),
    );
    const { user } = renderWithProviders(<AdminDashboard />, { user: admin });

    await user.click(await screen.findByRole("button", { name: "Reject" }));
    const dialog = screen.getByRole("dialog", { name: "Reject transfer" });
    await user.click(
      within(dialog).getByRole("button", { name: "Reject transfer" }),
    );
    expect(
      within(dialog).getByText("Give a reason of 3-200 characters"),
    ).toBeInTheDocument();

    await user.type(
      within(dialog).getByLabelText(/^Reason/),
      "Looks like fraud",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Reject transfer" }),
    );

    expect(
      await screen.findByText("Transfer rejected and refunded"),
    ).toBeInTheDocument();
    expect(reason).toBe("Looks like fraud");
  });
});
