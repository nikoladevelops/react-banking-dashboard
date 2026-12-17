import type { Response } from "express";
import { currentUser } from "../middleware/auth.js";
import { toTransactionResponse } from "../mappers/transactionMapper.js";
import { toValidationError } from "../middleware/validate.js";
import * as transactionService from "../services/transactionService.js";
import { successResponse } from "../utils/response.js";
import {
  idempotencyKeySchema,
  type CreateTransferInput,
  type TransactionListQuery,
} from "../validation/transaction.schemas.js";
import { withValidatedQuery, type ValidatedRequest } from "./http.js";

export const getTransactionHistory = withValidatedQuery<TransactionListQuery>(
  async (req, res) => {
    const user = currentUser(req);
    const { items, total, page } =
      await transactionService.listUserTransactions(user.id, req.query);
    res.status(200).json(
      successResponse(
        items.map((tx) => toTransactionResponse(tx, user.id)),
        { ...page, total },
      ),
    );
  },
);

export const getTransactionById = async (
  req: ValidatedRequest<{ id: string }>,
  res: Response,
) => {
  const user = currentUser(req);
  const tx = await transactionService.getTransactionForUser(
    req.params.id,
    user.id,
  );
  res.status(200).json(successResponse(toTransactionResponse(tx, user.id)));
};

/**
 * Send an `Idempotency-Key` header to make retries safe: repeating the request
 * with the same key returns the original transfer (200) instead of a new one.
 */
export const createTransaction = async (
  req: ValidatedRequest<object, CreateTransferInput>,
  res: Response,
) => {
  const user = currentUser(req);
  const key = idempotencyKeySchema.safeParse(req.get("idempotency-key"));
  if (!key.success) throw toValidationError(key.error);

  const { transaction, replayed } = await transactionService.transfer(
    user,
    req.body,
    key.data,
  );
  if (replayed) res.set("Idempotent-Replayed", "true");
  res
    .status(replayed ? 200 : 201)
    .json(successResponse(toTransactionResponse(transaction, user.id)));
};
