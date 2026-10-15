import Link from "next/link";
import { Suspense } from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ROLE_LABELS, isRole } from "@/lib/roles";
import { getSessionContext } from "@/server/auth/session";
import { getInvitationForAcceptance } from "@/server/db/invitation";
import { findUserIdByEmail } from "@/server/db/user";

import { NewAccountForm, SignedInAcceptForm } from "./accept-forms";

export const metadata = { title: "Accept invitation · School Performance Hub" };

const UNUSABLE: Record<string, string> = {
  accepted: "This invitation has already been used.",
  expired: "This invitation has expired. Ask your school for a new one.",
  canceled: "This invitation was cancelled.",
  rejected: "This invitation was declined.",
};

async function InviteBody({ params }: { params: PageProps<"/accept-invite/[token]">["params"] }) {
  const { token } = await params;
  const inv = await getInvitationForAcceptance(token);
  if (!inv) return <p className="text-sm">This invitation link is not valid.</p>;
  if (!inv.usable)
    return (
      <p className="text-sm">{UNUSABLE[inv.reason ?? ""] ?? "This invitation can't be used."}</p>
    );

  const roleLabel = isRole(inv.role) ? ROLE_LABELS[inv.role] : "member of staff";
  const intro =
    inv.kind === "system_admin" ? (
      <p className="text-sm">
        <strong>{inv.email}</strong> is invited to become a <strong>system administrator</strong> of
        School Performance Hub. Reading any school’s content needs a logged, time-limited support
        session.
      </p>
    ) : (
      <p className="text-sm">
        <strong>{inv.schoolName}</strong> has invited <strong>{inv.email}</strong> to join as{" "}
        <strong>{roleLabel}</strong>.
      </p>
    );

  const session = await getSessionContext();
  if (session) {
    if (session.user.email.toLowerCase() !== inv.email.toLowerCase()) {
      return (
        <div className="flex flex-col gap-3 text-sm">
          {intro}
          <p>You’re signed in as {session.user.email}, which is a different account.</p>
          <Link href="/logout" className="underline underline-offset-4">
            Sign out, then open this link again
          </Link>
        </div>
      );
    }
    return (
      <div className="flex flex-col gap-4">
        {intro}
        <SignedInAcceptForm token={token} />
      </div>
    );
  }

  if (await findUserIdByEmail(inv.email)) {
    return (
      <div className="flex flex-col gap-3 text-sm">
        {intro}
        <p>You already have an account.</p>
        <Link
          href={`/login?next=/accept-invite/${encodeURIComponent(token)}`}
          className="underline underline-offset-4"
        >
          Sign in to accept
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {intro}
      <NewAccountForm token={token} email={inv.email} />
    </div>
  );
}

export default function AcceptInvitePage({ params }: PageProps<"/accept-invite/[token]">) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Join your school</CardTitle>
        <CardDescription>Accounts are created only by invitation from the school.</CardDescription>
      </CardHeader>
      <CardContent>
        <Suspense fallback={<p className="text-sm">Checking your invitation…</p>}>
          <InviteBody params={params} />
        </Suspense>
      </CardContent>
    </Card>
  );
}
