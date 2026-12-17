import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import i18n from "../../test/i18n";
import LanguageSwitcher from "./LanguageSwitcher";

afterEach(() => i18n.changeLanguage("en"));

describe("LanguageSwitcher", () => {
  it("offers Bulgarian to a browser that reports a regional English locale", async () => {
    await i18n.changeLanguage("en-US");
    const user = userEvent.setup();
    render(<LanguageSwitcher />);

    await user.click(screen.getByRole("button", { name: "Български" }));

    expect(i18n.resolvedLanguage).toBe("bg");
    expect(screen.getByRole("button", { name: "English" })).toBeInTheDocument();
  });
});
