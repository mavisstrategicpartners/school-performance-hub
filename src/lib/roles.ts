// The six MVP roles. Values are exactly the Postgres `Role` enum values, because Better Auth
// writes the role string straight into Membership.role. Labels are for display only.
// "member" and "owner" (Better Auth defaults) are never valid roles in this app.

export const ROLES = ["learner", "parent", "teacher", "hod", "principal", "admin"] as const;

export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  learner: "Learner",
  parent: "Parent",
  teacher: "Teacher",
  hod: "HOD",
  principal: "Principal",
  admin: "School Admin",
};

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}
