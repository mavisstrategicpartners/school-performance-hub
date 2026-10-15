import Link from "next/link";
import { Suspense } from "react";

import { requireSystemAdmin } from "@/server/auth/guards";
import { listAllSchools } from "@/server/db/schoolRegistry";

import { Empty, Loading, PageTitle, SchoolStatusBadge, SystemFrame } from "../parts";

export const metadata = { title: "Schools · System administration" };

async function Schools() {
  const session = await requireSystemAdmin("/system/schools");
  const schools = await listAllSchools(session);
  return (
    <>
      <SystemFrame session={session} />
      <Link
        href="/system/schools/new"
        className="self-start rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground"
      >
        Create a school
      </Link>
      {schools.length === 0 ? (
        <Empty>No schools yet.</Empty>
      ) : (
        <ul aria-label="Schools" className="flex flex-col divide-y rounded-lg border">
          {schools.map((s) => (
            <li key={s.id}>
              <Link
                href={`/system/schools/${s.id}`}
                className="flex flex-col gap-1 px-3 py-2 hover:bg-muted sm:flex-row sm:items-center sm:justify-between"
              >
                <span className="font-medium">{s.name}</span>
                <span className="flex items-center gap-2 text-sm text-muted-foreground">
                  {s.type === "PUBLIC" ? "Public" : "Private"} · {s.memberCount} members
                  <SchoolStatusBadge status={s.status} archivedAt={s.archivedAt} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function SchoolsPage() {
  return (
    <>
      <PageTitle title="Schools" description="Every school on the platform. Metadata only." />
      <Suspense fallback={<Loading />}>
        <Schools />
      </Suspense>
    </>
  );
}
