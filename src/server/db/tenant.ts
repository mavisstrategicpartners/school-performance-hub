import "server-only";

import type { SessionContext } from "@/server/auth/types";

import { requireActiveSchool } from "./requireActiveSchool";

export class NotSignedInError extends Error {
  constructor() {
    super("NOT_SIGNED_IN");
  }
}

export class ForbiddenError extends Error {
  constructor(detail?: string) {
    super(detail ? `FORBIDDEN: ${detail}` : "FORBIDDEN");
  }
}

// Support mode is read-only (G-21). Raised by authorize(), the auth flows and audit().
export class SupportReadOnlyError extends ForbiddenError {
  constructor() {
    super("support mode is read-only. Exit support mode to make changes");
  }
}

export function assertNotInSupport(session: Pick<SessionContext, "support"> | null | undefined) {
  if (session?.support) throw new SupportReadOnlyError();
}

export class NotFoundError extends Error {
  constructor(what: string) {
    super(`NOT_FOUND: ${what}`);
  }
}

export type Tenant = { schoolId: string; userId: string; session: SessionContext };

// First line of every school-scoped function in src/server/db/. The schoolId always comes from
// the session, never from the caller, so a caller cannot ask for another school's rows.
export function tenant(session: SessionContext | null | undefined): Tenant {
  if (!session?.user) throw new NotSignedInError();
  const schoolId = requireActiveSchool(session);
  return { schoolId, userId: session.user.id, session };
}
