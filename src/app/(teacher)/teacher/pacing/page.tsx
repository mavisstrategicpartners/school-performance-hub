import Link from "next/link";
import { Suspense } from "react";

import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { requireRole } from "@/server/auth/guards";
import { type PacingRow, getMyPacing } from "@/server/db/pacing";
import { type Pace, paceSummary } from "@/server/services/pacing";

export const metadata = { title: "My pacing · School Performance Hub" };

// Amber for behind, green on pace; ahead uses the info tint. Always with a text label
// (docs/architecture.md, theme rules).
const TINT: Record<Pace, string> = {
  behind: "bg-warning-soft text-warning-strong",
  on_pace: "bg-success-soft text-success-strong",
  ahead: "bg-info-soft text-info-strong",
};
const BAR: Record<Pace, string> = {
  behind: "bg-warning",
  on_pace: "bg-success",
  ahead: "bg-info",
};

function Row({ row }: { row: PacingRow }) {
  const expected =
    row.byLastWeek === row.byThisWeek ? `${row.byThisWeek}` : `${row.byLastWeek}–${row.byThisWeek}`;
  const pct = (n: number) => (row.total ? `${Math.round((n / row.total) * 100)}%` : "0%");
  const latest = row.notes.at(-1);
  return (
    <li className="flex flex-col gap-2 rounded-lg border p-4">
      <div className="flex items-start justify-between gap-3">
        <h2 className="font-semibold">
          <Link href={`/teacher/pacing/${row.id}`} className="underline-offset-4 hover:underline">
            {row.subjectName} · {row.className}
          </Link>
        </h2>
        <span className={cn("shrink-0 rounded px-1.5 py-0.5 text-xs font-medium", TINT[row.pace])}>
          {paceSummary(row.pace, row.weeksBehind)}
        </span>
      </div>
      <p className="text-sm">
        <strong>{row.done}</strong> of {row.total} topics done · expected by now: {expected}
      </p>
      {/* Done so far, with a tick where this week's plan ends. Decorative: the text says it all. */}
      <div aria-hidden className="relative h-2 rounded-full bg-muted">
        <div className={cn("h-2 rounded-full", BAR[row.pace])} style={{ width: pct(row.done) }} />
        <div
          className="absolute -top-1 h-4 w-0.5 bg-foreground"
          style={{ left: pct(row.byThisWeek) }}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        {row.nextTopic
          ? `Next: week ${row.nextTopic.week}, ${row.nextTopic.title}`
          : row.total
            ? "All topics for the term are done."
            : "No topics planned for this term yet."}
        {row.notDone ? ` · ${row.notDone} lesson${row.notDone === 1 ? "" : "s"} not done` : ""}
      </p>
      {latest && latest.kind !== "response" && (
        <p className="text-sm">
          <Link
            href={`/teacher/pacing/${row.id}`}
            className="text-link underline-offset-4 hover:underline"
          >
            {latest.author.user.name}{" "}
            {latest.kind === "comment" ? "left a comment" : "acknowledged this"}. Read and respond
          </Link>
        </p>
      )}
    </li>
  );
}

async function Pacing() {
  const session = await requireRole(["teacher", "hod", "principal"], "/teacher/pacing");
  const { date, term, week, rows } = await getMyPacing(session);
  const behind = rows.filter((r) => r.pace === "behind").length;
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">My pacing</h1>
        <p className="text-sm text-muted-foreground">
          {term && week
            ? `${term.name} ${term.academicYear}, week ${week} · ${formatDate(date)}`
            : formatDate(date)}
          {rows.length ? ` · ${behind} of ${rows.length} behind` : ""}
        </p>
      </div>
      {!term ? (
        <p className="text-sm text-muted-foreground">No term is running today.</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">You have no classes assigned.</p>
      ) : (
        <ol className="flex flex-col gap-3">
          {rows.map((row) => (
            <Row key={row.id} row={row} />
          ))}
        </ol>
      )}
    </>
  );
}

export default function PacingPage() {
  return (
    <RoleShell title="My pacing" nav={navFor("teacher")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading your pacing…</p>}>
        <Pacing />
      </Suspense>
    </RoleShell>
  );
}
