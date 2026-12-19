import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    setupFiles: ["./tests/helpers/env.ts"],
    restoreMocks: true,
    projects: [
      {
        extends: true,
        test: { name: "unit", include: ["tests/unit/**/*.test.ts"] },
      },
      {
        extends: true,
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
          globalSetup: ["./tests/helpers/globalSetup.ts"],
          // Every file gets its own database on a shared in-memory replica set.
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
    ],
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/scripts/**", "src/server.ts", "src/**/*.d.ts"],
      reporter: ["text-summary", "html", "lcov"],
      // Floors just under the current numbers: CI fails if coverage drops.
      thresholds: { lines: 90, statements: 90, functions: 90, branches: 75 },
    },
  },
});
