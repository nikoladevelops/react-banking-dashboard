/**
 * Every error the API returns carries one of these keys. The client translates
 * them (see client/public/locales/{lng}/translation.json under "errors").
 */
export const ErrorKeys = {
  auth: {
    usernameRequired: "auth.usernameRequired",
    passwordRequired: "auth.passwordRequired",
    invalidCredentials: "auth.invalidCredentials",
    usernameAlreadyTaken: "auth.usernameAlreadyTaken",
    tokenMissing: "auth.tokenMissing",
    tokenInvalid: "auth.tokenInvalid",
    sessionEnded: "auth.sessionEnded",
    tokenExpired: "auth.tokenExpired",
    refreshTokenInvalid: "auth.refreshTokenInvalid",
    refreshTokenReused: "auth.refreshTokenReused",
    passwordsDoNotMatch: "auth.passwordsDoNotMatch",
    accountBlocked: "auth.accountBlocked",
    accountLocked: "auth.accountLocked",
    untrustedOrigin: "auth.untrustedOrigin",
    tooManyAttempts: "auth.tooManyAttempts",
    usernameInvalid: "auth.usernameInvalid",
    passwordInvalid: "auth.passwordInvalid",
    currentPasswordIncorrect: "auth.currentPasswordIncorrect",
    newPasswordSameAsOld: "auth.newPasswordSameAsOld",
    emailInvalid: "auth.emailInvalid",
    egnInvalid: "auth.egnInvalid",
    identityDocInvalid: "auth.identityDocInvalid",
    nameCyrillicInvalid: "auth.nameCyrillicInvalid",
    nameLatinInvalid: "auth.nameLatinInvalid",
    phoneInvalid: "auth.phoneInvalid",
    addressInvalid: "auth.addressInvalid",
    cantBlockOwnAccount: "auth.cantBlockOwnAccount",
    cantUnblockOwnAccount: "auth.cantUnblockOwnAccount",
    forbiddenAccessToResource: "auth.forbiddenAccessToResource",
  },
  users: {
    userNotFound: "users.userNotFound",
    invalidUserId: "users.invalidUserId",
    updateFieldsRequired: "users.updateFieldsRequired",
    emailAlreadyTaken: "users.emailAlreadyTaken",
    egnAlreadyTaken: "users.egnAlreadyTaken",
    userAlreadyBlocked: "users.userAlreadyBlocked",
    userAlreadyActive: "users.userAlreadyActive",
    cantDeleteSelf: "users.cantDeleteSelf",
    hasAccounts: "users.hasAccounts",
    roleInvalid: "users.roleInvalid",
  },
  accounts: {
    notFound: "accounts.notFound",
    invalidId: "accounts.invalidId",
    nameRequired: "accounts.nameRequired",
    typeInvalid: "accounts.typeInvalid",
    currencyInvalid: "accounts.currencyInvalid",
    statusInvalid: "accounts.statusInvalid",
    cannotDeleteNonZero: "accounts.cannotDeleteNonZero",
    hasPendingTransfers: "accounts.hasPendingTransfers",
    notActive: "accounts.notActive",
    alreadyClosed: "accounts.alreadyClosed",
    limitReached: "accounts.limitReached",
    balanceLimitReached: "accounts.balanceLimitReached",
    cannotDepositToOwn: "accounts.cannotDepositToOwn",
  },
  transactions: {
    notFound: "transactions.notFound",
    invalidId: "transactions.invalidId",
    fromAccountRequired: "transactions.fromAccountRequired",
    toAccountRequired: "transactions.toAccountRequired",
    invalidIban: "transactions.invalidIban",
    amountInvalid: "transactions.amountInvalid",
    titleRequired: "transactions.titleRequired",
    descriptionTooLong: "transactions.descriptionTooLong",
    insufficientBalance: "transactions.insufficientBalance",
    transferToSameAccountImpossible:
      "transactions.transferToSameAccountImpossible",
    currencyConversionImpossible: "transactions.currencyConversionImpossible",
    accountNotFound: "transactions.accountNotFound",
    accountNotActive: "transactions.accountNotActive",
    forbidden: "transactions.forbidden",
    idempotencyKeyInvalid: "transactions.idempotencyKeyInvalid",
    idempotencyKeyReused: "transactions.idempotencyKeyReused",
    notPending: "transactions.notPending",
    cannotReviewOwn: "transactions.cannotReviewOwn",
    rejectionReasonInvalid: "transactions.rejectionReasonInvalid",
  },
  validation: {
    invalidData: "validation.invalidData",
    invalidJson: "validation.invalidJson",
    invalidId: "validation.invalidId",
    unknownField: "validation.unknownField",
    payloadTooLarge: "validation.payloadTooLarge",
    invalidPagination: "validation.invalidPagination",
    duplicateValue: "validation.duplicateValue",
  },
  server: {
    internalServerError: "server.internalServerError",
    routeNotFound: "server.routeNotFound",
    tooManyRequests: "server.tooManyRequests",
    /** Too many simultaneous operations on the same accounts: safe to retry. */
    busy: "server.busy",
    databaseUnavailable: "server.databaseUnavailable",
  },
} as const;

type Leaves<T> = T extends string
  ? T
  : { [K in keyof T]: Leaves<T[K]> }[keyof T];
export type ErrorKey = Leaves<typeof ErrorKeys>;

const allKeys = new Set<string>(
  Object.values(ErrorKeys).flatMap((group) => Object.values(group)),
);

export function isErrorKey(value: unknown): value is ErrorKey {
  return typeof value === "string" && allKeys.has(value);
}
