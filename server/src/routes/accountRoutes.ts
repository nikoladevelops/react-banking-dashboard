import { Router } from "express";
import * as accountController from "../controllers/accountController.js";
import { ErrorKeys } from "../constants/errorKeys.js";
import { protect } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import {
  accountListQuery,
  createAccountSchema,
  updateAccountSchema,
} from "../validation/account.schemas.js";
import { idParams } from "../validation/common.js";

const router = Router();
const params = idParams(ErrorKeys.accounts.invalidId);

router.use(protect);

router.get(
  "/",
  validate({ query: accountListQuery }),
  accountController.getMyAccounts,
);
router.get("/:id", validate({ params }), accountController.getAccountById);
router.post(
  "/",
  validate({ body: createAccountSchema }),
  accountController.createAccount,
);
router.patch(
  "/:id",
  validate({ params, body: updateAccountSchema }),
  accountController.updateAccount,
);
router.delete("/:id", validate({ params }), accountController.closeAccount);

export default router;
