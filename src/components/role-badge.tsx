import { ROLE_LABELS, type Role } from "@/lib/roles";

// Muted brand tints (tokens in globals.css): teaching staff purple, administrators magenta,
// families neutral. Text on each tint passes WCAG AA.
const TINT: Record<Role | "system_admin", string> = {
  teacher: "bg-badge-staff text-badge-staff-foreground",
  hod: "bg-badge-staff text-badge-staff-foreground",
  principal: "bg-badge-staff text-badge-staff-foreground",
  admin: "bg-badge-admin text-badge-admin-foreground",
  system_admin: "bg-badge-admin text-badge-admin-foreground",
  learner: "bg-badge-family text-badge-family-foreground",
  parent: "bg-badge-family text-badge-family-foreground",
};

export function RoleBadge({ role }: { role: Role | "system_admin" }) {
  const label = role === "system_admin" ? "System admin" : ROLE_LABELS[role];
  return (
    <span className={`inline-block rounded px-1.5 py-0.5 text-xs font-medium ${TINT[role]}`}>
      {label}
    </span>
  );
}
