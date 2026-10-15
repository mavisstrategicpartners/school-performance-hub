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

// Where each role lands after sign-in and choosing a school.
export const HOME_FOR_ROLE: Record<Role, string> = {
  learner: "/learner",
  parent: "/parent",
  teacher: "/teacher",
  hod: "/hod",
  principal: "/principal",
  admin: "/admin",
};

// Roles a system administrator may grant in any school (G-24). Parent and learner accounts stay
// school-managed (G-03, G-09).
export const SYSTEM_GRANTABLE_ROLES = ["admin", "principal", "hod", "teacher"] as const;
export type SystemGrantableRole = (typeof SYSTEM_GRANTABLE_ROLES)[number];

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}
