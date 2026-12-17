import type { Response } from "express";
import { currentUser } from "../middleware/auth.js";
import { toAccountResponse } from "../mappers/accountMapper.js";
import * as accountService from "../services/accountService.js";
import { successResponse } from "../utils/response.js";
import type {
  CreateAccountInput,
  UpdateAccountInput,
} from "../validation/account.schemas.js";
import type { Pagination } from "../validation/common.js";
import { withValidatedQuery, type ValidatedRequest } from "./http.js";

type IdParams = { id: string };

export const getMyAccounts = withValidatedQuery<
  Pagination & { includeClosed: boolean }
>(async (req, res) => {
  const { limit, offset, includeClosed } = req.query;
  const { items, total } = await accountService.listUserAccounts(
    currentUser(req).id,
    { limit, offset },
    includeClosed,
  );
  res
    .status(200)
    .json(
      successResponse(items.map(toAccountResponse), { limit, offset, total }),
    );
});

export const getAccountById = async (
  req: ValidatedRequest<IdParams>,
  res: Response,
) => {
  const account = await accountService.getOwnedAccount(
    req.params.id,
    currentUser(req).id,
  );
  res.status(200).json(successResponse(toAccountResponse(account)));
};

export const createAccount = async (
  req: ValidatedRequest<object, CreateAccountInput>,
  res: Response,
) => {
  const account = await accountService.createAccount(
    currentUser(req).id,
    req.body,
  );
  res.status(201).json(successResponse(toAccountResponse(account)));
};

export const updateAccount = async (
  req: ValidatedRequest<IdParams, UpdateAccountInput>,
  res: Response,
) => {
  const account = await accountService.renameAccount(
    req.params.id,
    currentUser(req).id,
    req.body,
  );
  res.status(200).json(successResponse(toAccountResponse(account)));
};

/** DELETE closes the account; its history stays. */
export const closeAccount = async (
  req: ValidatedRequest<IdParams>,
  res: Response,
) => {
  const account = await accountService.closeAccount(
    req.params.id,
    currentUser(req).id,
  );
  res.status(200).json(successResponse(toAccountResponse(account)));
};
