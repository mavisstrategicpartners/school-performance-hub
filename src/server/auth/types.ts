import type { Role } from "@/lib/roles";

// The only session shape the rest of the app sees. Produced by getSessionContext() in
// src/server/auth/session.ts; server actions and src/server/db/ never read Better Auth directly.
export type SessionContext = {
  user: { id: string; name: string; email: string; username: string | null };
  // Nullable by design (G-07, G-11). requireActiveSchool() guards every tenant read/write.
  activeSchoolId: string | null;
  role: Role | null;
  membershipId: string | null;
};
