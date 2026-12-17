import { z } from "zod";
import { ErrorKeys } from "../constants/errorKeys.js";
import { Role } from "../enums/role.enum.js";
import {
  egnSchema,
  emailSchema,
  identityDocSchema,
  passwordSchema,
  profileFields,
  usernameSchema,
} from "./auth.schemas.js";
import { paginationQuery } from "./common.js";

export const adminCreateUserSchema = z
  .strictObject({
    username: usernameSchema,
    password: passwordSchema,
    confirmPassword: z.string({ error: ErrorKeys.auth.passwordsDoNotMatch }),
    email: emailSchema,
    egn: egnSchema,
    identityDoc: identityDocSchema,
    ...profileFields,
    role: z
      .enum(Role, { error: ErrorKeys.users.roleInvalid })
      .default(Role.USER),
  })
  .refine((data) => data.password === data.confirmPassword, {
    error: ErrorKeys.auth.passwordsDoNotMatch,
    path: ["confirmPassword"],
  })
  .transform(({ confirmPassword: _confirm, ...user }) => user);

export type AdminCreateUserInput = z.infer<typeof adminCreateUserSchema>;

/**
 * Admins can correct profile data. Role, password, block status and lockout
 * fields are deliberately not editable here: they have dedicated flows.
 */
export const adminUpdateUserSchema = z
  .strictObject({
    username: usernameSchema,
    email: emailSchema,
    egn: egnSchema,
    identityDoc: identityDocSchema,
    ...profileFields,
  })
  .partial()
  // Counts keys that were sent: `identityDoc: ""` becomes undefined on
  // purpose (it clears the document) and must still count as a change.
  .refine((data) => Object.keys(data).length > 0, {
    error: ErrorKeys.users.updateFieldsRequired,
  });

export type AdminUpdateUserInput = z.infer<typeof adminUpdateUserSchema>;

export const userSearchQuery = paginationQuery.extend({
  username: z.string().trim().max(30).optional(),
  email: z.string().trim().max(254).optional(),
  fullName: z.string().trim().max(100).optional(),
  /** Exact match only: EGNs are stored as a keyed hash, not searchable by prefix. */
  egn: egnSchema.optional(),
  role: z.enum(Role, { error: ErrorKeys.users.roleInvalid }).optional(),
  isBlocked: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),
});

export type UserSearchQuery = z.infer<typeof userSearchQuery>;

export const usernameParams = z.object({ username: usernameSchema });
