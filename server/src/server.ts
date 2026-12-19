import "dotenv/config";
import { EnvValidationError, env } from "./config/env.js";

async function main(): Promise<void> {
  try {
    env();
  } catch (err) {
    if (err instanceof EnvValidationError) {
      console.error(`\n${err.message}\n\nSee server/.env.example.\n`);
      process.exit(1);
    }
    throw err;
  }

  // Imported after env validation so that module-level config reads succeed.
  const { createApp } = await import("./app.js");
  const { connectDB, disconnectDB } = await import("./config/db.js");
  const { logger } = await import("./config/logger.js");

  await connectDB(env().MONGO_URI);
  const { applyCollectionValidators } = await import("./config/dbGuards.js");
  await applyCollectionValidators();

  const app = createApp();
  const server = app.listen(env().PORT, () => {
    logger.info(`API listening on http://localhost:${env().PORT}`);
  });

  const shutdown = (signal: string) => {
    logger.info({ signal }, "Shutting down");
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
    // Do not hang forever on keep-alive connections.
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

main().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
