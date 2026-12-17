import { Router } from "express";
import * as adminController from "../controllers/adminController.js";
import { ErrorKeys } from "../constants/errorKeys.js";
import { adminProtect } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import {
  adminAccountStatusSchema,
  depositSchema,
} from "../validation/account.schemas.js";
import { idParams, paginationQuery } from "../validation/common.js";
import { rejectTransferSchema } from "../validation/transaction.schemas.js";

const router = Router();
const txParams = idParams(ErrorKeys.transactions.invalidId);
const accountParams = idParams(ErrorKeys.accounts.invalidId);

router.use(adminProtect);

router.get("/stats", adminController.getStats);
router.get("/reconciliation", adminController.getReconciliation);
router.get(
  "/audit-log",
  validate({ query: paginationQuery }),
  adminController.getAuditLog,
);

router.get(
  "/transactions/pending",
  validate({ query: paginationQuery }),
  adminController.getPendingTransfers,
);
router.post(
  "/transactions/:id/approve",
  validate({ params: txParams }),
  adminController.approveTransfer,
);
router.post(
  "/transactions/:id/reject",
  validate({ params: txParams, body: rejectTransferSchema }),
  adminController.rejectTransfer,
);

router.get(
  "/users/:id/accounts",
  validate({ params: idParams(ErrorKeys.users.invalidUserId) }),
  adminController.getUserAccounts,
);
router.patch(
  "/accounts/:id/status",
  validate({ params: accountParams, body: adminAccountStatusSchema }),
  adminController.setAccountStatus,
);
router.post(
  "/accounts/:id/deposit",
  validate({ params: accountParams, body: depositSchema }),
  adminController.depositCash,
);

export default router;
