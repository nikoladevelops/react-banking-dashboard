import { defineConfig, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config.ts";

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: "jsdom",
      environmentOptions: { jsdom: { url: "http://localhost/" } },
      env: { VITE_API_BASE_URL: "http://localhost/api" },
      setupFiles: ["./src/test/setup.ts"],
      css: false,
      restoreMocks: true,
      coverage: {
        provider: "v8",
        include: ["src/**/*.{ts,tsx}"],
        exclude: [
          "src/test/**",
          "src/main.tsx",
          "src/**/*.d.ts",
          "src/**/*.test.{ts,tsx}",
        ],
        // Floors just under the current numbers (static marketing pages are untested).
        thresholds: { lines: 65, statements: 65, functions: 55, branches: 55 },
      },
    },
  }),
);
