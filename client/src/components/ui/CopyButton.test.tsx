import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../test/render";
import { CopyButton } from "./CopyButton";

const IBAN = "BG18KSTR96611012345678";

describe("CopyButton", () => {
  it("copies and announces it to screen readers", async () => {
    const { user } = renderWithProviders(
      <CopyButton value={IBAN} label="Copy IBAN" />,
    );
    const button = screen.getByRole("button", { name: "Copy IBAN" });
    await user.click(button);
    const status = button.nextElementSibling;
    expect(status).toHaveAttribute("role", "status");
    expect(status).toHaveTextContent("Copied!");
    expect(await navigator.clipboard.readText()).toBe(IBAN);
  });

  it("says what to do when the browser refuses", async () => {
    const { user } = renderWithProviders(
      <CopyButton value={IBAN} label="Copy IBAN" />,
    );
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(
      new Error("Not allowed"),
    );
    await user.click(screen.getByRole("button", { name: "Copy IBAN" }));
    expect(
      await screen.findByText(
        "Could not copy. Select the text and copy it instead.",
      ),
    ).toBeInTheDocument();
  });
});
