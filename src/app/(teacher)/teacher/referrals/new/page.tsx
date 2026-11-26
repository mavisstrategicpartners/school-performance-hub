import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";

import { ReferralForm } from "@/components/early-warning-actions";
import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { REFERRAL_SOURCES } from "@/lib/validation";
import { requireRole } from "@/server/auth/guards";
import { ReferralRuleError, getReferralDraft } from "@/server/db/referral";
import { ForbiddenError, NotFoundError } from "@/server/db/tenant";

export const metadata = { title: "Start a referral · School Performance Hub" };

type Search = PageProps<"/teacher/referrals/new">["searchParams"];
const one = (v: string | string[] | undefined) => (typeof v === "string" && v ? v : null);

// "Start a referral" (week 10): opened from a red learner on the risk list, a verified missed-lesson
// report, or red pacing on the dashboard, with the form pre-filled from that source. A person always
// chooses and submits; nothing is created by opening this page.
async function Draft({ searchParams }: { searchParams: Search }) {
  const session = await requireRole(["teacher", "hod", "principal"], "/teacher/referrals/new");
  const params = await searchParams;
  const source = one(params.source) ?? "manual";
  if (!(REFERRAL_SOURCES as readonly string[]).includes(source)) notFound();
  const draft = await getReferralDraft(session, {
    source: source as (typeof REFERRAL_SOURCES)[number],
    sourceRef: one(params.ref),
    learnerId: one(params.learner),
  }).catch((e) => {
    if (e instanceof ForbiddenError) redirect("/forbidden");
    if (e instanceof NotFoundError) notFound();
    if (e instanceof ReferralRuleError) return { error: e.message };
    throw e;
  });
  if ("error" in draft) {
    return (
      <>
        <h1 className="text-xl font-semibold">Start a referral</h1>
        <p role="alert" className="text-sm text-destructive">
          {draft.error}
        </p>
      </>
    );
  }
  const learner = draft.learnerFixed ? draft.learners[0] : null;
  return (
    <>
      <div className="flex flex-col gap-1">
        <Link
          href="/teacher/referrals"
          className="text-sm text-link underline-offset-4 hover:underline"
        >
          ← Referrals
        </Link>
        <h1 className="text-xl font-semibold">
          Start a referral
          {learner && (
            <>
              {" "}
              for {learner.name}{" "}
              <span className="text-muted-foreground">· {learner.className}</span>
            </>
          )}
        </h1>
        {draft.label && (
          <p className="text-sm text-muted-foreground">Started from: {draft.label}</p>
        )}
        <p className="text-sm text-muted-foreground">
          Check the details, choose who owns it and by when, then create it. Nothing is created
          until you do.
        </p>
      </div>
      <section className="rounded-lg border p-4" aria-label="New referral">
        <ReferralForm
          learnerId={learner?.id}
          learners={learner ? undefined : draft.learners}
          owners={draft.owners}
          defaultOwner={draft.defaultOwner}
          today={draft.today}
          reason={draft.reason}
          source={draft.source}
          sourceRef={draft.sourceRef}
        />
      </section>
    </>
  );
}

export default function StartReferralPage({ searchParams }: { searchParams: Search }) {
  return (
    <RoleShell title="Referrals" nav={navFor("teacher")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Draft searchParams={searchParams} />
      </Suspense>
    </RoleShell>
  );
}
