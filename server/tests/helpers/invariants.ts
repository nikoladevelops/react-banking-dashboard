import { expect } from "vitest";
import { AccountStatus } from "../../src/enums/account.enum.js";
import {
  TransactionStatus,
  TransactionType,
} from "../../src/enums/transaction.enum.js";
import Account from "../../src/models/Account.js";
import Transaction from "../../src/models/Transaction.js";
import User from "../../src/models/User.js";

/**
 * The money invariants, checked straight against the database and written
 * independently of ledgerService (the code under test should not grade
 * itself):
 *
 *  1. No balance is negative, fractional or beyond the safe-integer range.
 *  2. Every balance equals what its history explains:
 *       completed credits − (completed + pending) debits.
 *  3. Money is conserved per currency:
 *       Σ balances + Σ held for approval = Σ cash deposited.
 *  4. Closed accounts hold no money and have nothing in flight.
 *  5. Transactions only connect accounts of their own currency.
 *  6. Every account belongs to an existing user.
 */
export async function expectMoneyInvariants(): Promise<void> {
  const accounts = await Account.find().lean();
  const transactions = await Transaction.find().lean();
  const byId = new Map(accounts.map((a) => [a._id.toString(), a]));

  const explained = new Map<string, number>();
  const add = (id: string, cents: number) =>
    explained.set(id, (explained.get(id) ?? 0) + cents);

  const deposited = new Map<string, number>();
  const held = new Map<string, number>();
  const problems: string[] = [];

  for (const tx of transactions) {
    const to = byId.get(tx.toAccount.toString());
    const from = tx.fromAccount ? byId.get(tx.fromAccount.toString()) : null;
    if (!to || (tx.fromAccount && !from)) {
      problems.push(`transaction ${tx._id} references a missing account`);
      continue;
    }
    if (to.currency !== tx.currency || (from && from.currency !== tx.currency))
      problems.push(`transaction ${tx._id} mixes currencies`);

    if (tx.status === TransactionStatus.COMPLETED)
      add(tx.toAccount.toString(), tx.amount);
    if (
      tx.fromAccount &&
      (tx.status === TransactionStatus.COMPLETED ||
        tx.status === TransactionStatus.PENDING)
    )
      add(tx.fromAccount.toString(), -tx.amount);

    if (tx.type === TransactionType.DEPOSIT)
      deposited.set(tx.currency, (deposited.get(tx.currency) ?? 0) + tx.amount);
    if (tx.status === TransactionStatus.PENDING) {
      held.set(tx.currency, (held.get(tx.currency) ?? 0) + tx.amount);
      if (
        to.status === AccountStatus.CLOSED ||
        from?.status === AccountStatus.CLOSED
      )
        problems.push(`pending transaction ${tx._id} touches a closed account`);
    }
  }

  const inAccounts = new Map<string, number>();
  for (const account of accounts) {
    const id = account._id.toString();
    if (!Number.isSafeInteger(account.balance) || account.balance < 0)
      problems.push(`account ${id} has balance ${account.balance}`);
    if ((explained.get(id) ?? 0) !== account.balance)
      problems.push(
        `account ${id} holds ${account.balance} but its history explains ${explained.get(id) ?? 0}`,
      );
    if (account.status === AccountStatus.CLOSED && account.balance !== 0)
      problems.push(`closed account ${id} still holds ${account.balance}`);
    inAccounts.set(
      account.currency,
      (inAccounts.get(account.currency) ?? 0) + account.balance,
    );
  }

  for (const currency of new Set([...deposited.keys(), ...inAccounts.keys()])) {
    const inSystem =
      (inAccounts.get(currency) ?? 0) + (held.get(currency) ?? 0);
    if (inSystem !== (deposited.get(currency) ?? 0))
      problems.push(
        `${currency}: ${inSystem} in the system but ${deposited.get(currency) ?? 0} was deposited`,
      );
  }

  const owners = new Set(
    (await User.find({}, { _id: 1 }).lean()).map((u) => u._id.toString()),
  );
  for (const account of accounts)
    if (!owners.has(account.owner.toString()))
      problems.push(`account ${account._id} belongs to a deleted user`);

  expect(problems).toEqual([]);
}
