import { Suspense } from "react";

import { ActionForm, Field } from "@/components/action-form";
import { RoleBadge } from "@/components/role-badge";
import { Input } from "@/components/ui/input";
import { requireSystemAdmin } from "@/server/auth/guards";
import { listPendingSystemAdminInvitations } from "@/server/db/invitation";
import { listSystemAdmins } from "@/server/db/systemAdmin";

import { inviteSystemAdminAction, revokeSystemAdminAction } from "../actions";
import { Empty, Loading, PageTitle, Section, SystemFrame, day } from "../parts";

export const metadata = { title: "System admins · System administration" };

async function Admins() {
  const session = await requireSystemAdmin("/system/admins");
  const [admins, pending] = await Promise.all([
    listSystemAdmins(session),
    listPendingSystemAdminInvitations(session),
  ]);
  return (
    <>
      <SystemFrame session={session} />
      <Section title="Invite a system administrator">
        <ActionForm action={inviteSystemAdminAction} submitLabel="Send invitation">
          <Field label="Email" htmlFor="sysadmin-email">
            <Input id="sysadmin-email" name="email" type="email" required autoComplete="off" />
          </Field>
        </ActionForm>
      </Section>

      <Section title={`Pending invitations (${pending.length})`}>
        {pending.length === 0 ? (
          <Empty>None.</Empty>
        ) : (
          <ul
            aria-label="Pending system admin invitations"
            className="flex flex-col divide-y text-sm"
          >
            {pending.map((inv) => (
              <li key={inv.id} className="py-2">
                {inv.email} · expires {day(inv.expiresAt)}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={`System administrators (${admins.length})`}>
        <ul aria-label="System administrators" className="flex flex-col divide-y">
          {admins.map((a) => {
            const isSelf = a.id === session.user.id;
            return (
              <li
                key={a.id}
                className="flex flex-col gap-2 py-2 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="text-sm">
                  <div className="font-medium">
                    {a.name} {isSelf ? <span className="text-muted-foreground">(you)</span> : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
                    {a.email} <RoleBadge role="system_admin" />
                  </div>
                </div>
                {isSelf ? (
                  <p className="text-xs text-muted-foreground">You can’t revoke your own access.</p>
                ) : (
                  <ActionForm
                    action={revokeSystemAdminAction}
                    submitLabel="Revoke"
                    className="flex flex-col gap-1"
                  >
                    <input type="hidden" name="userId" value={a.id} />
                  </ActionForm>
                )}
              </li>
            );
          })}
        </ul>
      </Section>
    </>
  );
}

export default function AdminsPage() {
  return (
    <>
      <PageTitle
        title="System administrators"
        description="The first was created by the bootstrap script; others are invited here."
      />
      <Suspense fallback={<Loading />}>
        <Admins />
      </Suspense>
    </>
  );
}
