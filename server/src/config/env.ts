import { z } from "zod";

function isBareOrigin(value: string): boolean {
  try {
    return new URL(value).origin === value;
  } catch {
    return false;
  }
}

const booleanString = z
  .enum(["true", "false"])
  .transform((value) => value === "true");

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),
  PORT: z.coerce.number().int().positive().default(5900),
  MONGO_URI: z.string().min(1, "MONGO_URI is required"),

  // Comma separated list of origins allowed by CORS.
  FRONTEND_URL: z
    .string()
    .min(1, "FRONTEND_URL is required")
    .transform((value) =>
      value
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean),
    )
    // Compared character for character with the browser's Origin header (CORS
    // and the CSRF check), which never has a path or a trailing slash.
    .refine((origins) => origins.length > 0 && origins.every(isBareOrigin), {
      message:
        "FRONTEND_URL must list origins like https://bank.example (no path or trailing slash)",
    }),

  JWT_SECRET: z
    .string()
    .min(32, "JWT_SECRET must be at least 32 characters long"),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),

  // 32 byte key (64 hex chars) used to encrypt personal data (EGN, ID numbers).
  PII_ENCRYPTION_KEY: z
    .string()
    .regex(
      /^[0-9a-fA-F]{64}$/,
      "PII_ENCRYPTION_KEY must be 64 hex characters (32 bytes)",
    ),
  // Secret used to build a searchable, non-reversible index of personal data.
  PII_HASH_KEY: z
    .string()
    .min(32, "PII_HASH_KEY must be at least 32 characters long"),

  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),

  // Transfers at or above this amount (in cents) wait for an admin's approval.
  LARGE_TRANSFER_THRESHOLD_CENTS: z.coerce
    .number()
    .int()
    .positive()
    .default(1_000_000),
  MAX_ACCOUNTS_PER_USER: z.coerce.number().int().positive().default(10),

  MAX_FAILED_LOGINS: z.coerce.number().int().positive().default(5),
  LOCKOUT_MINUTES: z.coerce.number().int().positive().default(15),
  RATE_LIMIT_AUTH_MAX: z.coerce.number().int().positive().default(20),
  RATE_LIMIT_API_MAX: z.coerce.number().int().positive().default(300),

  COOKIE_SECURE: booleanString.optional(),
  COOKIE_SAMESITE: z.enum(["strict", "lax", "none"]).default("strict"),
  // Number of reverse proxies in front of the API (needed for correct client IPs).
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),

  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .optional(),
});

export type Env = z.infer<typeof envSchema> & {
  cookieSecure: boolean;
  logLevel: NonNullable<z.infer<typeof envSchema>["LOG_LEVEL"]>;
};

let cached: Env | undefined;

export class EnvValidationError extends Error {
  constructor(public readonly problems: string[]) {
    super(
      `Invalid environment configuration:\n${problems.map((p) => `  - ${p}`).join("\n")}`,
    );
    this.name = "EnvValidationError";
  }
}

export function parseEnv(source: NodeJS.ProcessEnv): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    throw new EnvValidationError(
      result.error.issues.map(
        (issue) => `${issue.path.join(".") || "env"}: ${issue.message}`,
      ),
    );
  }

  const data = result.data;
  const cookieSecure = data.COOKIE_SECURE ?? data.NODE_ENV === "production";

  if (data.COOKIE_SAMESITE === "none" && !cookieSecure) {
    throw new EnvValidationError([
      "COOKIE_SAMESITE=none requires secure cookies (COOKIE_SECURE=true)",
    ]);
  }
  // Low costs only exist to keep tests fast.
  if (data.NODE_ENV === "production" && data.BCRYPT_ROUNDS < 10) {
    throw new EnvValidationError([
      "BCRYPT_ROUNDS must be at least 10 in production",
    ]);
  }

  return {
    ...data,
    cookieSecure,
    logLevel: data.LOG_LEVEL ?? (data.NODE_ENV === "test" ? "silent" : "info"),
  };
}

/** Parsed and validated environment. Parsed once, on first use. */
export function env(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}

/** Only for tests that change process.env between cases. */
export function resetEnvCache(): void {
  cached = undefined;
}
