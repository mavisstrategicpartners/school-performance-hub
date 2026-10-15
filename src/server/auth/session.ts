import "server-only";

import { headers as nextHeaders } from "next/headers";

import { findActiveMembership } from "@/server/db/membership";
import { resolveSupportForUser } from "@/server/db/supportAccess";
import { isSystemAdmin } from "@/server/db/user";

import { auth } from "./index";
import type { SessionContext } from "./types";

// The single entry point for "who is signed in". Server actions and src/server/db/ consume this,
// never Better Auth directly. Never throws on a null activeSchoolId; requireActiveSchool() does.
// If the active school no longer has an active membership for this user (or the school is
// suspended or archived), the school is treated as unset (fail closed).
//
// System admins (G-22): the flag is read from the database on every call. While they have an open,
// unexpired support session (G-21), the context is that one school, read-only: activeSchoolId is
// the support school, role and membershipId are null, and `support` is set.
export async function getSessionContext(requestHeaders?: Headers): Promise<SessionContext | null> {
  const h = requestHeaders ?? (await nextHeaders());
  const result = await auth.api.getSession({ headers: h });
  if (!result) return null;

  const { user, session } = result;
  const systemAdmin = await isSystemAdmin(user.id);
  const userView = {
    id: user.id,
    name: user.name,
    email: user.email,
    username: (user as { username?: string | null }).username ?? null,
    isSystemAdmin: systemAdmin,
  };

  const support = systemAdmin ? await resolveSupportForUser(user.id) : null;
  if (support) {
    return {
      user: userView,
      activeSchoolId: support.schoolId,
      role: null,
      membershipId: null,
      support,
    };
  }

  const sessionSchoolId = session.activeOrganizationId ?? null;
  const membership = sessionSchoolId ? await findActiveMembership(user.id, sessionSchoolId) : null;

  return {
    user: userView,
    activeSchoolId: membership ? sessionSchoolId : null,
    role: membership?.role ?? null,
    membershipId: membership?.id ?? null,
    support: null,
  };
}
