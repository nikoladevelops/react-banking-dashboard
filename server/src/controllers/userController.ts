import type { Response } from "express";
import { currentUser } from "../middleware/auth.js";
import { toUserResponse } from "../mappers/userMapper.js";
import * as userService from "../services/userService.js";
import { successResponse } from "../utils/response.js";
import type {
  AdminCreateUserInput,
  AdminUpdateUserInput,
  UserSearchQuery,
} from "../validation/user.schemas.js";
import { withValidatedQuery, type ValidatedRequest } from "./http.js";

type IdParams = { id: string };
type UsernameParams = { username: string };

export const searchUsers = withValidatedQuery<UserSearchQuery>(
  async (req, res) => {
    const { items, total, page } = await userService.searchUsers(req.query);
    res
      .status(200)
      .json(successResponse(items.map(toUserResponse), { ...page, total }));
  },
);

export const getUserById = async (
  req: ValidatedRequest<IdParams>,
  res: Response,
) => {
  const user = await userService.getVisibleUser(
    currentUser(req),
    req.params.id,
  );
  res.status(200).json(successResponse(toUserResponse(user)));
};

export const getUserByUsername = async (
  req: ValidatedRequest<UsernameParams>,
  res: Response,
) => {
  const user = await userService.getUserByUsernameOrThrow(req.params.username);
  res.status(200).json(successResponse(toUserResponse(user)));
};

export const createUser = async (
  req: ValidatedRequest<object, AdminCreateUserInput>,
  res: Response,
) => {
  const user = await userService.adminCreateUser(currentUser(req), req.body);
  res.status(201).json(successResponse(toUserResponse(user)));
};

export const updateUser = async (
  req: ValidatedRequest<IdParams, AdminUpdateUserInput>,
  res: Response,
) => {
  const user = await userService.updateUser(
    currentUser(req),
    req.params.id,
    req.body,
  );
  res.status(200).json(successResponse(toUserResponse(user)));
};

export const deleteUser = async (
  req: ValidatedRequest<IdParams>,
  res: Response,
) => {
  const user = await userService.deleteUser(currentUser(req), req.params.id);
  res.status(200).json(successResponse(toUserResponse(user)));
};

export const blockUserByUsername = async (
  req: ValidatedRequest<UsernameParams>,
  res: Response,
) => {
  const user = await userService.blockUserByUsername(
    currentUser(req),
    req.params.username,
  );
  res.status(200).json(successResponse(toUserResponse(user)));
};

export const unblockUserByUsername = async (
  req: ValidatedRequest<UsernameParams>,
  res: Response,
) => {
  const user = await userService.unblockUserByUsername(
    currentUser(req),
    req.params.username,
  );
  res.status(200).json(successResponse(toUserResponse(user)));
};
