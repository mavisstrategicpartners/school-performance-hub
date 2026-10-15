import "server-only";

import { redirect } from "next/navigation";

import type { Role } from "@/lib/roles";
import { loadActor } from "@/server/db/actor";
import { recordSupportView } from "@/server/db/supportAccess";

import { can } from "./permissions";
import { getSessionContext } from "./session";
import type { SessionContext } from "./types";

// Route guard for role areas (/learner, /parent, /teacher, /hod, /principal and their pages):
// signed in, inside a school, and holding one of the allowed roles there.
export async function requireRole(allowed: readonly Role[], next = "/"): Promise<SessionContext> {
  const session = await getSessionContext();
  if (!session) redirect(`/login?next=${encodeURIComponent(next)}`);
  if (!session.activeSchoolId || !session.role) redirect("/select-school");
  if (!allowed.includes(session.role)) redirect("/forbidden");
  return session;
}

// Route guard for the (admin) screens: signed in, inside a school, and a School Admin by can().
// Server actions and the data layer check again; this guard only decides what the page renders.
export async function requireSchoolAdmin(): Promise<SessionContext> {
  const session = await getSessionContext();
  if (!session) redirect("/login?next=/admin");
  if (!session.activeSchoolId || !session.membershipId) redirect("/select-school");
  const actor = await loadActor(session);
  if (!can(actor, "update", { type: "school", schoolId: session.activeSchoolId }))
    redirect("/forbidden");
  return session;
}

// Route guard for the (system) screens: signed in and a system administrator (G-22). Everyone
// else, School Admins included, gets 403. While support mode is active, every guarded page view
// writes one support_view audit row (G-21), so pass the page's path.
export async function requireSystemAdmin(path: string): Promise<SessionContext> {
  const session = await getSessionContext();
  if (!session) redirect(`/login?next=${encodeURIComponent(path)}`);
  if (!session.user.isSystemAdmin) redirect("/forbidden");
  await recordSupportView(session, path);
  return session;
}
