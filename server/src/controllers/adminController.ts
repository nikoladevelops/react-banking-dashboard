import type { Response } from "express";
import type { AccountStatus } from "../enums/account.enum.js";
import { currentUser } from "../middleware/auth.js";
import { toAccountResponse } from "../mappers/accountMapper.js";
import { toAuditLogResponse } from "../mappers/auditMapper.js";
import { toAdminTransactionResponse } from "../mappers/transactionMapper.js";
import * as accountService from "../services/accountService.js";
import * as adminService from "../services/adminService.js";
import * as auditService from "../services/auditService.js";
import * as ledgerService from "../services/ledgerService.js";
import * as transactionService from "../services/transactionService.js";
import * as userService from "../services/userService.js";
import { successResponse } from "../utils/response.js";
import type { DepositInput } from "../validation/account.schemas.js";
import type { Pagination } from "../validation/common.js";
import {
  idempotencyKeyOf,
  sendMoneyMovement,
  withValidatedQuery,
  type ValidatedRequest,
} from "./http.js";

type IdParams = { id: string };

export const getStats = async (_req: ValidatedRequest, res: Response) => {
  res.status(200).json(successResponse(await adminService.getStats()));
};

export const getPendingTransfers = withValidatedQuery<Pagination>(
  async (req, res) => {
    const { items, total, page } =
      await transactionService.listPendingTransfers(req.query);
    res.status(200).json(
      successResponse(items.map(toAdminTransactionResponse), {
        ...page,
        total,
      }),
    );
  },
);

export const approveTransfer = async (
  req: ValidatedRequest<IdParams>,
  res: Response,
) => {
  const tx = await transactionService.approveTransfer(
    currentUser(req),
    req.params.id,
  );
  res.status(200).json(successResponse(toAdminTransactionResponse(tx)));
};

export const rejectTransfer = async (
  req: ValidatedRequest<IdParams, { reason: string }>,
  res: Response,
) => {
  const tx = await transactionService.rejectTransfer(
    currentUser(req),
    req.params.id,
    req.body.reason,
  );
  res.status(200).json(successResponse(toAdminTransactionResponse(tx)));
};

export const getUserAccounts = async (
  req: ValidatedRequest<IdParams>,
  res: Response,
) => {
  const user = await userService.getUserByIdOrThrow(req.params.id);
  const accounts = await accountService.listAccountsOfUser(user._id.toString());
  res.status(200).json(successResponse(accounts.map(toAccountResponse)));
};

export const setAccountStatus = async (
  req: ValidatedRequest<
    IdParams,
    { status: AccountStatus.ACTIVE | AccountStatus.FROZEN }
  >,
  res: Response,
) => {
  const account = await accountService.setAccountStatus(
    currentUser(req),
    req.params.id,
    req.body.status,
  );
  res.status(200).json(successResponse(toAccountResponse(account)));
};

export const depositCash = async (
  req: ValidatedRequest<IdParams, DepositInput>,
  res: Response,
) => {
  const result = await accountService.depositCash(
    currentUser(req),
    req.params.id,
    req.body,
    idempotencyKeyOf(req),
  );
  sendMoneyMovement(res, result, toAdminTransactionResponse);
};

export const getAuditLog = withValidatedQuery<Pagination>(async (req, res) => {
  const { items, total } = await auditService.list(req.query);
  res
    .status(200)
    .json(
      successResponse(items.map(toAuditLogResponse), { ...req.query, total }),
    );
});

export const getReconciliation = async (
  _req: ValidatedRequest,
  res: Response,
) => {
  res.status(200).json(successResponse(await ledgerService.reconcile()));
};
