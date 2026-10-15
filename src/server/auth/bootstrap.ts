import "server-only";

import { createFirstAdminMembership, createSchool, type SchoolType } from "@/server/db/bootstrap";
import { findUserIdByEmail } from "@/server/db/user";

import { auth } from "./index";
import { withUserCreationAllowed } from "./userCreation";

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
