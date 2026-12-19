import { act, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { queryClient } from "../../api/queryClient";
import { renderWithProviders } from "../../test/render";
import {
  API,
  customer,
  http,
  makeAccount,
  makeTransaction,
  page,
  server,
} from "../../test/server";
import { Transactions } from "./Transactions";

describe("Transactions", () => {
  it("signs amounts by direction and labels deposits and pending transfers", async () => {
    server.use(
      http.get(`${API}/transactions`, () =>
        page([
          makeTransaction({
            id: "t1",
            title: "Rent",
            direction: "outgoing",
            amount: 50_000,
          }),
          makeTransaction({
            id: "t2",
            title: "Salary",
            direction: "incoming",
            amount: 250_000,
          }),
          makeTransaction({
            id: "t3",
            type: "deposit",
            title: "Cash",
            direction: "incoming",
            amount: 1000,
          }),
          makeTransaction({
            id: "t4",
            title: "Car",
            status: "pending",
            amount: 1_500_000,
          }),
          makeTransaction({
            id: "t5",
            title: "Boat",
            amount: 7_000_000,
            status: "rejected",
            rejectionReason: "Suspicious",
          }),
        ]),
      ),
    );
    renderWithProviders(<Transactions />, { user: customer });

    expect(await screen.findByText("-€500.00")).toBeInTheDocument();
    expect(screen.getByText("+€2,500.00")).toBeInTheDocument();
    expect(screen.getByText("Cash deposit")).toBeInTheDocument();
    expect(screen.getByText("Waiting for approval")).toBeInTheDocument();
    expect(screen.getByText("Rejected: Suspicious")).toBeInTheDocument();
  });

  it("filters by account", async () => {
    const requested: (string | null)[] = [];
    server.use(
      http.get(`${API}/accounts`, () =>
        page([makeAccount({ id: "acc9", name: "Savings" })]),
      ),
      http.get(`${API}/transactions`, ({ request }) => {
        requested.push(new URL(request.url).searchParams.get("accountId"));
        return page([]);
      }),
    );
    const { user } = renderWithProviders(<Transactions />, { user: customer });

    await screen.findByText("No transactions yet.");
    await user.selectOptions(
      screen.getByLabelText("Account"),
      await screen.findByRole("option", { name: "Savings" }),
    );

    await vi.waitFor(() => expect(requested).toContain("acc9"));
  });

  it("goes back to all accounts when the filtered account is closed", async () => {
    let accounts = [
      makeAccount(),
      makeAccount({
        id: "acc2",
        name: "Savings",
        accountNumber: "BG47KSTR96611087654321",
      }),
    ];
    const requested: (string | null)[] = [];
    server.use(
      http.get(`${API}/accounts`, () => page(accounts)),
      http.get(`${API}/transactions`, ({ request }) => {
        requested.push(new URL(request.url).searchParams.get("accountId"));
        return page([]);
      }),
    );
    const { user } = renderWithProviders(<Transactions />, { user: customer });
    const filter = screen.getByLabelText("Account");
    await user.selectOptions(
      filter,
      await within(filter).findByRole("option", { name: "Savings" }),
    );
    expect(filter).toHaveValue("acc2");

    accounts = [makeAccount()];
    await act(() => queryClient.invalidateQueries());
    await waitFor(() => expect(filter).toHaveValue(""));
    await waitFor(() => expect(requested.at(-1)).toBeNull());
  });
});
