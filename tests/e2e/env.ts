// Shared settings for the Playwright run. Fictional data only.
export const E2E_PORT = 3100;

export const E2E_ENV = {
  DATABASE_URL: "postgresql://sph:sph_local_dev@localhost:5432/sph_test?schema=public",
  BETTER_AUTH_SECRET: "e2e-secret-not-for-production-0123456789",
  BETTER_AUTH_URL: `http://localhost:${E2E_PORT}`,
  EMAIL_FROM: "School Performance Hub <no-reply@sph.local>",
  SMTP_HOST: "localhost",
  SMTP_PORT: "1025",
  RESEND_API_KEY: "",
};

export const ADMIN = {
  email: "e2e.admin@fictional.test",
  password: "E2e-Admin-Pass-123",
  school: "E2E Fictional High School",
};

// The first system admin, created in global setup by the real `pnpm system:add-admin` script.
// Its one-time set-password link is passed to the tests in E2E_SYSADMIN_SET_PASSWORD_URL.
export const SYSADMIN = {
  email: "e2e.sysadmin@fictional.test",
  password: "E2e-Sysadmin-Pass-123",
};
