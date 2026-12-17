import "dotenv/config";
import { EnvValidationError, env } from "../config/env.js";

/** Validates env, connects to MongoDB, runs `task`, then disconnects. */
export async function runScript(
  name: string,
  task: () => Promise<number | void>,
): Promise<void> {
  try {
    env();
  } catch (err) {
    if (err instanceof EnvValidationError) {
      console.error(err.message);
      process.exit(1);
    }
    throw err;
  }
  const { connectDB, disconnectDB } = await import("../config/db.js");
  let exitCode: number;
  try {
    await connectDB(env().MONGO_URI);
    exitCode = (await task()) ?? 0;
  } catch (err) {
    console.error(
      `[${name}] failed:`,
      err instanceof Error ? err.message : err,
    );
    exitCode = 1;
  } finally {
    await disconnectDB();
  }
  process.exit(exitCode);
}
