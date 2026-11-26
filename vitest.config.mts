import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

const TEST_DATABASE_URL = "postgresql://sph:sph_local_dev@localhost:5432/sph_test?schema=public";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // `server-only` throws outside the React server runtime; tests run server code directly.
      "server-only": fileURLToPath(new URL("./tests/setup/server-only.ts", import.meta.url)),
    },
  },
  test: {
    include: [
      "tests/unit/**/*.test.ts",
      "tests/integration/**/*.test.ts",
      // Guards: static checks and the parent sweep (tests/guards/README.md)
      "tests/guards/**/*.test.ts",
      "src/**/*.test.ts",
    ],
    environment: "node",
    // Integration tests use a separate database (sph_test) in the local Docker Postgres, recreated
    // from migrations and emptied at the start of every run. Dev data is never touched.
    globalSetup: ["./tests/setup/global-setup.ts"],
    env: {
      DATABASE_URL: TEST_DATABASE_URL,
      BETTER_AUTH_SECRET: "test-secret-not-for-production-0123456789",
      BETTER_AUTH_URL: "http://localhost:3000",
      EMAIL_FROM: "School Performance Hub <no-reply@sph.local>",
      SMTP_HOST: "localhost",
      SMTP_PORT: "1025",
      RESEND_API_KEY: "",
    },
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
