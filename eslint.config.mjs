import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";

const noPrisma = {
  group: ["@/generated/prisma", "@/generated/prisma/*", "@prisma/client", "@/server/db/client"],
  message: "Use the tenant-scoped data layer in src/server/db/ instead of Prisma directly.",
};

const noBetterAuth = {
  group: ["better-auth", "better-auth/*"],
  message:
    "Use getSessionContext() (src/server/auth/session.ts) and the flows in src/server/auth/ instead of Better Auth directly.",
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  prettier,
  // Architecture rule: nothing outside src/server/db/ calls Prisma directly.
  // All database access goes through the tenant-scoped layer in src/server/db/.
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/server/db/**"],
    rules: { "no-restricted-imports": ["error", { patterns: [noPrisma] }] },
  },
  // Pages, components and shared libs also never touch Better Auth directly (the auth route
  // handler is the one exception: it mounts Better Auth's HTTP endpoints).
  {
    files: ["src/app/**/*.{ts,tsx}", "src/components/**/*.{ts,tsx}", "src/lib/**/*.{ts,tsx}"],
    ignores: ["src/app/api/auth/**"],
    rules: { "no-restricted-imports": ["error", { patterns: [noPrisma, noBetterAuth] }] },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Generated Prisma client
    "src/generated/**",
  ]),
]);

export default eslintConfig;
