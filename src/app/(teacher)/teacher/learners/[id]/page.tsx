import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";

import {
  MissedWorkForm,
  ReferralForm,
  ResolveMissedWork,
} from "@/components/early-warning-actions";
import { ReferralList } from "@/components/referral-list";
import { RiskBadge } from "@/components/risk-badge";
import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { formatDate } from "@/lib/dates";
import { ATTENDANCE_LABELS } from "@/lib/validation";
import { can } from "@/server/auth/permissions";
import { requireRole } from "@/server/auth/guards";
import { learnerFacts, loadActor } from "@/server/db/actor";
import { listReferralOwners, listReferrals } from "@/server/db/referral";
import { getLearnerRisk } from "@/server/db/risk";
import { ForbiddenError, NotFoundError } from "@/server/db/tenant";

export const metadata = { title: "Learner · School Performance Hub" };

type Params = PageProps<"/teacher/learners/[id]">["params"];

// One learner: risk level and reasons, attendance and missed work in the window, and referrals.
async function Detail({ params }: { params: Params }) {
  const { id } = await params;
  const session = await requireRole(["teacher", "hod", "principal"], `/teacher/learners/${id}`);
  const data = await getLearnerRisk(session, id).catch((error) => {
    if (error instanceof ForbiddenError) redirect("/forbidden");
    if (error instanceof NotFoundError) notFound();
    throw error;
  });
  const [{ referrals }, owners, actor, facts] = await Promise.all([
    listReferrals(session, { learnerId: id }),
    listReferralOwners(session),
    loadActor(session),
    learnerFacts(session.activeSchoolId!, id),
  ]);
  const canRefer = can(actor, "create", {
    type: "referral",
    schoolId: session.activeSchoolId!,
    ...facts!,
  });
  const { learner, attendance } = data;

  return (
    <>
      <div className="flex flex-col gap-1">
        <Link
          href="/teacher/learners"
          className="text-sm text-link underline-offset-4 hover:underline"
        >
          ← Learners
        </Link>
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-xl font-semibold">
            {learner.firstName} {learner.lastName}
          </h1>
          <RiskBadge risk={data.risk} />
        </div>
        <p className="text-sm text-muted-foreground">
          {learner.class.name} · {learner.admissionNumber}
        </p>
        {data.reasons.length > 0 && (
          <ul className="mt-1 list-disc pl-5 text-sm">
            {data.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        )}
      </div>

      <section className="flex flex-col gap-2" aria-labelledby="ld-attendance">
        <h2 id="ld-attendance" className="font-medium">
          Attendance since {formatDate(data.window.from)}
        </h2>
        {attendance.days === 0 ? (
          <p className="text-sm text-muted-foreground">No register taken in this period.</p>
        ) : (
          <>
            <p className="text-sm">
              {attendance.present} present · {attendance.late} late · {attendance.absent} absent (
              {attendance.days} days recorded)
            </p>
            {attendance.absences.length > 0 && (
              <ul className="flex flex-col text-sm text-muted-foreground">
                {attendance.absences.map((a) => (
                  <li key={a.date}>
                    {formatDate(a.date)}: {ATTENDANCE_LABELS[a.status]}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="ld-work">
        <h2 id="ld-work" className="font-medium">
          Missed work
        </h2>
        {data.missedWork.length === 0 ? (
          <p className="text-sm text-muted-foreground">None logged.</p>
        ) : (
          <ul aria-label="Missed work" className="flex flex-col divide-y rounded-lg border text-sm">
            {data.missedWork.map((w) => (
              <li key={w.id} className="flex items-start justify-between gap-3 p-3">
                <span>
                  {w.title} · {w.subjectName}
                  <span className="block text-xs text-muted-foreground">
                    Due {formatDate(w.dueDate)}
                    {w.resolved ? " · resolved" : ""}
                  </span>
                </span>
                {w.canResolve && <ResolveMissedWork id={w.id} />}
              </li>
            ))}
          </ul>
        )}
        {data.loggableSubjects.length > 0 && (
          <MissedWorkForm
            learnerId={learner.id}
            subjects={data.loggableSubjects}
            today={data.date}
          />
        )}
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="ld-referrals">
        <h2 id="ld-referrals" className="font-medium">
          Referrals
        </h2>
        {referrals.length === 0 ? (
          <p className="text-sm text-muted-foreground">No open or recent referrals.</p>
        ) : (
          <ReferralList referrals={referrals} showLearner={false} />
        )}
        {canRefer && (
          <div className="flex flex-col gap-2 rounded-lg border p-4">
            <h3 className="text-sm font-medium">New referral</h3>
            <ReferralForm
              learnerId={learner.id}
              owners={owners}
              defaultOwner={session.membershipId!}
              today={data.date}
            />
          </div>
        )}
      </section>
    </>
  );
}

export default function LearnerDetailPage({ params }: { params: Params }) {
  return (
    <RoleShell title="Learners" nav={navFor("teacher")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Detail params={params} />
      </Suspense>
    </RoleShell>
  );
}
