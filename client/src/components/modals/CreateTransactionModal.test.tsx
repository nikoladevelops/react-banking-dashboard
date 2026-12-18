import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import i18n from "../../test/i18n";
import { renderWithProviders } from "../../test/render";
import {
  API,
  HttpResponse,
  customer,
  fail,
  http,
  makeAccount,
  makeTransaction,
  ok,
  page,
  server,
} from "../../test/server";
import { CreateTransactionModal } from "./CreateTransactionModal";

const RECIPIENT = "BG80BNBG96611020345678";

function setup() {
  server.use(
    http.get(`${API}/accounts`, () =>
      page([
        makeAccount(),
        makeAccount({
          id: "acc2",
          name: "Savings",
          accountNumber: "BG47KSTR96611087654321",
          balance: 0,
        }),
        makeAccount({
          id: "acc3",
          name: "Dollars",
          currency: "USD",
          accountNumber: "BG21KSTR96611011111111",
        }),
        makeAccount({ id: "acc4", name: "Frozen", status: "frozen" }),
      ]),
    ),
  );
  const onClose = vi.fn();
  const utils = renderWithProviders(
    <CreateTransactionModal onClose={onClose} />,
    { user: customer },
  );
  return { ...utils, onClose };
}

async function selectSource(user: ReturnType<typeof setup>["user"]) {
  const from = screen.getByLabelText(/^From Account/);
  await user.selectOptions(
    from,
    await within(from).findByRole("option", { name: /^Everyday/ }),
  );
}

async function fill(
  user: ReturnType<typeof setup>["user"],
  { amount = "25.50", to = RECIPIENT }: { amount?: string; to?: string } = {},
) {
  await selectSource(user);
  await user.type(screen.getByLabelText(/^To Account/), to);
  await user.type(screen.getByLabelText(/^Amount/), amount);
  await user.type(screen.getByLabelText(/^Payment reference/), "Dinner");
}

describe("CreateTransactionModal", () => {
  it("only offers active accounts as the source", async () => {
    setup();
    const from = screen.getByLabelText(/^From Account/);
    await within(from).findByRole("option", { name: /^Everyday/ });
    expect(
      within(from).queryByRole("option", { name: /^Frozen/ }),
    ).not.toBeInTheDocument();
  });

  it("validates the IBAN checksum and the available balance before sending", async () => {
    const post = vi.fn();
    server.use(http.post(`${API}/transactions`, post));
    const { user } = setup();

    await fill(user, { to: "BG00KSTR00000000000000", amount: "5000" });
    await user.click(screen.getByRole("button", { name: "Submit" }));

    expect(
      await screen.findByText("This is not a valid IBAN"),
    ).toBeInTheDocument();
    expect(screen.getByText("Insufficient balance")).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it("sends cents-safe amounts with an idempotency key, reusing it on retry", async () => {
    const keys: (string | null)[] = [];
    const bodies: unknown[] = [];
    let attempt = 0;
    server.use(
      http.post(`${API}/transactions`, async ({ request }) => {
        keys.push(request.headers.get("Idempotency-Key"));
        bodies.push(await request.json());
        attempt++;
        return attempt === 1
          ? HttpResponse.error()
          : ok(makeTransaction(), undefined, { status: 201 });
      }),
    );
    const { user, onClose } = setup();

    await fill(user);
    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Cannot reach the server/,
    );

    await user.click(screen.getByRole("button", { name: "Submit" }));
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());

    expect(keys).toHaveLength(2);
    expect(keys[0]).toMatch(/^[\w-]{8,100}$/);
    expect(keys[1]).toBe(keys[0]);
    expect(bodies[0]).toEqual({
      fromAccountNumber: "BG18KSTR96611012345678",
      toAccountNumber: RECIPIENT,
      amount: "25.50",
      title: "Dinner",
    });
    expect(await screen.findByText("Transfer sent")).toBeInTheDocument();
  });

  it("warns about and reports transfers that need approval", async () => {
    server.use(
      http.get(`${API}/accounts`, () =>
        page([makeAccount({ balance: 5_000_000 })]),
      ),
      http.post(`${API}/transactions`, () =>
        ok(makeTransaction({ status: "pending" }), undefined, { status: 201 }),
      ),
    );
    const onClose = vi.fn();
    const { user } = renderWithProviders(
      <CreateTransactionModal onClose={onClose} />,
      {
        user: customer,
      },
    );

    await fill(user, { amount: "15000" });
    expect(
      screen.getByText(/Transfers of €10,000.00 or more are checked/),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Submit" }));

    expect(
      await screen.findByText("Transfer submitted: the bank will review it"),
    ).toBeInTheDocument();
  });

  it("offers only same-currency accounts for internal transfers", async () => {
    const { user } = setup();
    await user.click(
      screen.getByRole("radio", { name: "Between my accounts" }),
    );
    await selectSource(user);

    const to = screen.getByLabelText(/^To Account/);
    expect(to.tagName).toBe("SELECT");
    expect(
      within(to).getByRole("option", { name: /^Savings/ }),
    ).toBeInTheDocument();
    expect(
      within(to).queryByRole("option", { name: /^Everyday/ }),
    ).not.toBeInTheDocument();
    expect(
      within(to).queryByRole("option", { name: /^Dollars/ }),
    ).not.toBeInTheDocument();
  });

  it("shows business errors from the API", async () => {
    server.use(
      http.post(`${API}/transactions`, () =>
        fail(400, "transactions.accountNotActive"),
      ),
    );
    const { user } = setup();
    await fill(user);
    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Account is not active",
    );
  });

  // The list resets to "Select..." when its chosen option disappears, and the
  // required rule checks the live field, so the old account is never sent.
  it("never sends to an internal target the new source took off the list", async () => {
    const post = vi.fn();
    server.use(
      http.get(`${API}/accounts`, () =>
        page([
          makeAccount(),
          makeAccount({
            id: "acc2",
            name: "Savings",
            accountNumber: "BG47KSTR96611087654321",
          }),
        ]),
      ),
      http.post(`${API}/transactions`, post),
    );
    const { user } = renderWithProviders(
      <CreateTransactionModal onClose={vi.fn()} />,
      { user: customer },
    );
    await user.click(
      screen.getByRole("radio", { name: "Between my accounts" }),
    );
    await selectSource(user);
    const to = screen.getByLabelText(/^To Account/);
    await user.selectOptions(
      to,
      within(to).getByRole("option", { name: /^Savings/ }),
    );

    // Send from Savings instead: it can no longer be the target as well.
    const from = screen.getByLabelText(/^From Account/);
    await user.selectOptions(
      from,
      within(from).getByRole("option", { name: /^Savings/ }),
    );
    await user.type(screen.getByLabelText(/^Amount/), "10");
    await user.type(screen.getByLabelText(/^Payment reference/), "Move");
    await user.click(screen.getByRole("button", { name: "Submit" }));

    expect(
      await screen.findByText("Destination account is required"),
    ).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it("clears the IBAN error when switching to my own accounts", async () => {
    const { user } = setup();
    await user.type(screen.getByLabelText(/^To Account/), "XX12");
    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(
      await screen.findByText("This is not a valid IBAN"),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("radio", { name: "Between my accounts" }),
    );
    expect(
      screen.queryByText("This is not a valid IBAN"),
    ).not.toBeInTheDocument();
  });

  it("stays open while the transfer is being sent, then confirms it", async () => {
    let release = () => {};
    const sent = new Promise<void>((resolve) => (release = resolve));
    server.use(
      http.post(`${API}/transactions`, async () => {
        await sent;
        return ok(makeTransaction(), undefined, { status: 201 });
      }),
    );
    const { user, onClose } = setup();
    await fill(user);
    await user.click(screen.getByRole("button", { name: "Submit" }));

    const dialog = screen.getByRole("dialog");
    expect(
      await within(dialog).findByRole("button", { name: "Processing..." }),
    ).toBeDisabled();
    await user.keyboard("{Escape}");
    expect(
      within(dialog).getByRole("button", { name: "Cancel" }),
    ).toBeDisabled();
    expect(
      within(dialog).getByRole("button", { name: "Close" }),
    ).toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();

    release();
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(await screen.findByText("Transfer sent")).toBeInTheDocument();
  });

  it("says back the amount it will send", async () => {
    const { user } = setup();
    await selectSource(user);
    await user.type(screen.getByLabelText(/^Amount/), "1,250.5");
    expect(screen.getByText("You will send €1,250.50")).toBeInTheDocument();
  });

  describe("in Bulgarian", () => {
    afterEach(async () => {
      await i18n.changeLanguage("en");
    });

    it("refuses 1,250, which could mean 1.25, and reads 1,25 as 1.25", async () => {
      await i18n.changeLanguage("bg");
      const { user } = setup();
      const from = screen.getByLabelText(/^От сметка/);
      await user.selectOptions(
        from,
        await within(from).findByRole("option", { name: /^Everyday/ }),
      );
      const amount = screen.getByLabelText(/^Сума/);
      expect(amount).toHaveAttribute("placeholder", "0,00");

      await user.type(amount, "1,250");
      expect(screen.queryByText(/Ще изпратите/)).not.toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Изпрати" }));
      expect(
        await screen.findByText(/с най-много 2 знака след десетичната запетая/),
      ).toBeInTheDocument();

      await user.clear(amount);
      await user.type(amount, "1,25");
      expect(screen.getByText(/^Ще изпратите 1,25/)).toBeInTheDocument();
    });
  });
});
