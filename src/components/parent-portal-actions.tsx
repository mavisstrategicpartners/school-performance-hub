"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import { ActionForm, Field } from "@/components/action-form";
import { FormMessage, SubmitButton } from "@/components/form-parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { NOTICE_AUDIENCES, NOTICE_AUDIENCE_LABELS } from "@/lib/validation";
import {
  acknowledgeNoticeAction,
  closeConsentRequestAction,
  publishConsentRequestAction,
  publishNoticeAction,
  recordConsentAction,
  withdrawNoticeAction,
} from "@/server/actions/parentPortal";

// Same look as the pacing note box (pacing-note-form.tsx).
const textarea =
  "w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring md:text-sm dark:bg-input/30";

type Grade = { id: string; name: string };

function GradeSelect({ id, grades, label }: { id: string; grades: Grade[]; label: string }) {
  return (
    <Field label={label} htmlFor={id}>
      <NativeSelect id={id} name="gradeId" defaultValue="">
        <option value="">All grades</option>
        {grades.map((g) => (
          <option key={g.id} value={g.id}>
            {g.name}
          </option>
        ))}
      </NativeSelect>
    </Field>
  );
}

// A one-button form (withdraw, close, acknowledge) with its result underneath.
function OneButton({
  action,
  name,
  value,
  label,
}: {
  action: typeof withdrawNoticeAction;
  name: string;
  value: string;
  label: string;
}) {
  const [state, formAction] = useActionState(action, undefined);
  return (
    <form action={formAction} className="flex flex-col items-start gap-1">
      <input type="hidden" name={name} value={value} />
      <SubmitButton className="h-8 px-3 text-sm">{label}</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

// ─── Notices ───────────────────────────────────────────────

export function PublishNoticeForm({ grades }: { grades: Grade[] }) {
  return (
    <ActionForm action={publishNoticeAction} submitLabel="Publish notice">
      <Field label="Title" htmlFor="notice-title">
        <Input id="notice-title" name="title" required maxLength={120} />
      </Field>
      <Field label="Notice" htmlFor="notice-body">
        <textarea
          id="notice-body"
          name="body"
          rows={5}
          required
          maxLength={4000}
          className={textarea}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="For" htmlFor="notice-audience">
          <NativeSelect id="notice-audience" name="audience" defaultValue="school">
            {NOTICE_AUDIENCES.map((a) => (
              <option key={a} value={a}>
                {NOTICE_AUDIENCE_LABELS[a]}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <GradeSelect id="notice-grade" grades={grades} label="Grade (parents and learners)" />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="requiresAck" className="size-4" />
        Ask readers to acknowledge it
      </label>
    </ActionForm>
  );
}

export function WithdrawNotice({ id }: { id: string }) {
  return <OneButton action={withdrawNoticeAction} name="noticeId" value={id} label="Withdraw" />;
}

export function AcknowledgeNotice({ id }: { id: string }) {
  return (
    <OneButton
      action={acknowledgeNoticeAction}
      name="noticeId"
      value={id}
      label="I have read this"
    />
  );
}

// ─── Consent ───────────────────────────────────────────────

export function ConsentRequestForm({ grades, today }: { grades: Grade[]; today: string }) {
  return (
    <ActionForm action={publishConsentRequestAction} submitLabel="Send consent form">
      <Field label="Title" htmlFor="consent-title">
        <Input id="consent-title" name="title" required maxLength={120} />
      </Field>
      <Field label="What parents are consenting to" htmlFor="consent-body">
        <textarea
          id="consent-body"
          name="body"
          rows={5}
          required
          maxLength={4000}
          className={textarea}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <GradeSelect id="consent-grade" grades={grades} label="For" />
        <Field label="Reply by (optional)" htmlFor="consent-due">
          <Input id="consent-due" name="dueDate" type="date" min={today} />
        </Field>
      </div>
    </ActionForm>
  );
}

export function CloseConsentRequest({ id }: { id: string }) {
  return (
    <OneButton action={closeConsentRequestAction} name="requestId" value={id} label="Close form" />
  );
}

function DecisionButton({
  value,
  children,
  variant,
}: {
  value: string;
  children: React.ReactNode;
  variant?: "outline";
}) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" name="decision" value={value} variant={variant} disabled={pending}>
      {children}
    </Button>
  );
}

// A parent's answer for one child: yes / no, or withdraw a "yes".
export function ConsentAnswer({
  requestId,
  learnerId,
  current,
}: {
  requestId: string;
  learnerId: string;
  current: "granted" | "denied" | "withdrawn" | null;
}) {
  const [state, formAction] = useActionState(recordConsentAction, undefined);
  return (
    <form action={formAction} className="flex flex-col gap-2">
      <input type="hidden" name="requestId" value={requestId} />
      <input type="hidden" name="learnerId" value={learnerId} />
      <div className="flex flex-wrap gap-2">
        {current === "granted" ? (
          <DecisionButton value="withdrawn" variant="outline">
            Withdraw consent
          </DecisionButton>
        ) : (
          <>
            <DecisionButton value="granted">Yes, I consent</DecisionButton>
            {current !== "denied" && (
              <DecisionButton value="denied" variant="outline">
                No
              </DecisionButton>
            )}
          </>
        )}
      </div>
      <FormMessage state={state} />
    </form>
  );
}
