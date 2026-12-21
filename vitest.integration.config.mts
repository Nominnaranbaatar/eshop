import path from "node:path";
import { defineConfig } from "vitest/config";

/**
 * DB-backed tests for checkout/payments (phase 5 "8 tests"). They create their own fixture
 * users/products (slug prefix `it-`, emails @example.com) and delete them afterwards.
 * Refuses to run against production (see tests/integration/setup.ts).
 */
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    alias: { "server-only": path.resolve(import.meta.dirname, "tests/stubs/server-only.ts") },
  },
  test: {
    include: ["tests/integration/**/*.test.ts"],
    setupFiles: ["tests/integration/setup.ts"],
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
