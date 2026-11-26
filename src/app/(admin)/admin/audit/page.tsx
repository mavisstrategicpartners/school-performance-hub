import { Suspense } from "react";

import { requireSchoolAdmin } from "@/server/auth/guards";
import { listAuditLog } from "@/server/db/auditLog";

import { Empty, Loading, PageTitle } from "../section";
import { formatAuditTime } from "@/lib/dates";

export const metadata = { title: "Audit log · School setup" };

// Read-only. Rows come from the tenant data layer, so only this school's entries are visible.
async function AuditRows() {
  const session = await requireSchoolAdmin();
  const rows = await listAuditLog(session, { take: 200 });
  if (rows.length === 0) return <Empty>Nothing recorded yet.</Empty>;
  return (
    <ol aria-label="Audit log" className="flex flex-col divide-y rounded-lg border text-sm">
      {rows.map((row) => (
        <li
          key={row.id}
          className="flex flex-col gap-0.5 px-3 py-2 sm:flex-row sm:items-baseline sm:gap-3"
        >
          <time
            dateTime={row.createdAt.toISOString()}
            className="shrink-0 font-mono text-xs text-muted-foreground"
          >
            {formatAuditTime(row.createdAt, { seconds: true })}
          </time>
          <span className="font-mono">{row.action}</span>
          <span className="text-muted-foreground">
            {row.actor ? row.actor.name : "system"} · {row.resourceType}
          </span>
        </li>
      ))}
    </ol>
  );
}

export default function AuditPage() {
  return (
    <>
      <PageTitle
        title="Audit log"
        description="Every create, update and approval in this school, newest first. Read-only."
      />
      <Suspense fallback={<Loading />}>
        <AuditRows />
      </Suspense>
    </>
  );
}
