import { ErrorKeys, type ErrorKey } from "../constants/errorKeys.js";
import type { CreditResult } from "../repositories/accountRepository.js";
import { BadRequestError } from "../utils/errors.js";

/**
 * Turns a refused credit into the error the client should see. Throwing inside
 * a transaction rolls back everything it did before, debits included.
 */
export function assertCredited(
  result: CreditResult,
  notActiveKey: ErrorKey,
): void {
  if (result === "notActive") {
    throw new BadRequestError("Account is not active", notActiveKey);
  }
  if (result === "balanceLimit") {
    throw new BadRequestError(
      "The account cannot hold that much money",
      ErrorKeys.accounts.balanceLimitReached,
    );
  }
}
