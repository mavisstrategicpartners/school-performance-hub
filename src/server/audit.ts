import "server-only";

import type { SessionContext } from "@/server/auth/types";
import { insertAuditRow } from "@/server/db/auditLog";
import { requireActiveSchool } from "@/server/db/requireActiveSchool";
import { SupportReadOnlyError } from "@/server/db/tenant";
import type { Db } from "@/server/db/types";

// Who did it. Normally the signed-in session (school comes from activeSchoolId). Narrow
// exceptions where there is no active school, and the school comes from the record itself:
//  - preTenant: a signed-in user accepting an invitation or switching into a school
//  - system:    bootstrapping a school before its first user exists
//  - platform:  system-admin activity (G-21, G-27): written with scope "platform"; schoolId is the
//               school acted on, or null. `by` is the system admin's session, or a system process.
export type AuditActor =
  | SessionContext
  | { preTenant: true; userId: string; schoolId: string }
  | { system: string; schoolId: string }
  | { platform: SessionContext | { system: string }; schoolId?: string | null };

export type AuditInput = {
  session: AuditActor;
  action: string; // school: "<resource>.<verb>", e.g. "grade.create"; platform: "school_create"
  resource: { type: string; id?: string | null };
  before?: unknown;
  after?: unknown;
  meta?: Record<string, unknown>;
};

// The only audit rows a session in support mode may produce: leaving it, its page views, signing out.
const SUPPORT_MODE_ACTIONS = new Set(["support_exit", "support_view", "session_sign_out"]);

const isSession = (a: unknown): a is SessionContext =>
  typeof a === "object" && a !== null && "user" in a && "activeSchoolId" in a;

function resolveActor(actor: AuditActor): {
  scope: "school" | "platform";
  schoolId: string | null;
  actorUserId: string | null;
  meta?: object;
} {
  if ("platform" in actor) {
    const by = actor.platform;
    const schoolId = actor.schoolId ?? null;
    if (isSession(by)) return { scope: "platform", schoolId, actorUserId: by.user.id };
    return { scope: "platform", schoolId, actorUserId: null, meta: { system: by.system } };
  }
  if ("system" in actor)
    return {
      scope: "school",
      schoolId: actor.schoolId,
      actorUserId: null,
      meta: { system: actor.system },
    };
  if ("preTenant" in actor)
    return { scope: "school", schoolId: actor.schoolId, actorUserId: actor.userId };
  return { scope: "school", schoolId: requireActiveSchool(actor), actorUserId: actor.user.id };
}

// Every create, update, approve, verify and export calls this, passing the transaction client
// so the audit row commits (or rolls back) with the write it describes. Because every write calls
// it, it is also the backstop for support mode: a session in support mode cannot write (G-21), and
// refusing here rolls the whole transaction back.
export async function audit(input: AuditInput, db: Db) {
  const by = "platform" in input.session ? input.session.platform : input.session;
  if (isSession(by) && by.support && !SUPPORT_MODE_ACTIONS.has(input.action)) {
    throw new SupportReadOnlyError();
  }
  const { scope, schoolId, actorUserId, meta: actorMeta } = resolveActor(input.session);
  return insertAuditRow(db, {
    scope,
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
