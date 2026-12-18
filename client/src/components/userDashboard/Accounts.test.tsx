import userEvent from "@testing-library/user-event";
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../../test/render";
import {
  API,
  customer,
  http,
  makeAccount,
  ok,
  page,
  server,
} from "../../test/server";
import { Accounts } from "./Accounts";

describe("Accounts", () => {
  it("lists accounts with formatted balance, IBAN and status", async () => {
    server.use(
      http.get(`${API}/accounts`, () =>
        page([
          makeAccount(),
          makeAccount({
            id: "acc2",
            name: "Holiday",
            balance: 0,
            status: "frozen",
            currency: "USD",
          }),
        ]),
      ),
    );
    renderWithProviders(<Accounts />, { user: customer });

    const everyday = (
      await screen.findByRole("heading", { name: "Everyday" })
    ).closest("li")!;
    expect(within(everyday).getByText("€1,250.50")).toBeInTheDocument();
    expect(
      within(everyday).getByText("BG18 KSTR 9661 1012 3456 78"),
    ).toBeInTheDocument();
    expect(within(everyday).getByText("Active")).toBeInTheDocument();

    const holiday = screen
      .getByRole("heading", { name: "Holiday" })
      .closest("li")!;
    expect(within(holiday).getByText("Frozen")).toBeInTheDocument();
    expect(
      within(holiday).getByText(/This account is frozen/),
    ).toBeInTheDocument();
  });

  it("only lets empty accounts be closed", async () => {
    server.use(
      http.get(`${API}/accounts`, () =>
        page([
          makeAccount(),
          makeAccount({ id: "acc2", name: "Empty", balance: 0 }),
        ]),
      ),
    );
    renderWithProviders(<Accounts />, { user: customer });

    const funded = (
      await screen.findByRole("heading", { name: "Everyday" })
    ).closest("li")!;
    const empty = screen.getByRole("heading", { name: "Empty" }).closest("li")!;
    const user = userEvent.setup();
    await user.click(within(funded).getByRole("button", { name: "Close" }));
    const refusal = screen.getByRole("dialog", { name: "Close account" });
    expect(
      within(refusal).getByText("Only an empty account can be closed"),
    ).toBeInTheDocument();
    expect(
      within(refusal).queryByRole("button", { name: "Close account" }),
    ).not.toBeInTheDocument();
    await user.click(within(refusal).getByRole("button", { name: "OK" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(within(empty).getByRole("button", { name: "Close" }));
    const confirm = screen.getByRole("dialog", { name: "Close account" });
    expect(
      within(confirm).getByRole("button", { name: "Close account" }),
    ).toBeInTheDocument();
  });

  it("closes an account after confirmation", async () => {
    let closed = false;
    server.use(
      http.get(`${API}/accounts`, () =>
        page([
          makeAccount({ balance: 0, status: closed ? "closed" : "active" }),
        ]),
      ),
      http.delete(`${API}/accounts/acc1`, () => {
        closed = true;
        return ok(makeAccount({ balance: 0, status: "closed" }));
      }),
    );
    const { user } = renderWithProviders(<Accounts />, { user: customer });

    await user.click(await screen.findByRole("button", { name: "Close" }));
    const dialog = screen.getByRole("dialog", { name: "Close account" });
    await user.click(
      within(dialog).getByRole("button", { name: "Close account" }),
    );

    expect(await screen.findByText("Account closed")).toBeInTheDocument();
    expect(closed).toBe(true);
  });

  it("paginates with the total from the API", async () => {
    server.use(
      http.get(`${API}/accounts`, ({ request }) => {
        const offset = Number(new URL(request.url).searchParams.get("offset"));
        return page(
          [makeAccount({ id: `acc${offset}`, name: `Account ${offset}` })],
          6,
          4,
          offset,
        );
      }),
    );
    const { user } = renderWithProviders(<Accounts />, { user: customer });

    expect(await screen.findByText("Page 1 of 2")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(
      await screen.findByRole("heading", { name: "Account 4" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  });

  it("shows a translated error with a retry", async () => {
    server.use(
      http.get(`${API}/accounts`, () =>
        Response.json(
          { success: false, errorCode: "server.tooManyRequests" },
          { status: 429 },
        ),
      ),
    );
    renderWithProviders(<Accounts />, { user: customer });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Too many requests",
    );
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("keeps an account with a transfer in flight open, and says why", async () => {
    server.use(
      http.get(`${API}/accounts`, () =>
        page([
          makeAccount({ name: "Emptied", balance: 0, pendingTransfers: 1 }),
        ]),
      ),
    );
    renderWithProviders(<Accounts />, { user: customer });

    const card = (
      await screen.findByRole("heading", { name: "Emptied" })
    ).closest("li")!;
    expect(
      within(card).getByText(/Transfers waiting for approval: 1/),
    ).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(within(card).getByRole("button", { name: "Close" }));
    const dialog = screen.getByRole("dialog", { name: "Close account" });
    expect(
      within(dialog).getByText(
        "The account has transfers waiting for approval",
      ),
    ).toBeInTheDocument();
  });
});
