"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";

import { ActionForm, Field } from "@/components/action-form";
import { FormMessage } from "@/components/form-parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addDays } from "@/lib/dates";
import {
  decideCaseAction,
  reportMissedLessonAction,
  respondToCaseAction,
} from "@/server/actions/missedLesson";

// Same look as the pacing note box (pacing-note-form.tsx).
const textarea =
  "w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring md:text-sm dark:bg-input/30";

// The learner's report: a neutral statement, with a confirm step so it isn't sent by accident.
export function ReportLesson({ slotId, subject }: { slotId: string; subject: string }) {
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState(reportMissedLessonAction, undefined);
  if (state?.message) return <FormMessage state={state} />;
  if (!open) {
    return (
      <Button size="sm" variant="outline" className="self-start" onClick={() => setOpen(true)}>
        Report: lesson did not take place
      </Button>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="slotId" value={slotId} />
      <p className="text-sm">
        Report that the scheduled {subject} lesson did not take place? Your teacher won&apos;t see
        your name.
      </p>
      <FormMessage state={state} />
      <div className="grid grid-cols-2 gap-2 sm:flex">
        <Pending>Send report</Pending>
        <Button type="button" variant="outline" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

// The teacher's right of response, once, before the decision.
export function RespondToCase({ caseId }: { caseId: string }) {
  const id = `response-${caseId}`;
  return (
    <ActionForm action={respondToCaseAction} submitLabel="Send response">
      <input type="hidden" name="caseId" value={caseId} />
      <Field label="Your response" htmlFor={id}>
        <textarea id={id} name="body" rows={3} required maxLength={1000} className={textarea} />
      </Field>
    </ActionForm>
  );
}

// The HOD's or Principal's decision. "Upheld" asks for a recovery date when it turns the lesson
// record into "not done".
export function DecideCase({
  caseId,
  lessonDate,
  needsRecoveryDate,
}: {
  caseId: string;
  lessonDate: string;
  needsRecoveryDate: boolean;
}) {
  const [state, action] = useActionState(decideCaseAction, undefined);
  const noteId = `decision-note-${caseId}`;
  const dateId = `decision-recovery-${caseId}`;
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="caseId" value={caseId} />
      <Field label="Reason for your decision" htmlFor={noteId}>
        <textarea id={noteId} name="note" rows={3} required maxLength={1000} className={textarea} />
      </Field>
      {needsRecoveryDate && (
        <Field label="Recovery date (if upheld)" htmlFor={dateId}>
          <Input id={dateId} name="recoveryDate" type="date" min={addDays(lessonDate, 1)} />
        </Field>
      )}
      <FormMessage state={state} />
      <div className="grid gap-2 sm:flex">
        <Pending name="decision" value="upheld">
          Uphold: did not take place
        </Pending>
        <Pending name="decision" value="dismissed" variant="outline">
          Dismiss: took place
        </Pending>
      </div>
    </form>
  );
}

function Pending({
  name,
  value,
  variant,
  children,
}: {
  name?: string;
  value?: string;
  variant?: "outline";
  children: React.ReactNode;
}) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" name={name} value={value} variant={variant} disabled={pending}>
      {pending ? "Please wait…" : children}
    </Button>
  );
}
