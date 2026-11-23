import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";

import { CloseReferralForm, ReferralEntryForm } from "@/components/early-warning-actions";
import { ReferralStatus } from "@/components/referral-list";
import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { formatDate, isoDate } from "@/lib/dates";
import { REFERRAL_ENTRY_LABELS } from "@/lib/validation";
import { requireRole } from "@/server/auth/guards";
import { getReferral } from "@/server/db/referral";
import { ForbiddenError, NotFoundError } from "@/server/db/tenant";

export const metadata = { title: "Referral · School Performance Hub" };

type Params = PageProps<"/teacher/referrals/[id]">["params"];

// One referral: why, owner, due date, its log (actions, evidence, parent contacts) and outcome.
async function Detail({ params }: { params: Params }) {
  const { id } = await params;
  const session = await requireRole(["teacher", "hod", "principal"], `/teacher/referrals/${id}`);
  const r = await getReferral(session, id).catch((error) => {
    if (error instanceof ForbiddenError) redirect("/forbidden");
    if (error instanceof NotFoundError) notFound();
    throw error;
  });
  return (
    <>
      <div className="flex flex-col gap-1">
        <Link
          href="/teacher/referrals"
          className="text-sm text-link underline-offset-4 hover:underline"
        >
          ← Referrals
        </Link>
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-xl font-semibold">
            <Link
              href={`/teacher/learners/${r.learnerId}`}
              className="underline-offset-4 hover:underline"
            >
              {r.learnerName}
            </Link>{" "}
            <span className="text-muted-foreground">· {r.className}</span>
          </h1>
          <ReferralStatus status={r.status} overdue={r.overdue} />
        </div>
        <p className="text-sm text-muted-foreground">
          Owner {r.ownerName} · due {formatDate(r.dueDate)} · referred by {r.createdBy} on{" "}
          {formatDate(isoDate(r.createdAt))}
        </p>
      </div>
      {r.sourceLabel && (
        <p className="text-sm text-muted-foreground">Started from: {r.sourceLabel}</p>
      )}
      <p className="rounded-md bg-muted p-3 text-sm">{r.reason}</p>

      <section className="flex flex-col gap-3" aria-labelledby="rd-log">
        <h2 id="rd-log" className="font-medium">
          Log
        </h2>
        {r.entries.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing logged yet.</p>
        ) : (
          <ol
            aria-label="Referral log"
            className="flex flex-col divide-y rounded-lg border text-sm"
          >
            {r.entries.map((e) => (
              <li key={e.id} className="flex flex-col gap-0.5 p-3">
                <span className="text-xs text-muted-foreground">
                  {REFERRAL_ENTRY_LABELS[e.kind]} · {e.author} · {formatDate(isoDate(e.createdAt))}
                </span>
                <span>{e.body}</span>
              </li>
            ))}
          </ol>
        )}
        {r.canAct && <ReferralEntryForm referralId={r.id} />}
      </section>

      {r.outcome ? (
        <section className="flex flex-col gap-2" aria-labelledby="rd-outcome">
          <h2 id="rd-outcome" className="font-medium">
            Outcome
          </h2>
          <p className="text-sm">{r.outcome}</p>
        </section>
      ) : (
        r.canClose && (
          <section className="flex flex-col gap-2 rounded-lg border p-4" aria-labelledby="rd-close">
            <h2 id="rd-close" className="font-medium">
              Close with an outcome
            </h2>
            <CloseReferralForm referralId={r.id} />
          </section>
        )
      )}
    </>
  );
}

export default function ReferralDetailPage({ params }: { params: Params }) {
  return (
    <RoleShell title="Referrals" nav={navFor("teacher")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Detail params={params} />
      </Suspense>
    </RoleShell>
  );
}
