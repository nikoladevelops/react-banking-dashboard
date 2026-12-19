import { Types } from "mongoose";
import { describe, expect, it } from "vitest";
import {
  directionFor,
  toTransactionResponse,
} from "../../src/mappers/transactionMapper.js";
import type { ITransaction } from "../../src/models/Transaction.js";

const alice = new Types.ObjectId();
const bob = new Types.ObjectId();

function tx(
  from: Types.ObjectId | undefined,
  to: Types.ObjectId,
): ITransaction {
  return {
    _id: new Types.ObjectId(),
    type: "transfer",
    ...(from
      ? {
          fromOwner: from,
          fromAccount: new Types.ObjectId(),
          fromAccountNumber: "X",
        }
      : {}),
    toOwner: to,
    toAccount: new Types.ObjectId(),
    toAccountNumber: "Y",
    executedBy: from ?? to,
    title: "t",
    amount: 100,
    currency: "EUR",
    status: "completed",
    transactionDate: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
  } as ITransaction;
}

describe("directionFor", () => {
  it("is relative to the viewer", () => {
    const payment = tx(alice, bob);
    expect(directionFor(payment, alice.toString())).toBe("outgoing");
    expect(directionFor(payment, bob.toString())).toBe("incoming");
    expect(directionFor(tx(alice, alice), alice.toString())).toBe("internal");
    expect(directionFor(tx(undefined, bob), bob.toString())).toBe("incoming");
  });
});

describe("toTransactionResponse", () => {
  it("does not expose internal user ids to customers", () => {
    const dto = toTransactionResponse(tx(alice, bob), alice.toString());
    expect(dto).not.toHaveProperty("executedBy");
    expect(dto).not.toHaveProperty("fromOwner");
    expect(dto).not.toHaveProperty("toOwner");
  });
});
