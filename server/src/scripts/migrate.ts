// First import, before anything that reads the environment while loading
// (the logger does): fills process.env from server/.env.
import "dotenv/config";
import mongoose, { Types } from "mongoose";
import {
  TransactionStatus,
  TransactionType,
} from "../enums/transaction.enum.js";
import { generateIban, isValidIban } from "../utils/iban.js";
import { blindIndex, encryptPii, lastDigits } from "../utils/pii.js";
import { applyCollectionValidators } from "../config/dbGuards.js";
import { reconcile } from "../services/ledgerService.js";
import { runScript } from "./runScript.js";

/**
 * One-off migration of a database created by the first version of the app.
 * Dry run by default: pass --apply to write.
 *
 *  1. Users: plain-text EGN / ID number -> encrypted + blind index + last 4.
 *  2. Accounts: old "BG<hex>" numbers -> checksum-valid IBANs.
 *  3. Transactions: add type, account and owner references. Transactions that
 *     point to accounts which were hard-deleted (v1 allowed it) are moved to
 *     `transactions_orphaned`.
 *  4. Accounts: `pendingTransfers` set from the transfers actually waiting
 *     for approval (it guards closing an account with money in flight).
 *  5. Balances that the history cannot explain (v1 "initial deposit") get an
 *     "Opening balance (migrated)" deposit, so reconciliation passes.
 *  6. Database validators (no negative or fractional balances, ...) installed.
 *
 * Run it while the API is stopped. Every step only changes what still needs
 * changing, so running it again is safe.
 */
const apply = process.argv.includes("--apply");

function log(message: string): void {
  console.log(`${apply ? "" : "[dry run] "}${message}`);
}

await runScript("migrate", async () => {
  const db = mongoose.connection.db;
  if (!db) throw new Error("No database connection");
  const users = db.collection("users");
  const accounts = db.collection("accounts");
  const transactions = db.collection("transactions");

  // 1. Users ------------------------------------------------------------------
  let usersMigrated = 0;
  for await (const user of users.find({ egn: { $exists: true } })) {
    const egn = String(user.egn);
    const $set: Record<string, unknown> = {
      egnEncrypted: encryptPii(egn),
      egnHash: blindIndex(egn),
      egnLast4: lastDigits(egn),
      failedLoginAttempts: user.failedLoginAttempts ?? 0,
    };
    const $unset: Record<string, ""> = { egn: "" };
    if (user.identityDoc) {
      $set.identityDocEncrypted = encryptPii(String(user.identityDoc));
      $set.identityDocLast4 = lastDigits(String(user.identityDoc));
    }
    if ("identityDoc" in user) $unset.identityDoc = "";
    if (user.role === "owner") $set.role = "admin";
    if (apply) await users.updateOne({ _id: user._id }, { $set, $unset });
    usersMigrated++;
  }
  log(`Users: ${usersMigrated} encrypted.`);
  if (apply && usersMigrated > 0) {
    // The old unique index on the plain-text field is no longer needed.
    await users.dropIndex("egn_1").catch(() => undefined);
  }

  // 2. Accounts ---------------------------------------------------------------
  const renumbered = new Map<string, string>();
  const accountByNumber = new Map<
    string,
    { _id: Types.ObjectId; owner: Types.ObjectId }
  >();
  for await (const account of accounts.find({})) {
    let number = String(account.accountNumber);
    if (!isValidIban(number)) {
      const next = generateIban();
      renumbered.set(number, next);
      if (apply)
        await accounts.updateOne(
          { _id: account._id },
          { $set: { accountNumber: next } },
        );
      number = next;
    }
    accountByNumber.set(number, {
      _id: account._id as Types.ObjectId,
      owner: account.owner,
    });
  }
  log(`Accounts: ${renumbered.size} renumbered to IBANs.`);

  // 3. Transactions -----------------------------------------------------------
  let backfilled = 0;
  let orphaned = 0;
  for await (const tx of transactions.find({ toOwner: { $exists: false } })) {
    const fromNumber =
      renumbered.get(tx.fromAccountNumber) ?? tx.fromAccountNumber;
    const toNumber = renumbered.get(tx.toAccountNumber) ?? tx.toAccountNumber;
    const from = accountByNumber.get(fromNumber);
    const to = accountByNumber.get(toNumber);

    if (!from || !to) {
      if (apply) {
        await db.collection("transactions_orphaned").insertOne(tx);
        await transactions.deleteOne({ _id: tx._id });
      }
      orphaned++;
      continue;
    }

    if (apply) {
      await transactions.updateOne(
        { _id: tx._id },
        {
          $set: {
            type: TransactionType.TRANSFER,
            fromAccount: from._id,
            fromAccountNumber: fromNumber,
            fromOwner: from.owner,
            toAccount: to._id,
            toAccountNumber: toNumber,
            toOwner: to.owner,
            status:
              tx.status === TransactionStatus.PENDING ||
              tx.status === TransactionStatus.REJECTED
                ? tx.status
                : TransactionStatus.COMPLETED,
          },
          $unset: { approvedBy: "" },
        },
      );
    }
    backfilled++;
  }
  log(
    `Transactions: ${backfilled} backfilled, ${orphaned} orphaned (moved aside).`,
  );

  // 4. Pending-transfer counters ------------------------------------------------
  const pendingCounts = new Map<string, number>();
  for await (const tx of transactions.find(
    { status: TransactionStatus.PENDING },
    { projection: { fromAccount: 1, toAccount: 1 } },
  )) {
    for (const id of [tx.fromAccount, tx.toAccount]) {
      if (id)
        pendingCounts.set(String(id), (pendingCounts.get(String(id)) ?? 0) + 1);
    }
  }
  let countersSet = 0;
  for await (const account of accounts.find(
    {},
    { projection: { pendingTransfers: 1 } },
  )) {
    const actual = pendingCounts.get(String(account._id)) ?? 0;
    if (account.pendingTransfers !== actual) {
      if (apply)
        await accounts.updateOne(
          { _id: account._id },
          { $set: { pendingTransfers: actual } },
        );
      countersSet++;
    }
  }
  log(`Accounts: ${countersSet} pending-transfer counters set.`);

  // 5. Opening balances -------------------------------------------------------
  if (!apply) {
    log(
      "Opening balances are computed after the steps above are applied; run with --apply.",
    );
    return 0;
  }
  const report = await reconcile();
  let openings = 0;
  for (const mismatch of report.mismatches) {
    if (mismatch.difference <= 0) {
      console.warn(
        `Account ${mismatch.accountNumber} holds less than its history explains (${mismatch.difference} cents): fix manually.`,
      );
      continue;
    }
    const account = await accounts.findOne({
      _id: new Types.ObjectId(mismatch.accountId),
    });
    if (!account) continue;
    await transactions.insertOne({
      type: TransactionType.DEPOSIT,
      toAccount: account._id,
      toAccountNumber: account.accountNumber,
      toOwner: account.owner,
      title: "Opening balance (migrated)",
      amount: mismatch.difference,
      currency: account.currency,
      status: TransactionStatus.COMPLETED,
      transactionDate: account.createdAt ?? new Date(),
      executedBy: account.owner,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    openings++;
  }
  log(`Opening balances: ${openings} created.`);

  // 6. Database validators ---------------------------------------------------
  const guarded = await applyCollectionValidators();
  log(
    guarded
      ? "Database validators installed."
      : "Database validators NOT installed (the database user lacks collMod).",
  );

  const after = await reconcile();
  log(
    `Reconciliation: ${after.mismatches.length} mismatches and ${after.problems.length} other problems across ${after.checkedAccounts} accounts.`,
  );
  for (const problem of after.problems) console.warn(JSON.stringify(problem));
  return after.ok ? 0 : 1;
});
