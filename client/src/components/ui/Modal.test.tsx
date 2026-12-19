import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Modal } from "./Modal";

describe("Modal", () => {
  it("is a labelled dialog that focuses its first field and closes on Escape", async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(
      <Modal title="Rename account" onClose={onClose}>
        <input aria-label="Name" />
      </Modal>,
    );

    expect(
      screen.getByRole("dialog", { name: "Rename account" }),
    ).toHaveAttribute("aria-modal", "true");
    expect(screen.getByLabelText("Name")).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("keeps Tab focus inside the dialog", async () => {
    const user = userEvent.setup();
    render(
      <Modal title="Dialog" onClose={() => {}}>
        <input aria-label="First" />
        <button type="button">Last</button>
      </Modal>,
    );

    expect(screen.getByLabelText("First")).toHaveFocus();
    await user.tab();
    await user.tab();
    await user.tab();
    expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(
      true,
    );
  });

  it("gives focus back to the element that opened it", () => {
    const opener = document.createElement("button");
    document.body.append(opener);
    opener.focus();

    const { unmount } = render(
      <Modal title="Dialog" onClose={() => {}}>
        <input aria-label="Field" />
      </Modal>,
    );
    expect(opener).not.toHaveFocus();
    unmount();
    expect(opener).toHaveFocus();
    opener.remove();
  });

  it("cannot be closed while busy, so the outcome is never missed", async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(
      <Modal title="Send" onClose={onClose} busy>
        <input aria-label="Amount" />
      </Modal>,
    );

    const dialog = screen.getByRole("dialog", { name: "Send" });
    expect(dialog).toHaveAttribute("aria-busy", "true");
    await user.keyboard("{Escape}");
    await user.click(dialog.parentElement!); // the backdrop
    expect(screen.getByRole("button", { name: "Close" })).toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();

    rerender(
      <Modal title="Send" onClose={onClose}>
        <input aria-label="Amount" />
      </Modal>,
    );
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledOnce();
  });
});
