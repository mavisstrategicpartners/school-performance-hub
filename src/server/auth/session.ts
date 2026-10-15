import "server-only";

import { headers as nextHeaders } from "next/headers";

import { findActiveMembership } from "@/server/db/membership";

import { auth } from "./index";
import type { SessionContext } from "./types";

// The single entry point for "who is signed in". Server actions and src/server/db/ consume this,
// never Better Auth directly. Never throws on a null activeSchoolId; requireActiveSchool() does.
// If the active school no longer has an active membership for this user, the school is treated as
// unset (fail closed).
export async function getSessionContext(requestHeaders?: Headers): Promise<SessionContext | null> {
  const h = requestHeaders ?? (await nextHeaders());
  const result = await auth.api.getSession({ headers: h });
  if (!result) return null;

  const { user, session } = result;
  const sessionSchoolId = session.activeOrganizationId ?? null;
  const membership = sessionSchoolId ? await findActiveMembership(user.id, sessionSchoolId) : null;

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      username: (user as { username?: string | null }).username ?? null,
    },
    activeSchoolId: membership ? sessionSchoolId : null,
    role: membership?.role ?? null,
    membershipId: membership?.id ?? null,
  };
}
