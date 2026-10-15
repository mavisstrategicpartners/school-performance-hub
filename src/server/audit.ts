import "server-only";

import type { SessionContext } from "@/server/auth/types";
import { insertAuditRow } from "@/server/db/auditLog";
import { requireActiveSchool } from "@/server/db/requireActiveSchool";
import type { Db } from "@/server/db/types";

// Who did it. Normally the signed-in session (school comes from activeSchoolId). Two narrow
// exceptions where there is no active school yet, and the school comes from the record itself:
//  - preTenant: a signed-in user accepting an invitation or switching into a school
//  - system:    bootstrapping a school before its first user exists
export type AuditActor =
  | SessionContext
  | { preTenant: true; userId: string; schoolId: string }
  | { system: string; schoolId: string };

export type AuditInput = {
  session: AuditActor;
  action: string; // "<resource>.<verb>", e.g. "grade.create"
  resource: { type: string; id?: string | null };
  before?: unknown;
  after?: unknown;
  meta?: Record<string, unknown>;
};

function resolveActor(actor: AuditActor): {
  schoolId: string;
  actorUserId: string | null;
  meta?: object;
} {
  if ("system" in actor)
    return { schoolId: actor.schoolId, actorUserId: null, meta: { system: actor.system } };
  if ("preTenant" in actor) return { schoolId: actor.schoolId, actorUserId: actor.userId };
  return { schoolId: requireActiveSchool(actor), actorUserId: actor.user.id };
}

// Every create, update, approve, verify and export calls this, passing the transaction client
// so the audit row commits (or rolls back) with the write it describes.
export async function audit(input: AuditInput, db: Db) {
  const { schoolId, actorUserId, meta: actorMeta } = resolveActor(input.session);
  return insertAuditRow(db, {
    schoolId,
    actorUserId,
    action: input.action,
    resourceType: input.resource.type,
    resourceId: input.resource.id ?? null,
    before: input.before,
    after: input.after,
    meta: actorMeta || input.meta ? { ...actorMeta, ...input.meta } : undefined,
  });
}
