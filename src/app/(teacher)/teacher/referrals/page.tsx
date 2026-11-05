import { Suspense } from "react";

import { ReferralList } from "@/components/referral-list";
import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { requireRole } from "@/server/auth/guards";
import { listReferrals } from "@/server/db/referral";

export const metadata = { title: "Referrals · School Performance Hub" };

// Referrals the viewer owns or oversees (HOD: their department's learners; Principal: all).
// Overdue referrals are escalated to the Principal: they head the Principal's list.
async function Referrals() {
  const session = await requireRole(["teacher", "hod", "principal"], "/teacher/referrals");
  const { referrals } = await listReferrals(session);
  const overdue = referrals.filter((r) => r.overdue);
  const rest = referrals.filter((r) => !r.overdue);
  const principal = session.role === "principal";
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">Referrals</h1>
        <p className="text-sm text-muted-foreground">
          Open referrals, and those closed in the last 30 days. Start a referral from a
          learner&apos;s page.
        </p>
      </div>
      {overdue.length > 0 && (
        <section className="flex flex-col gap-2" aria-labelledby="rf-overdue">
          <h2 id="rf-overdue" className="font-medium">
            Overdue ({overdue.length}){principal ? ": escalated to you" : ""}
          </h2>
          <ReferralList referrals={overdue} />
        </section>
      )}
      <section className="flex flex-col gap-2" aria-labelledby="rf-all">
        <h2 id="rf-all" className="font-medium">
          {overdue.length ? "Other referrals" : "All referrals"}
        </h2>
        {rest.length === 0 ? (
          <p className="text-sm text-muted-foreground">No referrals.</p>
        ) : (
          <ReferralList referrals={rest} />
        )}
      </section>
    </>
  );
}

export default function ReferralsPage() {
  return (
    <RoleShell title="Referrals" nav={navFor("teacher")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Referrals />
      </Suspense>
    </RoleShell>
  );
}
