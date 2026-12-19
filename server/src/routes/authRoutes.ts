import { Router, type RequestHandler } from "express";
import * as authController from "../controllers/authController.js";
import { protect } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import {
  changePasswordSchema,
  loginSchema,
  registerSchema,
} from "../validation/auth.schemas.js";

export function authRoutes(authLimiter: RequestHandler) {
  const router = Router();

  router.post(
    "/register",
    authLimiter,
    validate({ body: registerSchema }),
    authController.register,
  );
  router.post(
    "/login",
    authLimiter,
    validate({ body: loginSchema }),
    authController.login,
  );
  router.post("/refresh", authLimiter, authController.refresh);
  router.post("/logout", authController.logout);
  router.get("/me", protect, authController.me);
  router.post(
    "/change-password",
    authLimiter,
    protect,
    validate({ body: changePasswordSchema }),
    authController.changePassword,
  );

  return router;
}
