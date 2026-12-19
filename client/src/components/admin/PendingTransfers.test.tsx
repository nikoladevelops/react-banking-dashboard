import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../../test/render";
import {
  API,
  admin,
  http,
  makeTransaction,
  ok,
  page,
  server,
} from "../../test/server";
import { delay } from "msw";
import { PendingTransfers } from "./PendingTransfers";
import { StatsPanel } from "./StatsPanel";

/** A queue held by the fake API: approving or rejecting removes the item. */
function queue(count: number) {
  let items = Array.from({ length: count }, (_, i) =>
    makeTransaction({
      id: `tx${i + 1}`,
      title: `Transfer ${i + 1}`,
      status: "pending",
      amount: 1_500_000,
    }),
  );
  const review = ({ params }: { params: Record<string, unknown> }) => {
    const done = items.find((tx) => tx.id === params.id)!;
    items = items.filter((tx) => tx.id !== params.id);
    return ok(done);
  };
  server.use(
    http.get(`${API}/admin/transactions/pending`, ({ request }) => {
      const url = new URL(request.url);
      const limit = Number(url.searchParams.get("limit"));
      const offset = Number(url.searchParams.get("offset"));
      return page(
        items.slice(offset, offset + limit),
        items.length,
        limit,
        offset,
      );
    }),
    http.post(`${API}/admin/transactions/:id/approve`, review),
    http.post(`${API}/admin/transactions/:id/reject`, review),
  );
}

describe("PendingTransfers", () => {
  it("confirms a rejection even when it empties the queue", async () => {
    queue(1);
    // As on the admin page, the same refresh also reloads slower panels: the
    // queue empties first, while the mutation is still finishing.
    server.use(
      http.get(`${API}/admin/stats`, async () => {
        await delay(300);
        return ok({
          users: { total: 2, blocked: 0, admins: 1 },
          accounts: { active: 2, frozen: 0, closed: 0 },
          pendingTransfers: 0,
          balancesByCurrency: [],
        });
      }),
    );
    const { user } = renderWithProviders(
      <>
        <PendingTransfers />
        <StatsPanel />
      </>,
      { user: admin },
    );
    await user.click(await screen.findByRole("button", { name: "Reject" }));
    const dialog = screen.getByRole("dialog", { name: "Reject transfer" });
    await user.type(within(dialog).getByLabelText(/^Reason/), "Call me first");
    await user.click(
      within(dialog).getByRole("button", { name: "Reject transfer" }),
    );

    expect(
      await screen.findByText("Transfer rejected and refunded"),
    ).toBeInTheDocument();
    expect(screen.getByText("Nothing to review.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("steps back a page when the last transfer on the last page is approved", async () => {
    queue(6);
    const { user } = renderWithProviders(<PendingTransfers />, { user: admin });
    await user.click(await screen.findByRole("button", { name: "Next" }));
    expect(await screen.findByText("Transfer 6")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Approve" }));
    expect(await screen.findByText("Transfer approved")).toBeInTheDocument();
    expect(await screen.findByText("Transfer 1")).toBeInTheDocument();
    expect(screen.queryByText("Nothing to review.")).not.toBeInTheDocument();
  });
});
