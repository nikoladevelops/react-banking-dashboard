// First import, before anything that reads the environment while loading
// (the logger does): fills process.env from server/.env.
import "dotenv/config";
import { Types } from "mongoose";
import { AccountType } from "../enums/account.enum.js";
import { Currency } from "../enums/currency.enum.js";
import { Role } from "../enums/role.enum.js";
import userRepository from "../repositories/userRepository.js";
import * as accountService from "../services/accountService.js";
import * as transactionService from "../services/transactionService.js";
import { createUser } from "../services/userService.js";
import type { UserContext } from "../types/userContext.js";
import { runScript } from "./runScript.js";
import { seedAdmin, seedAdminConfigFromEnv } from "./seed.js";

/**
 * Local demo data: an admin (from SEED_ADMIN_*), a demo customer with funded
 * accounts and some history, and a second customer to send money to.
 * Demo passwords are public on purpose: never run this against production.
 */
const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD ?? "Demo1234!";

async function ensureCustomer(
  username: string,
  egn: string,
  names: [string, string],
) {
  const existing = await userRepository.findByUsername(username);
  if (existing) return { user: existing, created: false };
  const user = await createUser({
    username,
    password: DEMO_PASSWORD,
    email: `${username}@kestrel.example`,
    egn,
    fullNameCyrillic: names[0],
    fullNameLatin: names[1],
    phone: "+359888000000",
    address: "1 Vitosha Blvd, Sofia",
    role: Role.USER,
  });
  return { user, created: true };
}

await runScript("seed:demo", async () => {
  if (process.env.NODE_ENV === "production") {
    console.error("Refusing to seed demo data with NODE_ENV=production.");
    return 1;
  }

  const adminConfig = seedAdminConfigFromEnv();
  await seedAdmin(adminConfig);
  const adminUser = await userRepository.findByUsername(adminConfig.username);
  if (!adminUser) throw new Error("Admin seed failed");
  const admin: UserContext = {
    id: adminUser._id.toString(),
    username: adminUser.username,
    role: Role.ADMIN,
  };

  const { user: demo, created } = await ensureCustomer("demo", "8001010000", [
    "Демо Потребител",
    "Demo User",
  ]);
  const { user: friend } = await ensureCustomer("maria", "9002020000", [
    "Мария Иванова",
    "Maria Ivanova",
  ]);
  if (!created) {
    console.log(
      "Demo user already exists, nothing to do. (Drop the database to reseed.)",
    );
    return 0;
  }

  const demoCtx: UserContext = {
    id: demo._id.toString(),
    username: demo.username,
    role: Role.USER,
  };
  const daily = await accountService.createAccount(demoCtx.id, {
    name: "Everyday",
    type: AccountType.CURRENT,
    currency: Currency.EUR,
  });
  const savings = await accountService.createAccount(demoCtx.id, {
    name: "Savings",
    type: AccountType.SAVINGS,
    currency: Currency.EUR,
  });
  const travel = await accountService.createAccount(demoCtx.id, {
    name: "Travel",
    type: AccountType.CHECKING,
    currency: Currency.USD,
  });
  const friendAccount = await accountService.createAccount(
    friend._id.toString(),
    {
      name: "Main",
      type: AccountType.CURRENT,
      currency: Currency.EUR,
    },
  );

  const deposit = (
    accountId: Types.ObjectId,
    amountCents: number,
    title: string,
  ) =>
    accountService.depositCash(admin, accountId.toString(), {
      amountCents,
      title,
    });
  await deposit(daily._id, 3_200_00, "Salary");
  await deposit(travel._id, 850_00, "Cash deposit");
  await deposit(friendAccount._id, 500_00, "Cash deposit");

  const send = (from: string, to: string, amountCents: number, title: string) =>
    transactionService.transfer(demoCtx, {
      fromAccountNumber: from,
      toAccountNumber: to,
      amountCents,
      title,
      description: undefined,
    });
  await send(
    daily.accountNumber,
    savings.accountNumber,
    1_000_00,
    "Monthly savings",
  );
  await send(
    daily.accountNumber,
    friendAccount.accountNumber,
    74_21,
    "Dinner, split",
  );
  await send(
    daily.accountNumber,
    friendAccount.accountNumber,
    120_00,
    "Concert tickets",
  );

  console.log(
    `Demo data created. Sign in as "demo" / "${DEMO_PASSWORD}" or as the admin.`,
  );
  return 0;
});
