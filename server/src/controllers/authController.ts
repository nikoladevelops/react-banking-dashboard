import type { Request, Response } from "express";
import { currentUser } from "../middleware/auth.js";
import { toSessionUser } from "../mappers/userMapper.js";
import * as authService from "../services/authService.js";
import {
  clearAuthCookies,
  REFRESH_COOKIE,
  setAuthCookies,
} from "../utils/cookies.js";
import { successResponse } from "../utils/response.js";
import type {
  ChangePasswordInput,
  LoginInput,
  RegisterInput,
} from "../validation/auth.schemas.js";
import { clientInfo, type ValidatedRequest } from "./http.js";

function refreshCookie(req: Request): string | undefined {
  const value: unknown = req.cookies?.[REFRESH_COOKIE];
  return typeof value === "string" && value ? value : undefined;
}

export const register = async (
  req: ValidatedRequest<object, RegisterInput>,
  res: Response,
) => {
  const { user, tokens } = await authService.register(
    req.body,
    clientInfo(req),
  );
  setAuthCookies(res, tokens);
  res.status(201).json(successResponse(toSessionUser(user)));
};

export const login = async (
  req: ValidatedRequest<object, LoginInput>,
  res: Response,
) => {
  const { user, tokens } = await authService.login(req.body, clientInfo(req));
  setAuthCookies(res, tokens);
  res.status(200).json(successResponse(toSessionUser(user)));
};

export const refresh = async (req: Request, res: Response) => {
  try {
    const { user, tokens } = await authService.refresh(
      refreshCookie(req),
      clientInfo(req),
    );
    setAuthCookies(res, tokens);
    res.status(200).json(successResponse(toSessionUser(user)));
  } catch (err) {
    // A failed refresh means the session is over: make the browser forget it.
    clearAuthCookies(res);
    throw err;
  }
};

/** Works without a valid access token, so an expired session can still sign out. */
export const logout = async (req: Request, res: Response) => {
  await authService.logout(refreshCookie(req));
  clearAuthCookies(res);
  res.status(200).json(successResponse({ loggedOut: true }));
};

export const me = async (req: Request, res: Response) => {
  res.status(200).json(successResponse(currentUser(req)));
};

export const changePassword = async (
  req: ValidatedRequest<object, ChangePasswordInput>,
  res: Response,
) => {
  const tokens = await authService.changePassword(
    currentUser(req).id,
    req.body,
    clientInfo(req),
  );
  setAuthCookies(res, tokens);
  res.status(200).json(successResponse({ passwordChanged: true }));
};
