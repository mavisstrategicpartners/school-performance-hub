import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { RiskBadge } from "@/components/risk-badge";
import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { formatDate } from "@/lib/dates";
import { requireRole } from "@/server/auth/guards";
import { getRiskList } from "@/server/db/risk";
import { ForbiddenError } from "@/server/db/tenant";
import { RISK_WINDOW_DAYS } from "@/server/services/risk";

export const metadata = { title: "Learners · School Performance Hub" };

type Search = PageProps<"/teacher/learners">["searchParams"];

// The green / amber / red learner list with visible reasons. A Teacher sees their own classes, an
// HOD their department's, the Principal everyone (src/server/db/risk.ts).
async function List({ searchParams }: { searchParams: Search }) {
  const session = await requireRole(["teacher", "hod", "principal"], "/teacher/learners");
  const params = await searchParams;
  const classId = typeof params.classId === "string" && params.classId ? params.classId : undefined;
  const list = await getRiskList(session, { classId }).catch((error) => {
    if (error instanceof ForbiddenError) redirect("/forbidden");
    throw error;
  });
  const counts = { red: 0, amber: 0, green: 0 };
  for (const l of list.learners) counts[l.risk]++;

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">Learners</h1>
        <p className="text-sm text-muted-foreground">
          Attendance and missed work over the last {RISK_WINDOW_DAYS} days (
          {formatDate(list.window.from)} to {formatDate(list.window.to)}) · {counts.red} at risk ·{" "}
          {counts.amber} to watch · {counts.green} on track
        </p>
      </div>
      {list.classes.length > 1 && (
        <form className="flex items-end gap-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="risk-class" className="text-sm font-medium">
              Class
            </label>
            <NativeSelect id="risk-class" name="classId" defaultValue={list.classId ?? ""}>
              <option value="">All my classes</option>
              {list.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </NativeSelect>
          </div>
          <Button type="submit" variant="outline">
            Show
          </Button>
        </form>
      )}
      {list.learners.length === 0 ? (
        <p className="text-sm text-muted-foreground">No learners in your classes.</p>
      ) : (
        <ol aria-label="Learners by risk" className="flex flex-col divide-y rounded-lg border">
          {list.learners.map((l) => (
            <li key={l.id} className="flex flex-col">
              <Link
                href={`/teacher/learners/${l.id}`}
                className="flex flex-col gap-1 p-3 hover:bg-muted/50 sm:flex-row sm:items-start sm:justify-between"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="font-medium">
                    {l.name} <span className="text-muted-foreground">· {l.className}</span>
                  </span>
                  {l.reasons.length > 0 && (
                    <span className="text-sm text-muted-foreground">{l.reasons.join(" · ")}</span>
                  )}
                  {l.openReferrals > 0 && (
                    <span className="text-xs text-muted-foreground">
                      {l.openReferrals} open referral{l.openReferrals === 1 ? "" : "s"}
                    </span>
                  )}
                </span>
                <RiskBadge risk={l.risk} />
              </Link>
              {/* Human-initiated only: opens a pre-filled form; nothing is created until submitted. */}
              {l.risk === "red" && (
                <Link
                  href={`/teacher/referrals/new?source=risk&learner=${l.id}`}
                  className="self-start px-3 pb-3 text-sm text-link underline-offset-4 hover:underline"
                  aria-label={`Start a referral for ${l.name}`}
                >
                  Start a referral
                </Link>
              )}
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

export default function LearnersPage({ searchParams }: { searchParams: Search }) {
  return (
    <RoleShell title="Learners" nav={navFor("teacher")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <List searchParams={searchParams} />
      </Suspense>
    </RoleShell>
  );
}
