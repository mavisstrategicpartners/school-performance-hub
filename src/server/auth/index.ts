import "server-only";

import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { organization, username } from "better-auth/plugins";

import { authDatabase } from "@/server/db/authAdapter";
import { sendEmail } from "@/server/email";

import { ac, roles } from "./access";
import { offerResetLink } from "./resetLinkCapture";
import { isUserCreationAllowed } from "./userCreation";

// Better Auth endpoints reachable over HTTP (/api/auth/*). Everything else, including sign-up and
// all organization admin endpoints, is server-side only: our server actions call auth.api.*
// directly, after permission checks and with audit logging.
const HTTP_ALLOWED = new Set([
  "/get-session",
  "/sign-in/email",
  "/sign-in/username",
  "/sign-out",
  "/request-password-reset",
  "/reset-password",
  "/ok",
  "/error",
]);

function isHttpAllowed(path: string): boolean {
  // GET /reset-password/:token is the link in the reset email; it redirects to our page.
  return HTTP_ALLOWED.has(path) || path.startsWith("/reset-password/");
}

export const auth = betterAuth({
  appName: "School Performance Hub",
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.BETTER_AUTH_URL,
  database: authDatabase,

  emailAndPassword: {
    enabled: true,
    minPasswordLength: 10,
    revokeSessionsOnPasswordReset: true,
    resetPasswordTokenExpiresIn: 60 * 60,
    sendResetPassword: async ({ user, url }) => {
      // The first-system-admin bootstrap prints the link instead of emailing it.
      if (offerResetLink(url)) return;
      // Learners have synthetic .internal addresses; sendEmail drops those (G-09).
      await sendEmail({
        to: user.email,
        subject: "Reset your School Performance Hub password",
        text: `Use this link to set a new password. It expires in 1 hour.\n\n${url}\n\nIf you did not ask for this, ignore this email.`,
      });
    },
  },

  databaseHooks: {
    user: {
      create: {
        // No public sign-up: users are created only via invitation acceptance or bootstrap.
        before: async (user) => {
          if (!isUserCreationAllowed()) return false;
          return { data: user };
        },
      },
    },
  },

  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.request && !isHttpAllowed(ctx.path)) {
        throw new APIError("NOT_FOUND");
      }
    }),
  },

  plugins: [
    username(),
    organization({
      ac,
      roles,
      creatorRole: "admin",
      allowUserToCreateOrganization: false,
      disableOrganizationDeletion: true,
      schema: {
        session: { fields: { activeOrganizationId: "activeSchoolId" } },
        organization: {
          modelName: "school",
          additionalFields: {
            type: { type: "string", required: true, input: true },
            timezone: { type: "string", required: false, defaultValue: "Africa/Johannesburg" },
          },
        },
        member: {
          modelName: "membership",
          fields: { organizationId: "schoolId" },
          additionalFields: {
            status: { type: "string", required: false, defaultValue: "active", input: false },
          },
        },
        invitation: { fields: { organizationId: "schoolId" } },
      },
    }),
    // Must stay last: lets server actions set auth cookies.
    nextCookies(),
  ],
});
