import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../../test/render";
import { API, admin, http, ok, server } from "../../test/server";
import { ReconciliationPanel } from "./ReconciliationPanel";

describe("ReconciliationPanel", () => {
  it("shows where the money is and explains every problem", async () => {
    server.use(
      http.get(`${API}/admin/reconciliation`, () =>
        ok({
          ok: false,
          checkedAccounts: 4,
          checkedTransactions: 9,
          mismatches: [
            {
              accountId: "a1",
              accountNumber: "BG18KSTR96611012345678",
              currency: "EUR",
              balance: 1_000,
              expected: 900,
              difference: 100,
            },
          ],
          problems: [
            {
              kind: "closedAccountHoldsMoney",
              accountNumber: "BG18KSTR96611012345678",
              currency: "EUR",
              balance: 1_000,
            },
            {
              kind: "pendingCountMismatch",
              accountNumber: "BG18KSTR96611012345678",
              recorded: 2,
              actual: 1,
            },
          ],
          currencies: [
            {
              currency: "EUR",
              deposited: 5_000,
              inAccounts: 4_100,
              held: 800,
              balanced: false,
            },
          ],
          checkedAt: "2026-03-01T10:00:00.000Z",
        }),
      ),
    );
    renderWithProviders(<ReconciliationPanel />, { user: admin });

    const alert = await screen.findByRole("alert");
    expect(
      within(alert).getByText("1 account(s) do not match their history!"),
    ).toBeInTheDocument();
    expect(
      within(alert).getByText(
        "Closed account BG18 KSTR 9661 1012 3456 78 still holds €10.00",
      ),
    ).toBeInTheDocument();
    expect(
      within(alert).getByText(
        "BG18 KSTR 9661 1012 3456 78 counts 2 transfers waiting for approval, its history has 1",
      ),
    ).toBeInTheDocument();

    const eur = screen.getByRole("row", { name: /EUR/ });
    expect(within(eur).getByText("Does not add up")).toBeInTheDocument();
    expect(within(eur).getByText("€50.00")).toBeInTheDocument();
    expect(within(eur).getByText("€41.00")).toBeInTheDocument();
    expect(within(eur).getByText("€8.00")).toBeInTheDocument();
    expect(
      screen.getByText("4 accounts and 9 transactions checked."),
    ).toBeInTheDocument();
  });
});
