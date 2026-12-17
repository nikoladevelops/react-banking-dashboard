import { reconcile } from "../services/ledgerService.js";
import { formatCents } from "../utils/money.js";
import { runScript } from "./runScript.js";

await runScript("reconcile", async () => {
  const report = await reconcile();
  console.log(`Checked ${report.checkedAccounts} accounts.`);
  if (report.mismatches.length === 0) {
    console.log("All balances match the transaction history.");
    return 0;
  }
  for (const m of report.mismatches) {
    console.error(
      `${m.accountNumber}: balance ${formatCents(m.balance)} ${m.currency}, history says ${formatCents(m.expected)} (off by ${formatCents(m.difference)})`,
    );
  }
  return 1;
});
