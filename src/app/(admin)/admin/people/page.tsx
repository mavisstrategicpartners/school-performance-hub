import { Suspense } from "react";

import { ActionForm, Field } from "@/components/action-form";
import { RoleBadge } from "@/components/role-badge";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { ROLES, ROLE_LABELS, isRole } from "@/lib/roles";
import { INVITABLE_ROLES } from "@/lib/validation";
import { requireSchoolAdmin } from "@/server/auth/guards";
import { listInvitations } from "@/server/db/invitation";
import { listMembers } from "@/server/db/membership";

import {
  changeRoleAction,
  inviteUserAction,
  revokeInvitationAction,
  setStatusAction,
} from "../actions";
import { Empty, Loading, PageTitle, Section } from "../section";
import { instantDate } from "@/lib/dates";

export const metadata = { title: "People · School setup" };

const roleBadge = (role: string | null) => (role && isRole(role) ? <RoleBadge role={role} /> : "—");

async function People() {
  const session = await requireSchoolAdmin();
  const [members, invitations] = await Promise.all([
    listMembers(session),
    listInvitations(session),
  ]);
  const pending = invitations.filter((i) => i.status === "pending");

  return (
    <>
      <Section title="Invite someone">
        <ActionForm action={inviteUserAction} submitLabel="Send invitation">
          <Field label="Email" htmlFor="invite-email">
            <Input id="invite-email" name="email" type="email" required autoComplete="off" />
          </Field>
          <Field label="Role" htmlFor="invite-role">
            <NativeSelect id="invite-role" name="role" required defaultValue="teacher">
              {INVITABLE_ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <p className="text-xs text-muted-foreground">
            Learners get school-issued usernames instead of email invitations.
          </p>
        </ActionForm>
      </Section>

      <Section title={`Pending invitations (${pending.length})`}>
        {pending.length === 0 ? (
          <Empty>No pending invitations.</Empty>
        ) : (
          <ul className="flex flex-col divide-y" aria-label="Pending invitations">
            {pending.map((inv) => (
              <li
                key={inv.id}
                className="flex flex-col gap-2 py-2 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="text-sm">
                  <div className="font-medium">{inv.email}</div>
                  <div className="text-muted-foreground">
                    {roleBadge(inv.role)} · expires {instantDate(inv.expiresAt)}
                  </div>
                </div>
                <ActionForm
                  action={revokeInvitationAction}
                  submitLabel="Revoke"
                  className="flex flex-col gap-1"
                >
                  <input type="hidden" name="invitationId" value={inv.id} />
                </ActionForm>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={`Members (${members.length})`}>
        <ul className="flex flex-col divide-y" aria-label="Members">
          {members.map((m) => {
            const isSelf = m.id === session.membershipId;
            return (
              <li key={m.id} className="flex flex-col gap-2 py-3">
                <div className="text-sm">
                  <div className="font-medium">
                    {m.user.name}{" "}
                    {isSelf ? <span className="text-muted-foreground">(you)</span> : null}
                  </div>
                  <div className="text-muted-foreground">
                    {m.user.email} · {roleBadge(m.role)}
                    {m.status === "suspended" ? " · suspended" : ""}
                  </div>
                </div>
                {isSelf ? null : (
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                    <ActionForm
                      action={changeRoleAction}
                      submitLabel="Change role"
                      className="flex flex-col gap-2 sm:flex-row sm:items-end"
                    >
                      <input type="hidden" name="membershipId" value={m.id} />
                      <NativeSelect
                        name="role"
                        defaultValue={m.role}
                        aria-label={`Role for ${m.user.name}`}
                        className="sm:w-40"
                      >
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABELS[r]}
                          </option>
                        ))}
                      </NativeSelect>
                    </ActionForm>
                    <ActionForm
                      action={setStatusAction}
                      submitLabel={m.status === "suspended" ? "Reactivate" : "Suspend"}
                      className="flex flex-col gap-1"
                    >
                      <input type="hidden" name="membershipId" value={m.id} />
                      <input
                        type="hidden"
                        name="status"
                        value={m.status === "suspended" ? "active" : "suspended"}
                      />
                    </ActionForm>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </Section>
    </>
  );
}

export default function PeoplePage() {
  return (
    <>
      <PageTitle
        title="People"
        description="Invite staff and parents, and manage roles. There is no public sign-up."
      />
      <Suspense fallback={<Loading />}>
        <People />
      </Suspense>
    </>
  );
}
