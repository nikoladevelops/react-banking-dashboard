import { Router } from "express";
import * as userController from "../controllers/userController.js";
import { ErrorKeys } from "../constants/errorKeys.js";
import { adminProtect, protect } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { idParams } from "../validation/common.js";
import {
  adminCreateUserSchema,
  adminUpdateUserSchema,
  userSearchQuery,
  usernameParams,
} from "../validation/user.schemas.js";

const router = Router();
const params = idParams(ErrorKeys.users.invalidUserId);

router.get(
  "/",
  adminProtect,
  validate({ query: userSearchQuery }),
  userController.searchUsers,
);
// Users may read their own profile; the controller checks the rest.
router.get("/:id", protect, validate({ params }), userController.getUserById);
router.get(
  "/username/:username",
  adminProtect,
  validate({ params: usernameParams }),
  userController.getUserByUsername,
);
router.patch(
  "/block/:username",
  adminProtect,
  validate({ params: usernameParams }),
  userController.blockUserByUsername,
);
router.patch(
  "/unblock/:username",
  adminProtect,
  validate({ params: usernameParams }),
  userController.unblockUserByUsername,
);
router.post(
  "/",
  adminProtect,
  validate({ body: adminCreateUserSchema }),
  userController.createUser,
);
router.patch(
  "/:id",
  adminProtect,
  validate({ params, body: adminUpdateUserSchema }),
  userController.updateUser,
);
router.delete(
  "/:id",
  adminProtect,
  validate({ params }),
  userController.deleteUser,
);

export default router;
