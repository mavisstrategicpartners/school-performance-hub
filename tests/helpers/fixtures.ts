import { randomUUID } from "node:crypto";

import { bootstrapSchool } from "@/server/auth/bootstrap";
import { acceptInviteAsNewUser, cookieHeaderFrom, selectSchool, signIn } from "@/server/auth/flows";
import { createInvitation } from "@/server/db/invitation";
import { getSessionContext } from "@/server/auth/session";
import type { SessionContext } from "@/server/auth/types";

// Fictional fixtures only. Every call uses unique names so test files can run in parallel.
export const PASSWORD = "Fictional-Pass-123";

export function uid(prefix = "t") {
  return `${prefix}${randomUUID().slice(0, 8)}`;
}

export function fictionalEmail(label: string) {
  return `${label}.${uid("")}@fictional.test`;
}

export async function signInAs(identifier: string, password = PASSWORD) {
  const { headers } = await signIn(identifier, password, new Headers());
  return cookieHeaderFrom(headers);
}

export async function sessionFor(headers: Headers): Promise<SessionContext> {
  const session = await getSessionContext(headers);
  if (!session) throw new Error("expected a session");
  return session;
}

// Adds a member to the admin's school through the real path: admin invites, invitee accepts.
export async function addMember(
  adminSession: SessionContext,
  role: "teacher" | "hod" | "principal" | "admin" | "parent",
) {
  const email = fictionalEmail(role);
  const { invitation } = await createInvitation(adminSession, { email, role });
  const { headers } = await acceptInviteAsNewUser(
    { token: invitation.id, name: `Fictional ${role}`, password: PASSWORD },
    new Headers(),
  );
  const memberHeaders = cookieHeaderFrom(headers);
  return { email, headers: memberHeaders, session: await sessionFor(memberHeaders) };
}

// A fresh fictional school with a signed-in admin whose active school is set.
export async function schoolWithAdmin(label = "School") {
  const slug = uid("fictional-");
  const adminEmail = fictionalEmail("admin");
  const { school, userId } = await bootstrapSchool({
    school: { name: `${label} ${slug}`, slug, type: "PUBLIC" },
    admin: { name: `Admin of ${label}`, email: adminEmail, password: PASSWORD },
  });
  const headers = await signInAs(adminEmail);
  await selectSchool(await sessionFor(headers), school.id, headers);
  const session = await sessionFor(headers);
  return { school, adminUserId: userId, adminEmail, headers, session };
}
