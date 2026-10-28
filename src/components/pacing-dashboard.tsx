import Link from "next/link";
import { redirect } from "next/navigation";

import { Field } from "@/components/action-form";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import type { SessionContext } from "@/server/auth/types";
import { type DashboardRow, getDepartmentPacing } from "@/server/db/pacing";
import { ForbiddenError } from "@/server/db/tenant";
import { ALERT_LABELS, ALERT_THRESHOLDS, type Alert } from "@/server/services/pacing";

import { AlertBadge } from "./pacing-badge";

type Params = { [key: string]: string | string[] | undefined };

const TILE: Record<Alert, string> = {
  red: "border-destructive",
  amber: "border-warning",
  green: "border-success",
};

// The red/amber/green pacing dashboard, per teacher, subject and class. HOD: their departments;
// Principal: every department (getDepartmentPacing decides). Each row opens `${basePath}/<id>`.
export async function PacingDashboard({
  session,
  params,
  basePath,
}: {
  session: SessionContext;
  params: Params;
  basePath: string;
}) {
  const departmentId = typeof params.departmentId === "string" ? params.departmentId : undefined;
  // An HOD who heads no department yet has no dashboard.
  const { date, term, week, departments, department, rows } = await getDepartmentPacing(
    session,
    departmentId,
  ).catch((error) => {
    if (error instanceof ForbiddenError) redirect("/forbidden");
    throw error;
  });
  const count = (alert: Alert) => rows.filter((r) => r.alert === alert).length;
  const open = rows.filter((r) => r.alert !== "green" && !r.acknowledged).length;

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">
          {department ? `${department.name} pacing` : "Department pacing"}
        </h1>
        <p className="text-sm text-muted-foreground">
          {term && week
            ? `${term.name} ${term.academicYear}, week ${week} · ${formatDate(date)}`
            : formatDate(date)}
        </p>
      </div>

      {departments.length > 1 && (
        <form method="get" className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <Field label="Department" htmlFor="pd-department">
            <NativeSelect
              id="pd-department"
              name="departmentId"
              defaultValue={department?.id ?? ""}
            >
              <option value="">All departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Button type="submit" variant="outline">
            Show
          </Button>
        </form>
      )}

      {!term ? (
        <p className="text-sm text-muted-foreground">No term is running today.</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No classes are assigned in this department.</p>
      ) : (
        <>
          <section aria-label="Summary" className="grid grid-cols-3 gap-2">
            {(["red", "amber", "green"] as const).map((alert) => (
              <div key={alert} className={cn("rounded-lg border border-l-4 p-3", TILE[alert])}>
                <p className="text-2xl font-semibold">{count(alert)}</p>
                <p className="text-xs text-muted-foreground">{ALERT_LABELS[alert]}</p>
              </div>
            ))}
          </section>
          <p className="text-xs text-muted-foreground">
            Amber at {ALERT_THRESHOLDS.amber} week behind, red at {ALERT_THRESHOLDS.red} or more
            (provisional, to be confirmed with MSP). {open} alert{open === 1 ? "" : "s"} not yet
            acknowledged this week.
          </p>
          <ol aria-label="Pacing by teacher" className="flex flex-col gap-2">
            {rows.map((row) => (
              <Row key={row.id} row={row} href={`${basePath}/${row.id}`} />
            ))}
          </ol>
        </>
      )}
    </>
  );
}

function Row({ row, href }: { row: DashboardRow; href: string }) {
  const latest = row.notes.at(-1);
  return (
    <li className="rounded-lg border">
      <Link
        href={href}
        className="flex flex-col gap-1 p-3 hover:bg-muted/50 sm:flex-row sm:items-center sm:justify-between"
      >
        <span className="flex min-w-0 flex-col">
          <span className="font-medium">{row.teacherName}</span>
          <span className="text-sm text-muted-foreground">
            {row.subjectName} · {row.className} · {row.done} of {row.total} topics done, expected{" "}
            {row.byLastWeek === row.byThisWeek
              ? row.byThisWeek
              : `${row.byLastWeek}–${row.byThisWeek}`}
          </span>
          {row.alert !== "green" && (
            <span className="text-xs text-muted-foreground">
              {row.acknowledged
                ? `Acknowledged by ${row.acknowledged.author.user.name}`
                : "Not acknowledged this week"}
              {latest?.kind === "response" ? " · teacher responded" : ""}
            </span>
          )}
        </span>
        <AlertBadge
          alert={row.alert}
          pace={row.pace}
          weeksBehind={row.weeksBehind}
          className="self-start sm:self-center"
        />
      </Link>
    </li>
  );
}
