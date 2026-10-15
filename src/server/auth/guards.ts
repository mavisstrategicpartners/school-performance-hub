import "server-only";

import { redirect } from "next/navigation";

import { loadActor } from "@/server/db/actor";

import { can } from "./permissions";
import { getSessionContext } from "./session";
import type { SessionContext } from "./types";

// Route guard for the (admin) screens: signed in, inside a school, and a School Admin by can().
// Server actions and the data layer check again; this guard only decides what the page renders.
export async function requireSchoolAdmin(): Promise<SessionContext> {
  const session = await getSessionContext();
  if (!session) redirect("/login?next=/admin");
  if (!session.activeSchoolId || !session.membershipId) redirect("/select-school");
  const actor = await loadActor(session);
  if (!can(actor, "update", { type: "school", schoolId: actor.schoolId })) redirect("/forbidden");
  return session;
}
