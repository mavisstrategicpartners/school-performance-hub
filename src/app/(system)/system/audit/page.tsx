import { Suspense } from "react";

import { requireSystemAdmin } from "@/server/auth/guards";
import { listPlatformAudit } from "@/server/db/platformAudit";

import { Empty, Loading, PageTitle, SystemFrame } from "../parts";
import { formatAuditTime } from "@/lib/dates";

export const metadata = { title: "Platform audit · System administration" };

// Read-only. Platform rows only; a school's own activity stays in that school's audit log.
async function Rows() {
  const session = await requireSystemAdmin("/system/audit");
  const rows = await listPlatformAudit(session, 200);
  return (
    <>
      <SystemFrame session={session} />
      {/* A plain link: the export is a GET route handler that writes its own audit row. */}
      <a
        href="/system/audit/export"
        className="self-start rounded-md border px-3 py-1.5 text-sm hover:bg-muted"
        download
      >
        Export CSV
      </a>
      {rows.length === 0 ? (
        <Empty>Nothing recorded yet.</Empty>
      ) : (
        <ol
          aria-label="Platform audit log"
          className="flex flex-col divide-y rounded-lg border text-sm"
        >
          {rows.map((row) => (
            <li key={row.id} className="flex flex-col gap-0.5 px-3 py-2">
              <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:gap-3">
                <time
                  dateTime={row.createdAt.toISOString()}
                  className="shrink-0 font-mono text-xs text-muted-foreground"
                >
                  {formatAuditTime(row.createdAt, { seconds: true })}
                </time>
                <span className="font-mono">{row.action}</span>
                <span className="text-muted-foreground">
                  {row.actor ? row.actor.name : "system"}
                  {row.school ? ` · ${row.school.name}` : ""}
                  {row.resourceType === "page" && row.resourceId ? ` · ${row.resourceId}` : ""}
                </span>
              </div>
              {row.action === "support_enter" && row.meta && typeof row.meta === "object" ? (
                <p className="text-xs text-muted-foreground">
                  Reason: {String((row.meta as { reason?: unknown }).reason ?? "")}
                </p>
              ) : null}
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

export default function PlatformAuditPage() {
  return (
    <>
      <PageTitle
        title="Platform audit log"
        description="System-admin activity: schools, invitations, support access, the register. Read-only."
      />
      <Suspense fallback={<Loading />}>
        <Rows />
      </Suspense>
    </>
  );
}
