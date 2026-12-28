import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": path.resolve("src"), "@messages": path.resolve("messages") },
  },
  test: {
    include: ["tests/{unit,db,api}/**/*.test.ts"],
    globalSetup: "tests/support/database.ts",
    testTimeout: 30_000,
  },
});
