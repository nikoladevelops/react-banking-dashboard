import { ConflictError } from "../utils/errors.js";
import { Role } from "../enums/role.enum.js";
import userRepository from "../repositories/userRepository.js";
import { createUser } from "../services/userService.js";
import { registerSchema } from "../validation/auth.schemas.js";

export interface SeedAdminConfig {
  username: string;
  password: string;
  email: string;
}

/**
 * Creates the first admin from environment variables. Never runs on server
 * start, and never uses a default password.
 */
export async function seedAdmin(
  config: SeedAdminConfig,
): Promise<"created" | "exists"> {
  if (await userRepository.findByUsername(config.username)) return "exists";

  const parsed = registerSchema.safeParse({
    username: config.username,
    password: config.password,
    confirmPassword: config.password,
    email: config.email,
    egn: "0000000000",
    fullNameCyrillic: "Администратор",
    fullNameLatin: "Administrator",
    phone: "+359000000000",
    address: "Head office",
  });
  if (!parsed.success) {
    throw new Error(
      `Invalid admin seed data: ${parsed.error.issues.map((i) => `${i.path.join(".")} (${i.message})`).join(", ")}`,
    );
  }

  try {
    await createUser({ ...parsed.data, role: Role.ADMIN });
    return "created";
  } catch (err) {
    if (err instanceof ConflictError) return "exists";
    throw err;
  }
}

export function seedAdminConfigFromEnv(
  source: NodeJS.ProcessEnv = process.env,
): SeedAdminConfig {
  const username = source.SEED_ADMIN_USERNAME;
  const password = source.SEED_ADMIN_PASSWORD;
  const email = source.SEED_ADMIN_EMAIL;
  if (!username || !password || !email) {
    throw new Error(
      "Set SEED_ADMIN_USERNAME, SEED_ADMIN_PASSWORD and SEED_ADMIN_EMAIL to seed an admin.",
    );
  }
  return { username, password, email };
}
