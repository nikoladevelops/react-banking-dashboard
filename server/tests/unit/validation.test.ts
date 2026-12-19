import { describe, expect, it } from "vitest";
import { ErrorKeys } from "../../src/constants/errorKeys.js";
import {
  issueToErrorKey,
  toValidationError,
} from "../../src/middleware/validate.js";
import {
  createAccountSchema,
  updateAccountSchema,
} from "../../src/validation/account.schemas.js";
import {
  loginSchema,
  passwordSchema,
  registerSchema,
} from "../../src/validation/auth.schemas.js";
import { paginationQuery } from "../../src/validation/common.js";
import { createTransferSchema } from "../../src/validation/transaction.schemas.js";
import {
  adminUpdateUserSchema,
  userSearchQuery,
} from "../../src/validation/user.schemas.js";

function firstKey(result: {
  success: boolean;
  error?: { issues: Parameters<typeof issueToErrorKey>[0][] };
}) {
  expect(result.success).toBe(false);
  return issueToErrorKey(result.error!.issues[0]!);
}

const registration = {
  username: "ivan.petrov",
  password: "Str0ng!pass",
  confirmPassword: "Str0ng!pass",
  email: "Ivan@Example.com",
  egn: "8001010000",
  fullNameCyrillic: "Иван Петров-Иванов",
  fullNameLatin: "Ivan Petrov",
  phone: "+359 888 123 456",
  address: "1 Vitosha Blvd, Sofia",
};

describe("registerSchema", () => {
  it("accepts a valid registration, drops confirmPassword and normalizes email", () => {
    const parsed = registerSchema.parse({ ...registration, identityDoc: "" });
    expect(parsed).not.toHaveProperty("confirmPassword");
    expect(parsed.email).toBe("ivan@example.com");
    expect(parsed.identityDoc).toBeUndefined();
  });

  it("rejects extra fields such as a self-assigned role", () => {
    const result = registerSchema.safeParse({ ...registration, role: "admin" });
    expect(firstKey(result)).toBe(ErrorKeys.validation.unknownField);
  });

  it("rejects operator objects (NoSQL injection)", () => {
    const result = registerSchema.safeParse({
      ...registration,
      username: { $gt: "" },
    });
    expect(firstKey(result)).toBe(ErrorKeys.auth.usernameInvalid);
  });

  it.each([
    ["username", "ab", ErrorKeys.auth.usernameInvalid],
    ["username", "has spaces", ErrorKeys.auth.usernameInvalid],
    ["email", "not-an-email", ErrorKeys.auth.emailInvalid],
    ["egn", "12345", ErrorKeys.auth.egnInvalid],
    ["fullNameCyrillic", "Ivan", ErrorKeys.auth.nameCyrillicInvalid],
    ["fullNameLatin", "Иван", ErrorKeys.auth.nameLatinInvalid],
    ["phone", "call me", ErrorKeys.auth.phoneInvalid],
    ["address", "x", ErrorKeys.auth.addressInvalid],
  ])("rejects an invalid %s (%j)", (field, value, key) => {
    expect(
      firstKey(registerSchema.safeParse({ ...registration, [field]: value })),
    ).toBe(key);
  });

  it("requires matching passwords", () => {
    const result = registerSchema.safeParse({
      ...registration,
      confirmPassword: "Other!pass1",
    });
    expect(firstKey(result)).toBe(ErrorKeys.auth.passwordsDoNotMatch);
  });
});

describe("passwordSchema", () => {
  it.each([
    ["short!1", false],
    ["longenoughbutplain", false],
    ["Str0ng!pass", true],
    ["пароласъс!символ", true],
  ])("%j -> valid: %s", (password, valid) => {
    expect(passwordSchema.safeParse(password).success).toBe(valid);
  });

  it("rejects passwords longer than bcrypt's 72-byte limit", () => {
    expect(passwordSchema.safeParse("!" + "a".repeat(71)).success).toBe(true);
    expect(passwordSchema.safeParse("!" + "a".repeat(72)).success).toBe(false);
    // Cyrillic letters are 2 bytes each in UTF-8.
    expect(passwordSchema.safeParse("!" + "я".repeat(36)).success).toBe(false);
  });
});

describe("loginSchema", () => {
  it("requires strings", () => {
    expect(
      firstKey(loginSchema.safeParse({ username: "a", password: { $ne: 1 } })),
    ).toBe(ErrorKeys.auth.passwordRequired);
  });
});

describe("account schemas", () => {
  it("only lets owners change the name", () => {
    for (const field of ["balance", "owner", "status", "accountNumber"]) {
      const result = updateAccountSchema.safeParse({ name: "x", [field]: 1 });
      expect(firstKey(result)).toBe(ErrorKeys.validation.unknownField);
    }
  });

  it("does not accept an initial deposit or the legacy BGN currency", () => {
    expect(
      firstKey(
        createAccountSchema.safeParse({
          name: "a",
          type: "savings",
          currency: "EUR",
          initialDeposit: 1e6,
        }),
      ),
    ).toBe(ErrorKeys.validation.unknownField);
    expect(
      firstKey(
        createAccountSchema.safeParse({
          name: "a",
          type: "savings",
          currency: "BGN",
        }),
      ),
    ).toBe(ErrorKeys.accounts.currencyInvalid);
  });
});

describe("createTransferSchema", () => {
  const base = {
    fromAccountNumber: "bg80 bnbg 9661 1020 3456 78",
    toAccountNumber: "DE89370400440532013000",
    amount: "25.50",
    title: "Rent",
  };

  it("normalizes IBANs and converts the amount to cents", () => {
    const parsed = createTransferSchema.parse(base);
    expect(parsed.fromAccountNumber).toBe("BG80BNBG96611020345678");
    expect(parsed.amountCents).toBe(2550);
    expect(parsed).not.toHaveProperty("amount");
  });

  it.each([
    [{ amount: 0 }, ErrorKeys.transactions.amountInvalid],
    [{ amount: -1 }, ErrorKeys.transactions.amountInvalid],
    [{ amount: 1.005 }, ErrorKeys.transactions.amountInvalid],
    [
      { toAccountNumber: "BG81BNBG96611020345678" },
      ErrorKeys.transactions.invalidIban,
    ],
    [
      { toAccountNumber: "bg80bnbg96611020345678" },
      ErrorKeys.transactions.transferToSameAccountImpossible,
    ],
    [{ title: "   " }, ErrorKeys.transactions.titleRequired],
  ])("rejects %j", (override, key) => {
    expect(
      firstKey(createTransferSchema.safeParse({ ...base, ...override })),
    ).toBe(key);
  });
});

describe("query schemas", () => {
  it("defaults and bounds pagination", () => {
    expect(paginationQuery.parse({})).toEqual({ limit: 20, offset: 0 });
    expect(paginationQuery.parse({ limit: "5", offset: "10" })).toEqual({
      limit: 5,
      offset: 10,
    });
    for (const bad of [
      { limit: "abc" },
      { limit: "0" },
      { limit: "1000" },
      { offset: "-1" },
    ]) {
      expect(firstKey(paginationQuery.safeParse(bad))).toBe(
        ErrorKeys.validation.invalidPagination,
      );
    }
  });

  it("parses user search filters", () => {
    expect(
      userSearchQuery.parse({ isBlocked: "true", role: "admin" }),
    ).toMatchObject({
      isBlocked: true,
      role: "admin",
    });
    expect(userSearchQuery.safeParse({ egn: "123" }).success).toBe(false);
  });

  it("refuses an empty admin update", () => {
    expect(firstKey(adminUpdateUserSchema.safeParse({}))).toBe(
      ErrorKeys.users.updateFieldsRequired,
    );
  });

  it("lets an admin clear the identity document on its own", () => {
    const result = adminUpdateUserSchema.parse({ identityDoc: "" });
    expect("identityDoc" in result).toBe(true);
    expect(result.identityDoc).toBeUndefined();
  });

  it("does not touch the identity document when it is not sent", () => {
    expect(
      "identityDoc" in adminUpdateUserSchema.parse({ phone: "+359888123456" }),
    ).toBe(false);
  });
});

describe("toValidationError", () => {
  it("reports every issue with its path", () => {
    const result = registerSchema.safeParse({
      ...registration,
      egn: "1",
      email: "x",
      extra: 1,
    });
    const error = toValidationError(result.error!);
    expect(error.statusCode).toBe(400);
    expect(error.details).toEqual(
      expect.arrayContaining([
        { path: "egn", errorKey: ErrorKeys.auth.egnInvalid },
        { path: "email", errorKey: ErrorKeys.auth.emailInvalid },
        { path: "extra", errorKey: ErrorKeys.validation.unknownField },
      ]),
    );
  });
});
