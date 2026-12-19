import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const scriptsDir = join(import.meta.dirname, "../../src/scripts");

/**
 * The logger reads the environment as soon as it is imported. A script that
 * imported anything before "dotenv/config" crashed with "Invalid environment
 * configuration" whenever its settings lived in server/.env, which is how
 * `npm run migrate` and `npm run seed:demo` are run locally.
 */
describe("scripts", () => {
  const entries = readdirSync(scriptsDir)
    .filter((file) => file.endsWith(".ts"))
    .map((file) => ({
      file,
      source: readFileSync(join(scriptsDir, file), "utf8"),
    }))
    .filter(({ source }) => /await runScript\(/.test(source));

  it("finds every script", () => {
    expect(entries.map(({ file }) => file).sort()).toEqual([
      "migrate.ts",
      "reconcile.ts",
      "seed-admin.ts",
      "seed-demo.ts",
    ]);
  });

  it.each(entries)(
    "$file loads .env before importing anything else",
    ({ source }) => {
      const firstImport = source.match(/^import .*$/m)?.[0];
      expect(firstImport).toBe('import "dotenv/config";');
    },
  );
});
