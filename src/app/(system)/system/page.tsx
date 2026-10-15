import Link from "next/link";
import { Suspense } from "react";

import { requireSystemAdmin } from "@/server/auth/guards";
import { getPlatformOverview } from "@/server/db/schoolRegistry";

import { Loading, PageTitle, SystemFrame } from "./parts";

export const metadata = { title: "System administration · School Performance Hub" };

async function Overview() {
  const session = await requireSystemAdmin("/system");
  const o = await getPlatformOverview(session);
  const stats = [
    { label: "Schools", value: o.schools, href: "/system/schools" },
    { label: "Active", value: o.active, href: "/system/schools" },
    { label: "Suspended", value: o.suspended, href: "/system/schools" },
    { label: "Archived", value: o.archived, href: "/system/schools" },
    { label: "System admins", value: o.systemAdmins, href: "/system/admins" },
    { label: "Register entries", value: o.integrations, href: "/system/integrations" },
  ];
  return (
    <>
      <SystemFrame session={session} />
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3" aria-label="Platform totals">
        {stats.map((s) => (
          <li key={s.label}>
            <Link href={s.href} className="flex flex-col rounded-lg border p-3 hover:bg-muted">
              <span className="text-2xl font-semibold">{s.value}</span>
              <span className="text-sm text-muted-foreground">{s.label}</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">
        You manage schools, staff access and the integrations register. You can’t read any school’s
        learners, lessons or records unless you start a logged, time-limited{" "}
        <Link href="/system/support" className="underline underline-offset-4">
          support session
        </Link>
        .
      </p>
    </>
  );
}

export default function SystemHome() {
  return (
    <>
      <PageTitle title="System administration" description="Fictional data only." />
      <Suspense fallback={<Loading />}>
        <Overview />
      </Suspense>
    </>
  );
}
