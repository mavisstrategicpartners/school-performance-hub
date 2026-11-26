import Link from "next/link";
import { Suspense } from "react";

import { ActionForm, Field } from "@/components/action-form";
import { Input } from "@/components/ui/input";
import {
  SUPPORT_DEFAULT_MINUTES,
  SUPPORT_MAX_MINUTES,
  SUPPORT_MIN_REASON,
  clockTime,
} from "@/lib/support";
import { requireSystemAdmin } from "@/server/auth/guards";
import { listAllSchools } from "@/server/db/schoolRegistry";
import { listSupportSessions } from "@/server/db/supportAccess";

import { enterSupportAction, exitSupportAction } from "../actions";
import { Empty, Loading, PageTitle, Section, SystemFrame } from "../parts";

import { SchoolPicker } from "./school-picker";
import { formatAuditTime } from "@/lib/dates";

export const metadata = { title: "Support mode · System administration" };

const stamp = (d: Date) => formatAuditTime(d);

async function Support() {
  const session = await requireSystemAdmin("/system/support");
  const [history, schools] = await Promise.all([
    listSupportSessions(session),
    session.support ? Promise.resolve([]) : listAllSchools(session),
  ]);
  const support = session.support;

  return (
    <>
      <SystemFrame session={session} />
      {support ? (
        <Section title="Active support session">
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            <dt className="text-muted-foreground">School</dt>
            <dd>{support.schoolName}</dd>
            <dt className="text-muted-foreground">Reason</dt>
            <dd className="break-words">{support.reason}</dd>
            <dt className="text-muted-foreground">Expires</dt>
            <dd>{clockTime(support.expiresAt, support.schoolTimezone)}</dd>
          </dl>
          <nav aria-label="Support views" className="flex flex-wrap gap-3 text-sm">
            <Link href="/system/support/view" className="underline underline-offset-4">
              School overview
            </Link>
            <Link href="/system/support/view/learners" className="underline underline-offset-4">
              Learners
            </Link>
          </nav>
          <ActionForm action={exitSupportAction} submitLabel="Exit support mode">
            <p className="text-sm">Ends access now. A new session needs a new reason.</p>
          </ActionForm>
        </Section>
      ) : (
        <Section title="Start a support session">
          <ActionForm action={enterSupportAction} submitLabel="Start support session">
            <SchoolPicker schools={schools.filter((s) => !s.archivedAt)} />
            <Field label="Reason" htmlFor="support-reason">
              <textarea
                id="support-reason"
                name="reason"
                required
                minLength={SUPPORT_MIN_REASON}
                maxLength={500}
                rows={3}
                className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-base md:text-sm"
              />
            </Field>
            <Field
              label={`Duration in minutes (max ${SUPPORT_MAX_MINUTES})`}
              htmlFor="support-minutes"
            >
              <Input
                id="support-minutes"
                name="durationMinutes"
                type="number"
                min={1}
                max={SUPPORT_MAX_MINUTES}
                defaultValue={SUPPORT_DEFAULT_MINUTES}
                required
              />
            </Field>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="confirmed" required className="mt-1" />
              <span>
                I understand this gives me read-only access to one school, that every page I view is
                recorded with my reason, and that I can’t change anything.
              </span>
            </label>
          </ActionForm>
        </Section>
      )}

      <Section title="Recent support sessions">
        {history.length === 0 ? (
          <Empty>None yet.</Empty>
        ) : (
          <ul aria-label="Recent support sessions" className="flex flex-col divide-y text-sm">
            {history.map((h) => (
              <li key={h.id} className="flex flex-col gap-0.5 py-2">
                <span className="font-medium">
                  {h.school.name} · {h.systemAdmin.name}
                </span>
                <span className="text-muted-foreground">
                  {stamp(h.startedAt)} UTC · {h.endedAt ? `ended (${h.endReason})` : "open"}
                </span>
                <span className="break-words text-muted-foreground">{h.reason}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}

export default function SupportPage() {
  return (
    <>
      <PageTitle
        title="Support mode"
        description="Time-limited, read-only access to one school, recorded in the platform audit log."
      />
      <Suspense fallback={<Loading />}>
        <Support />
      </Suspense>
    </>
  );
}
