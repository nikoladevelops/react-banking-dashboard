// First import, before anything that reads the environment while loading
// (the logger does): fills process.env from server/.env.
import "dotenv/config";
import { runScript } from "./runScript.js";
import { seedAdmin, seedAdminConfigFromEnv } from "./seed.js";

await runScript("seed:admin", async () => {
  const config = seedAdminConfigFromEnv();
  const result = await seedAdmin(config);
  console.log(
    result === "created"
      ? `Admin "${config.username}" created.`
      : `Admin "${config.username}" already exists, nothing to do.`,
  );
});
