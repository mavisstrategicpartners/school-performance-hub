import { createAccessControl } from "better-auth/plugins/access";
import { defaultStatements } from "better-auth/plugins/organization/access";

import type { Role } from "@/lib/roles";

// Better Auth's organization roles, named exactly as our Role enum. Every role is granted
// nothing at the Better Auth level: all school data changes go through src/server/db/, where
// permissions.ts (can) is the single authority and every write is audited.
export const ac = createAccessControl(defaultStatements);

export const roles: Record<Role, ReturnType<typeof ac.newRole>> = {
  learner: ac.newRole({}),
  parent: ac.newRole({}),
  teacher: ac.newRole({}),
  hod: ac.newRole({}),
  principal: ac.newRole({}),
  admin: ac.newRole({}),
};
