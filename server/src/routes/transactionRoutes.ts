import { Router } from "express";
import * as transactionController from "../controllers/transactionController.js";
import { ErrorKeys } from "../constants/errorKeys.js";
import { protect } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { idParams } from "../validation/common.js";
import {
  createTransferSchema,
  transactionListQuery,
} from "../validation/transaction.schemas.js";

const router = Router();

router.use(protect);

router.get(
  "/",
  validate({ query: transactionListQuery }),
  transactionController.getTransactionHistory,
);
router.get(
  "/:id",
  validate({ params: idParams(ErrorKeys.transactions.invalidId) }),
  transactionController.getTransactionById,
);
router.post(
  "/",
  validate({ body: createTransferSchema }),
  transactionController.createTransaction,
);

export default router;
