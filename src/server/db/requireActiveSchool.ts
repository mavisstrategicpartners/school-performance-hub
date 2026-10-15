// Compensating guard for nullable Session.activeSchoolId (decisions G-07, G-11).
// Every school-scoped query in src/server/db/ and every school-scoped server action
// calls this before touching tenant data. It fails closed: no active school, no access.

export type SessionWithSchool = { activeSchoolId?: string | null } | null | undefined;

export const ACTIVE_SCHOOL_REQUIRED = "ACTIVE_SCHOOL_REQUIRED";

export function requireActiveSchool(session: SessionWithSchool): string {
  const schoolId = session?.activeSchoolId;
  if (schoolId === null || schoolId === undefined) {
    throw new Error(ACTIVE_SCHOOL_REQUIRED);
  }
  return schoolId;
}
