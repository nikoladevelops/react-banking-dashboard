import { z } from "zod";
import { ErrorKeys } from "../constants/errorKeys.js";
import { optionalTrimmed } from "./common.js";

const K = ErrorKeys.auth;

export const USERNAME_REGEX = /^[a-zA-Z0-9._-]+$/;
export const PASSWORD_SPECIAL_CHAR_REGEX =
  /[!@#$%^&*(),.?":{}|<>_\-+=~`[\]\\/;']/;
const CYRILLIC_NAME_REGEX = /^[Ѐ-ӿ]+(?:[\s-][Ѐ-ӿ]+)*$/;
const LATIN_NAME_REGEX = /^[a-zA-Z']+(?:[\s-][a-zA-Z']+)*$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^\+?[\d\-. ]{7,15}$/;
const EGN_REGEX = /^\d{10}$/;
const IDENTITY_DOC_REGEX = /^[A-Z0-9]{5,20}$/;

export const usernameSchema = z
  .string({ error: K.usernameInvalid })
  .trim()
  .min(3, K.usernameInvalid)
  .max(30, K.usernameInvalid)
  .regex(USERNAME_REGEX, K.usernameInvalid);

/**
 * bcrypt only looks at the first 72 bytes of a password, so longer ones are
 * rejected instead of being silently truncated.
 */
export const passwordSchema = z
  .string({ error: K.passwordInvalid })
  .min(8, K.passwordInvalid)
  .refine((value) => Buffer.byteLength(value, "utf8") <= 72, K.passwordInvalid)
  .refine(
    (value) => PASSWORD_SPECIAL_CHAR_REGEX.test(value),
    K.passwordInvalid,
  );

export const emailSchema = z
  .string({ error: K.emailInvalid })
  .trim()
  .toLowerCase()
  .max(254, K.emailInvalid)
  .regex(EMAIL_REGEX, K.emailInvalid);

export const egnSchema = z
  .string({ error: K.egnInvalid })
  .trim()
  .regex(EGN_REGEX, K.egnInvalid);

export const identityDocSchema = optionalTrimmed(
  z.string().toUpperCase().regex(IDENTITY_DOC_REGEX, K.identityDocInvalid),
);

export const profileFields = {
  fullNameCyrillic: z
    .string({ error: K.nameCyrillicInvalid })
    .trim()
    .min(2, K.nameCyrillicInvalid)
    .max(100, K.nameCyrillicInvalid)
    .regex(CYRILLIC_NAME_REGEX, K.nameCyrillicInvalid),
  fullNameLatin: z
    .string({ error: K.nameLatinInvalid })
    .trim()
    .min(2, K.nameLatinInvalid)
    .max(100, K.nameLatinInvalid)
    .regex(LATIN_NAME_REGEX, K.nameLatinInvalid),
  phone: z
    .string({ error: K.phoneInvalid })
    .trim()
    .regex(PHONE_REGEX, K.phoneInvalid),
  address: z
    .string({ error: K.addressInvalid })
    .trim()
    .min(5, K.addressInvalid)
    .max(200, K.addressInvalid),
};

export const registerSchema = z
  .strictObject({
    username: usernameSchema,
    password: passwordSchema,
    confirmPassword: z.string({ error: K.passwordsDoNotMatch }),
    email: emailSchema,
    egn: egnSchema,
    identityDoc: identityDocSchema,
    ...profileFields,
  })
  .refine((data) => data.password === data.confirmPassword, {
    error: K.passwordsDoNotMatch,
    path: ["confirmPassword"],
  })
  .transform(({ confirmPassword: _confirm, ...user }) => user);

export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.strictObject({
  username: z
    .string({ error: K.usernameRequired })
    .trim()
    .min(1, K.usernameRequired)
    .max(100, K.invalidCredentials),
  password: z
    .string({ error: K.passwordRequired })
    .min(1, K.passwordRequired)
    .max(200, K.invalidCredentials),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const changePasswordSchema = z
  .strictObject({
    currentPassword: z
      .string({ error: K.passwordRequired })
      .min(1, K.passwordRequired),
    newPassword: passwordSchema,
    confirmNewPassword: z.string({ error: K.passwordsDoNotMatch }),
  })
  .refine((data) => data.newPassword === data.confirmNewPassword, {
    error: K.passwordsDoNotMatch,
    path: ["confirmNewPassword"],
  });

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
