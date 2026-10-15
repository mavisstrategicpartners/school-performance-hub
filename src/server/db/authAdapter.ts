import "server-only";

import { prismaAdapter } from "better-auth/adapters/prisma";

import { prisma } from "./client";

// Better Auth's database access. Lives in src/server/db/ so the raw Prisma client never leaves
// this folder. Better Auth only touches the global auth tables, Membership/Invitation lookups and
// Session.activeSchoolId; school data writes go through the tenant-scoped modules.
export const authDatabase = prismaAdapter(prisma, { provider: "postgresql" });
