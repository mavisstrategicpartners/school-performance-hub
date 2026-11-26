import Link from "next/link";
import { redirect } from "next/navigation";

import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import type { SessionContext } from "@/server/auth/types";
import {
  EXCEPTION_KINDS,
  EXCEPTION_LABELS,
  type ExceptionKind,
  type Exceptions,
  TREND_WEEKS,
  type Trends,
  getExceptions,
  getTrends,
} from "@/server/db/dashboard";
import { ForbiddenError } from "@/server/db/tenant";
import { STAFF_STATUS_LABELS } from "@/server/services/relief";

// The leadership exceptions dashboard (week 10) for the Principal (/principal, whole school) and
// HODs (/hod, their departments). `base` is the role's own area, for links to the full pages.

const forbidden = (error: unknown) => {
  if (error instanceof ForbiddenError) redirect("/forbidden");
  throw error;
};

// Where each list's full page lives in the role's area.
const FULL_PAGE: Record<ExceptionKind, (base: string) => string> = {
  curriculum: (base) => `${base}/pacing`,
  uncovered: (base) => `${base}/relief`,
  verifications: (base) => `${base}/verification`,
  referrals: () => "/teacher/referrals",
  appointments: () => "/teacher/appointments",
};

const EMPTY: Record<ExceptionKind, string> = {
  curriculum: "No class-subject is two or more weeks behind.",
  uncovered: "Every lesson today has a teacher or confirmed relief.",
  verifications: "No missed-lesson reports are waiting for a decision.",
  referrals: "No referral is past its due date.",
  appointments: "No meeting requests are waiting for staff.",
};

function Count({ n }: { n: number }) {
  return (
    <span
      className={cn(
        "shrink-0 rounded px-1.5 py-0.5 text-xs font-medium",
        n ? "bg-destructive text-destructive-foreground" : "bg-success-soft text-success-strong",
      )}
    >
      {n ? `${n} to act on` : "None"}
    </span>
  );
}

function Section({
  kind,
  count,
  base,
  children,
}: {
  kind: ExceptionKind;
  count: number;
  base: string;
  children: React.ReactNode;
}) {
  return (
    <section
      id={kind}
      aria-labelledby={`ex-${kind}`}
      className="flex flex-col gap-2 rounded-lg border p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 id={`ex-${kind}`} className="font-medium">
          {EXCEPTION_LABELS[kind]}
        </h2>
        <Count n={count} />
      </div>
      {count === 0 ? <p className="text-sm text-muted-foreground">{EMPTY[kind]}</p> : children}
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <Link href={FULL_PAGE[kind](base)} className="text-link underline-offset-4 hover:underline">
          Open the full page
        </Link>
        {count > 0 && (
          <a
            href={`/teacher/exceptions/export/${kind}`}
            className="text-link underline-offset-4 hover:underline"
            download
          >
            Export CSV
          </a>
        )}
      </div>
    </section>
  );
}

const list = "flex flex-col divide-y rounded-md border text-sm";
const item = "flex flex-col gap-0.5 p-2.5 sm:flex-row sm:items-start sm:justify-between sm:gap-3";
const meta = "text-xs text-muted-foreground";

function Lists({ e, base }: { e: Exceptions; base: string }) {
  return (
    <div className="flex flex-col gap-4">
      <Section kind="curriculum" count={e.curriculum.length} base={base}>
        <ul aria-label={EXCEPTION_LABELS.curriculum} className={list}>
          {e.curriculum.map((r) => (
            <li key={r.id} className={item}>
              <Link
                href={`${base}/pacing/${r.id}`}
                className="flex flex-col underline-offset-4 hover:underline"
              >
                <span className="font-medium">
                  {r.className} {r.subjectName}
                </span>
                <span className={meta}>
                  {r.teacherName} · {r.done} of {r.expected} topics
                  {r.acknowledged ? " · acknowledged this week" : ""}
                </span>
              </Link>
              <span className="flex shrink-0 flex-col items-start gap-1 sm:items-end">
                <span className="text-xs font-medium text-destructive">
                  {r.weeksBehind} weeks behind
                </span>
                {/* Human-initiated: a pre-filled form; the person picks the learner and submits. */}
                <Link
                  href={`/teacher/referrals/new?source=pacing&ref=${r.id}`}
                  className="text-xs text-link underline-offset-4 hover:underline"
                >
                  Start a referral
                </Link>
              </span>
            </li>
          ))}
        </ul>
      </Section>

      <Section kind="uncovered" count={e.uncovered.length} base={base}>
        <ul aria-label={EXCEPTION_LABELS.uncovered} className={list}>
          {e.uncovered.map((r) => (
            <li key={r.id} className={item}>
              <span className="flex flex-col">
                <span className="font-medium">
                  {r.className} {r.subjectName}
                </span>
                <span className={meta}>
                  {r.period} ({r.startTime}) · {r.teacherName},{" "}
                  {STAFF_STATUS_LABELS[r.teacherStatus].toLowerCase()}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </Section>

      <Section kind="verifications" count={e.verifications.length} base={base}>
        <ul aria-label={EXCEPTION_LABELS.verifications} className={list}>
          {e.verifications.map((r) => (
            <li key={r.id} className={item}>
              <span className="flex flex-col">
                <span className="font-medium">
                  {r.className} {r.subjectName}, {formatDate(r.date)}
                </span>
                <span className={meta}>
                  {r.teacherName} · {r.reports} {r.reports === 1 ? "report" : "reports"} ·{" "}
                  {r.responded ? "teacher responded" : "no response yet"}
                </span>
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {r.canDecide ? "Ready to decide" : "Waiting"}
              </span>
            </li>
          ))}
        </ul>
      </Section>

      <Section kind="referrals" count={e.referrals.length} base={base}>
        <ul aria-label={EXCEPTION_LABELS.referrals} className={list}>
          {e.referrals.map((r) => (
            <li key={r.id} className={item}>
              <Link
                href={`/teacher/referrals/${r.id}`}
                className="flex flex-col underline-offset-4 hover:underline"
              >
                <span className="font-medium">
                  {r.learnerName} <span className="text-muted-foreground">· {r.className}</span>
                </span>
                <span className={meta}>
                  Owner {r.ownerName} · was due {formatDate(r.dueDate)}
                </span>
              </Link>
              <span className="shrink-0 text-xs font-medium text-destructive">
                {r.daysOverdue} {r.daysOverdue === 1 ? "day" : "days"} overdue
              </span>
            </li>
          ))}
        </ul>
      </Section>

      <Section kind="appointments" count={e.appointments.length} base={base}>
        <ul aria-label={EXCEPTION_LABELS.appointments} className={list}>
          {e.appointments.map((r) => (
            <li key={r.id} className={item}>
              <span className="flex flex-col">
                <span className="font-medium">
                  {formatDate(r.date)}, {r.startTime} with {r.staffName}
                </span>
                <span className={meta}>
                  {r.parentName} about {r.learnerName} · {r.reason}
                </span>
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">
                Requested {formatDate(r.requestedOn)}
              </span>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

const pct = (n: number | null) => (n === null ? "–" : `${n}%`);

function TrendTable({ t }: { t: Trends }) {
  const rows: [string, (w: Trends["weeks"][number]) => string][] = [
    ["Lessons marked", (w) => String(w.lessonsMarked)],
    ["Lessons done", (w) => pct(w.completionRate)],
    ["Missed-lesson reports", (w) => String(w.reports)],
    ["Upheld / dismissed / undecided", (w) => `${w.upheld} / ${w.dismissed} / ${w.undecided}`],
    ["Referrals closed", (w) => String(w.referralsClosed)],
    [
      "Average days to close",
      (w) => (w.averageDaysToClose === null ? "–" : String(w.averageDaysToClose)),
    ],
    [t.scope === "school" ? "Active users" : "Active staff", (w) => String(w.activeUsers)],
  ];
  return (
    <section aria-labelledby="ex-trends" className="flex flex-col gap-2">
      <h2 id="ex-trends" className="font-medium">
        Trends, last {TREND_WEEKS} weeks
      </h2>
      <p className="text-sm text-muted-foreground">
        Counts only: no learner or staff names. Weeks start on Monday.
      </p>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <caption className="sr-only">Weekly trends</caption>
          <thead className="bg-muted/50 text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="p-2 text-left font-medium">
                Week of
              </th>
              {t.weeks.map((w) => (
                <th key={w.week} scope="col" className="p-2 text-right font-medium">
                  {w.week.slice(5).replace("-", "/")}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map(([label, value]) => (
              <tr key={label}>
                <th scope="row" className="p-2 text-left font-normal">
                  {label}
                </th>
                {t.weeks.map((w) => (
                  <td key={w.week} className="p-2 text-right tabular-nums">
                    {value(w)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export async function ExceptionsDashboard({
  session,
  base,
}: {
  session: SessionContext;
  base: "/principal" | "/hod";
}) {
  const loaded = await Promise.all([getExceptions(session), getTrends(session)]).catch((error) => {
    // The page already checked the role: an HOD refused here heads no department yet.
    if (base === "/hod" && error instanceof ForbiddenError) return null;
    return forbidden(error);
  });
  if (!loaded) {
    return (
      <>
        <h1 className="text-xl font-semibold">Exceptions</h1>
        <p className="text-sm text-muted-foreground">
          You don&apos;t head a department yet, so there is nothing to show here. Ask the school
          office to set you as a department&apos;s HOD.
        </p>
      </>
    );
  }
  const [e, t] = loaded;
  const total = EXCEPTION_KINDS.reduce((n, k) => n + e[k].length, 0);
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">Exceptions</h1>
        <p className="text-sm text-muted-foreground">
          {formatDate(e.date)}
          {e.week ? ` · term week ${e.week}` : ""} ·{" "}
          {e.scope === "school" ? "Whole school" : e.departments.join(", ")}
        </p>
      </div>
      <nav aria-label="Exception summary" className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {EXCEPTION_KINDS.map((k) => (
          <a
            key={k}
            href={`#${k}`}
            className="flex flex-col gap-0.5 rounded-lg border p-3 hover:bg-muted/50"
          >
            <span
              className={cn(
                "text-2xl font-semibold tabular-nums",
                e[k].length ? "text-destructive" : "text-success-strong",
              )}
            >
              {e[k].length}
            </span>
            <span className="text-xs text-muted-foreground">{EXCEPTION_LABELS[k]}</span>
          </a>
        ))}
      </nav>
      <p className="text-sm text-muted-foreground">
        {total
          ? `${total} ${total === 1 ? "item needs" : "items need"} attention.`
          : "Nothing needs attention right now."}
      </p>
      <Lists e={e} base={base} />
      <TrendTable t={t} />
    </>
  );
}
