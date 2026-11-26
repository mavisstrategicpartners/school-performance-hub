"use client";

import { useActionState } from "react";

import { ActionForm, Field } from "@/components/action-form";
import { FormMessage, SubmitButton } from "@/components/form-parts";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { addDays } from "@/lib/dates";
import { ROLE_LABELS, type Role } from "@/lib/roles";
import {
  ATTENDANCE_LABELS,
  ATTENDANCE_STATUSES,
  REFERRAL_ENTRY_KINDS,
  REFERRAL_ENTRY_LABELS,
} from "@/lib/validation";
import {
  addReferralEntryAction,
  closeReferralAction,
  createReferralAction,
  recordMissedWorkAction,
  resolveMissedWorkAction,
  saveRegisterAction,
} from "@/server/actions/earlyWarning";

// Same look as the pacing note box (pacing-note-form.tsx).
const textarea =
  "w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring md:text-sm dark:bg-input/30";

// Today's register: one row per learner, everyone present unless changed, one save.
export function RegisterForm({
  classId,
  learners,
}: {
  classId: string;
  learners: { id: string; firstName: string; lastName: string; status: string | null }[];
}) {
  const [state, action] = useActionState(saveRegisterAction, undefined);
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="classId" value={classId} />
      <ol aria-label="Register" className="flex flex-col divide-y rounded-lg border">
        {learners.map((l) => {
          const id = `att-${l.id}`;
          return (
            <li key={l.id} className="flex items-center justify-between gap-3 px-3 py-2">
              <label htmlFor={id} className="min-w-0 truncate text-sm">
                {l.lastName}, {l.firstName}
              </label>
              <NativeSelect
                id={id}
                name={`status:${l.id}`}
                defaultValue={l.status ?? "present"}
                className="w-28 shrink-0"
              >
                {ATTENDANCE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {ATTENDANCE_LABELS[s]}
                  </option>
                ))}
              </NativeSelect>
            </li>
          );
        })}
      </ol>
      <FormMessage state={state} />
      <SubmitButton className="w-full sm:w-auto sm:self-start">Save register</SubmitButton>
    </form>
  );
}

export function MissedWorkForm({
  learnerId,
  subjects,
  today,
}: {
  learnerId: string;
  subjects: { id: string; name: string }[];
  today: string;
}) {
  return (
    <ActionForm action={recordMissedWorkAction} submitLabel="Log missed work">
      <input type="hidden" name="learnerId" value={learnerId} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Subject" htmlFor="mw-subject">
          <NativeSelect
            id="mw-subject"
            name="classSubjectId"
            required
            defaultValue={subjects[0]?.id}
          >
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Work" htmlFor="mw-title">
          <Input id="mw-title" name="title" required maxLength={120} placeholder="Homework 3" />
        </Field>
        <Field label="Was due" htmlFor="mw-due">
          <Input id="mw-due" name="dueDate" type="date" required max={today} defaultValue={today} />
        </Field>
      </div>
    </ActionForm>
  );
}

export function ResolveMissedWork({ id }: { id: string }) {
  const [state, action] = useActionState(resolveMissedWorkAction, undefined);
  return (
    <form action={action} className="flex flex-col items-end gap-1">
      <input type="hidden" name="missedWorkId" value={id} />
      <SubmitButton className="h-7 px-2 text-xs">Resolved</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

// A new referral. From a learner page the learner is fixed; from "Start a referral" on a class-level
// source (a verified report, red pacing) the person chooses the learner. The reason may be pre-filled
// and is always editable; nothing is created until the person submits.
export function ReferralForm({
  learnerId,
  learners,
  owners,
  defaultOwner,
  today,
  reason = "",
  source = "manual",
  sourceRef = null,
}: {
  learnerId?: string;
  learners?: { id: string; name: string; className: string }[];
  owners: { membershipId: string; name: string; role: Role }[];
  defaultOwner: string;
  today: string;
  reason?: string;
  source?: string;
  sourceRef?: string | null;
}) {
  return (
    <ActionForm action={createReferralAction} submitLabel="Create referral">
      <input type="hidden" name="source" value={source} />
      {sourceRef && <input type="hidden" name="sourceRef" value={sourceRef} />}
      {learnerId ? (
        <input type="hidden" name="learnerId" value={learnerId} />
      ) : (
        <Field label="Learner" htmlFor="ref-learner">
          <NativeSelect id="ref-learner" name="learnerId" required defaultValue="">
            <option value="" disabled>
              Choose the learner
            </option>
            {learners?.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name} ({l.className})
              </option>
            ))}
          </NativeSelect>
        </Field>
      )}
      <Field label="Reason" htmlFor="ref-reason">
        <textarea
          id="ref-reason"
          name="reason"
          rows={3}
          required
          maxLength={1000}
          defaultValue={reason}
          className={textarea}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Owner" htmlFor="ref-owner">
          <NativeSelect
            id="ref-owner"
            name="ownerMembershipId"
            required
            defaultValue={defaultOwner}
          >
            {owners.map((o) => (
              <option key={o.membershipId} value={o.membershipId}>
                {o.name} ({ROLE_LABELS[o.role]})
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Due by" htmlFor="ref-due">
          <Input
            id="ref-due"
            name="dueDate"
            type="date"
            required
            min={addDays(today, 1)}
            defaultValue={addDays(today, 14)}
          />
        </Field>
      </div>
    </ActionForm>
  );
}

export function ReferralEntryForm({ referralId }: { referralId: string }) {
  return (
    <ActionForm action={addReferralEntryAction} submitLabel="Add to log">
      <input type="hidden" name="referralId" value={referralId} />
      <Field label="Type" htmlFor="re-kind">
        <NativeSelect id="re-kind" name="kind" defaultValue="action">
          {REFERRAL_ENTRY_KINDS.map((k) => (
            <option key={k} value={k}>
              {REFERRAL_ENTRY_LABELS[k]}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Note" htmlFor="re-body">
        <textarea
          id="re-body"
          name="body"
          rows={3}
          required
          maxLength={1000}
          className={textarea}
        />
      </Field>
    </ActionForm>
  );
}

export function CloseReferralForm({ referralId }: { referralId: string }) {
  return (
    <ActionForm action={closeReferralAction} submitLabel="Close referral">
      <input type="hidden" name="referralId" value={referralId} />
      <Field label="Outcome" htmlFor="rc-outcome">
        <textarea
          id="rc-outcome"
          name="outcome"
          rows={3}
          required
          maxLength={1000}
          className={textarea}
        />
      </Field>
    </ActionForm>
  );
}
