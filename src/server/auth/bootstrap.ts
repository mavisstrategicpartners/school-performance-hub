import "server-only";

import { randomBytes } from "node:crypto";

import { createFirstAdminMembership, createSchool, type SchoolType } from "@/server/db/bootstrap";
import {
  FirstSystemAdminExistsError,
  grantFirstSystemAdmin,
  systemAdminExists,
} from "@/server/db/systemAdmin";
import { findUserIdByEmail } from "@/server/db/user";

import { auth } from "./index";
import { captureResetLink } from "./resetLinkCapture";
import { withUserCreationAllowed } from "./userCreation";

// The ONLY route to the first system administrator (G-23, G-26): `pnpm system:add-admin <email>`.
// Refuses once any system admin exists (further ones are invited in-app at /system/admins).
// Creates the user if missing (with an unusable random password), grants the flag with one
// platform audit row, and returns a one-time set-password URL (a Better Auth reset link, 1 hour).
export async function bootstrapFirstSystemAdmin(input: { email: string; name?: string }) {
  const email = input.email.trim().toLowerCase();
  if (await systemAdminExists()) throw new FirstSystemAdminExistsError();

  let userId = await findUserIdByEmail(email);
  const created = !userId;
  if (!userId) {
    const { user } = await withUserCreationAllowed("system-admin-bootstrap", () =>
      auth.api.signUpEmail({
        body: {
          email,
          password: randomBytes(32).toString("base64url"),
          name: input.name?.trim() || "System Administrator",
        },
      }),
    );
    userId = user.id;
  }

  await grantFirstSystemAdmin(userId);

  const setPasswordUrl = await captureResetLink(() =>
    auth.api.requestPasswordReset({ body: { email, redirectTo: "/reset-password" } }),
  );
  if (!setPasswordUrl) throw new Error("Could not create a set-password link.");
  return { userId, created, setPasswordUrl };
}

// Creates a school and its first School Admin. Used by scripts/bootstrap-school.ts and test
// fixtures only; there is no HTTP route to it. Fictional data only until POPIA sign-off.
export async function bootstrapSchool(input: {
  school: { name: string; slug: string; type: SchoolType };
  admin: { name: string; email: string; password: string };
}) {
  const school = await createSchool(input.school);
  const email = input.admin.email.trim().toLowerCase();

  let userId = await findUserIdByEmail(email);
  if (!userId) {
    const { user } = await withUserCreationAllowed("bootstrap", () =>
      auth.api.signUpEmail({
        body: { email, password: input.admin.password, name: input.admin.name },
      }),
    );
    userId = user.id;
  }

  const membership = await createFirstAdminMembership({ schoolId: school.id, userId });
  return { school, userId, membershipId: membership.id };
}
