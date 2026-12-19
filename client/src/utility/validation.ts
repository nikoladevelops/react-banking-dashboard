/**
 * Client-side copies of the API's rules. The API stays the authority: these
 * only give instant feedback. Messages are translation keys.
 */
export const USERNAME_REGEX = /^[a-zA-Z0-9._-]{3,30}$/;
export const PASSWORD_SPECIAL_CHAR_REGEX =
  /[!@#$%^&*(),.?":{}|<>_\-+=~`[\]\\/;']/;
export const CYRILLIC_NAME_REGEX = /^[Ѐ-ӿ]+(?:[\s-][Ѐ-ӿ]+)*$/;
export const LATIN_NAME_REGEX = /^[a-zA-Z']+(?:[\s-][a-zA-Z']+)*$/;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PHONE_REGEX = /^\+?[\d\-. ]{7,15}$/;
export const EGN_REGEX = /^\d{10}$/;
export const IDENTITY_DOC_REGEX = /^[A-Z0-9]{5,20}$/;

/** bcrypt only reads 72 bytes, so the API refuses longer passwords. */
export function validatePassword(value: string): true | string {
  const bytes = new TextEncoder().encode(value).length;
  if (
    value.length < 8 ||
    bytes > 72 ||
    !PASSWORD_SPECIAL_CHAR_REGEX.test(value)
  ) {
    return "errors.auth.passwordInvalid";
  }
  return true;
}
