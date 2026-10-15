import type { Role } from "@/lib/roles";

// An open, unexpired support session (G-21): read-only access to ONE school.
export type SupportContext = {
  sessionId: string;
  schoolId: string;
  schoolName: string;
  schoolTimezone: string;
  reason: string;
  startedAt: Date;
  expiresAt: Date;
};

// The only session shape the rest of the app sees. Produced by getSessionContext() in
// src/server/auth/session.ts; server actions and src/server/db/ never read Better Auth directly.
export type SessionContext = {
  // isSystemAdmin: platform flag (G-22), read from the database on every request.
  user: {
    id: string;
    name: string;
    email: string;
    username: string | null;
    isSystemAdmin: boolean;
  };
  // Nullable by design (G-07, G-11). requireActiveSchool() guards every tenant read/write.
  // In support mode this is the support session's school, and role/membershipId are null.
  activeSchoolId: string | null;
  role: Role | null;
  membershipId: string | null;
  // Set only while a system admin has an open, unexpired support session.
  support: SupportContext | null;
};
