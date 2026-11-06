import { Suspense } from "react";

import { Placeholder, RoleShell } from "@/components/role-shell";
import { ROLE_LABELS, type Role } from "@/lib/roles";
import { requireRole } from "@/server/auth/guards";
import { getActiveSchool } from "@/server/db/school";

const TEACHING: Role[] = ["teacher", "hod", "principal"];

// "Home" goes to "/", which routes each role to its own home (an HOD on a shared page lands on /hod).
export function navFor(role: Role) {
  const home = { href: "/", label: "Home" };
  if (role === "parent") {
    return [
      home,
      { href: "/parent/notices", label: "Notices" },
      { href: "/parent/consent", label: "Consent forms" },
      { href: "/parent/appointments", label: "Meetings" },
      { href: "/parent/messages", label: "Messages" },
    ];
  }
  if (role === "learner") return [home, { href: "/learner/notices", label: "Notices" }];
  if (!TEACHING.includes(role)) return [home];
  return [
    home,
    { href: "/teacher/today", label: "Today's lessons" },
    { href: "/teacher/pacing", label: "My pacing" },
    { href: "/teacher/timetable", label: "My timetable" },
    { href: "/teacher/reports", label: "Lesson reports" },
    { href: "/teacher/attendance", label: "Attendance" },
    { href: "/teacher/learners", label: "Learners" },
    { href: "/teacher/referrals", label: "Referrals" },
    { href: "/teacher/notices", label: "Notices" },
    { href: "/teacher/appointments", label: "Parent meetings" },
    { href: "/teacher/messages", label: "Messages" },
    ...(role === "hod"
      ? [
          { href: "/hod/pacing", label: "Department pacing" },
          { href: "/hod/verification", label: "Verification" },
          { href: "/hod/relief", label: "Relief" },
          { href: "/hod/curriculum", label: "Curriculum" },
        ]
      : []),
    ...(role === "principal"
      ? [
          { href: "/principal/pacing", label: "School pacing" },
          { href: "/principal/verification", label: "Verification" },
          { href: "/principal/relief", label: "Relief" },
          { href: "/principal/notices", label: "Publish notices" },
          { href: "/principal/consent", label: "Consent forms" },
        ]
      : []),
  ];
}

async function Welcome({ role, comingNext }: { role: Role; comingNext: string }) {
  const session = await requireRole([role], `/${role}`);
  const school = await getActiveSchool(session);
  return (
    <Placeholder heading={`${ROLE_LABELS[role]} home`}>
      <p>
        Signed in as <strong className="text-foreground">{session.user.name}</strong> at{" "}
        <strong className="text-foreground">{school.name}</strong>.
      </p>
      <p className="mt-2">{comingNext}</p>
    </Placeholder>
  );
}

// Placeholder home for a role. Real dashboards replace the text in later weeks.
export function RoleHome({ role, comingNext }: { role: Role; comingNext: string }) {
  return (
    <RoleShell title={ROLE_LABELS[role]} nav={navFor(role)}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Welcome role={role} comingNext={comingNext} />
      </Suspense>
    </RoleShell>
  );
}
