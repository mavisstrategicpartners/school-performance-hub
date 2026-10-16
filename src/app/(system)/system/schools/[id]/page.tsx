import Link from "next/link";
import { Suspense } from "react";

import { ActionForm, Field } from "@/components/action-form";
import { RoleBadge } from "@/components/role-badge";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { ROLES, ROLE_LABELS, SYSTEM_GRANTABLE_ROLES } from "@/lib/roles";
import { requireSystemAdmin } from "@/server/auth/guards";
import { listSchoolInvitationsForPlatform } from "@/server/db/invitation";
import { getSchoolForPlatform } from "@/server/db/schoolRegistry";

import { inviteStaffAction } from "../../actions";
import {
  Empty,
  Loading,
  PageTitle,
  SchoolStatusBadge,
  Section,
  SystemFrame,
  day,
} from "../../parts";

export const metadata = { title: "School · System administration" };

async function SchoolDetail({ params }: { params: PageProps<"/system/schools/[id]">["params"] }) {
  const { id } = await params;
  const session = await requireSystemAdmin(`/system/schools/${id}`);
  const [school, invitations] = await Promise.all([
    getSchoolForPlatform(session, id),
    listSchoolInvitationsForPlatform(session, id),
  ]);
  const closed = school.archivedAt !== null;

  return (
    <>
      <SystemFrame session={session} />
      <PageTitle
        title={school.name}
        description={`${school.type === "PUBLIC" ? "Public" : "Private"} · ${school.slug} · created ${day(school.createdAt)}`}
      />
      <Section title="Status">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <SchoolStatusBadge status={school.status} archivedAt={school.archivedAt} />
          {school.suspendedAt && !closed ? <span>since {day(school.suspendedAt)}</span> : null}
          {closed ? <span>archived {day(school.archivedAt!)}</span> : null}
        </div>
        {closed ? null : (
          <div className="flex flex-wrap gap-3 text-sm">
            <Link href={`/system/schools/${id}/suspend`} className="underline underline-offset-4">
              {school.status === "suspended" ? "Reactivate" : "Suspend"}
            </Link>
            <Link href={`/system/schools/${id}/archive`} className="underline underline-offset-4">
              Archive
            </Link>
          </div>
        )}
      </Section>

      <Section title={`Members (${school.memberCount})`}>
        <ul aria-label="Members by role" className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
          {ROLES.map((r) => (
            <li key={r} className="flex justify-between rounded border px-2 py-1">
              <span>{ROLE_LABELS[r]}</span>
              <span className="font-medium">{school.memberCounts[r] ?? 0}</span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">
          Counts only. Names and records need a support session.
        </p>
      </Section>

      {closed ? null : (
        <Section title="Invite staff">
          <ActionForm action={inviteStaffAction} submitLabel="Send invitation">
            <input type="hidden" name="schoolId" value={id} />
            <Field label="Email" htmlFor="staff-email">
              <Input id="staff-email" name="email" type="email" required autoComplete="off" />
            </Field>
            <Field label="Role" htmlFor="staff-role">
              <NativeSelect id="staff-role" name="role" defaultValue="admin">
                {SYSTEM_GRANTABLE_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <p className="text-xs text-muted-foreground">
              Staff roles only. Parents and learners are added by the school itself.
            </p>
          </ActionForm>
        </Section>
      )}

      <Section title={`Pending staff invitations (${invitations.length})`}>
        {invitations.length === 0 ? (
          <Empty>None.</Empty>
        ) : (
          <ul aria-label="Pending staff invitations" className="flex flex-col divide-y text-sm">
            {invitations.map((inv) => (
              <li key={inv.id} className="py-2">
                <div className="font-medium">{inv.email}</div>
                <div className="text-muted-foreground">
                  {inv.role ? <RoleBadge role={inv.role} /> : "—"} · expires {day(inv.expiresAt)}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}

export default function SchoolPage({ params }: PageProps<"/system/schools/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <SchoolDetail params={params} />
    </Suspense>
  );
}
