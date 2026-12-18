// First import, before anything that reads the environment while loading
// (the logger does): fills process.env from server/.env.
import "dotenv/config";
import { reconcile } from "../services/ledgerService.js";
import { formatCents } from "../utils/money.js";
import { runScript } from "./runScript.js";

await runScript("reconcile", async () => {
  const report = await reconcile();
  console.log(
    `Checked ${report.checkedAccounts} accounts and ${report.checkedTransactions} transactions.`,
  );
  for (const c of report.currencies) {
    console.log(
      `${c.currency}: deposited ${formatCents(c.deposited)} = in accounts ${formatCents(c.inAccounts)} + held ${formatCents(c.held)}${c.balanced ? "" : "  <-- DOES NOT ADD UP"}`,
    );
  }
  for (const m of report.mismatches) {
    console.error(
      `${m.accountNumber}: balance ${formatCents(m.balance)} ${m.currency}, history says ${formatCents(m.expected)} (off by ${formatCents(m.difference)})`,
    );
  }
  for (const problem of report.problems) {
    console.error(JSON.stringify(problem));
  }
  if (report.ok) console.log("Everything adds up.");
  return report.ok ? 0 : 1;
});
