"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";

import { ActionForm, Field } from "@/components/action-form";
import { FormMessage, SubmitButton } from "@/components/form-parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { formatDate } from "@/lib/dates";
import {
  APPOINTMENT_REASONS,
  APPOINTMENT_REASON_LABELS,
  MEETING_ATTENDANCE,
  MEETING_ATTENDANCE_LABELS,
  MESSAGE_MAX_LENGTH,
  NOTICE_AUDIENCES,
  NOTICE_AUDIENCE_LABELS,
} from "@/lib/validation";
import {
  acknowledgeNoticeAction,
  archiveSlotAction,
  bookAppointmentAction,
  cancelAppointmentAction,
  closeConsentRequestAction,
  closeConversationAction,
  createSlotAction,
  decideAppointmentAction,
  publishConsentRequestAction,
  publishNoticeAction,
  recordMeetingOutcomeAction,
  recordConsentAction,
  replyAction,
  rescheduleAppointmentAction,
  sendNewMessageAction,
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

// ─── Consultation slots and appointments ───────────────────

type Slot = {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  location: string | null;
};
const slotLabel = (s: Slot) =>
  `${formatDate(s.date)}, ${s.startTime}–${s.endTime}${s.location ? ` · ${s.location}` : ""}`;

export function SlotForm({ today }: { today: string }) {
  return (
    <ActionForm action={createSlotAction} submitLabel="Offer this time">
      <div className="grid gap-3 sm:grid-cols-4">
        <Field label="Date" htmlFor="slot-date">
          <Input id="slot-date" name="date" type="date" required min={today} defaultValue={today} />
        </Field>
        <Field label="From" htmlFor="slot-start">
          <Input id="slot-start" name="startTime" type="time" required defaultValue="14:00" />
        </Field>
        <Field label="To" htmlFor="slot-end">
          <Input id="slot-end" name="endTime" type="time" required defaultValue="14:15" />
        </Field>
        <Field label="Where (optional)" htmlFor="slot-where">
          <Input id="slot-where" name="location" maxLength={60} placeholder="Room 12" />
        </Field>
      </div>
    </ActionForm>
  );
}

export function RemoveSlot({ id }: { id: string }) {
  return <OneButton action={archiveSlotAction} name="slotId" value={id} label="Remove" />;
}

export function CancelAppointment({ id }: { id: string }) {
  return (
    <OneButton action={cancelAppointmentAction} name="appointmentId" value={id} label="Cancel" />
  );
}

export function DecideAppointment({ id }: { id: string }) {
  const [state, formAction] = useActionState(decideAppointmentAction, undefined);
  return (
    <form action={formAction} className="flex flex-col gap-1">
      <input type="hidden" name="appointmentId" value={id} />
      <div className="flex flex-wrap gap-2">
        <DecisionButton value="confirmed">Confirm</DecisionButton>
        <DecisionButton value="declined" variant="outline">
          Decline
        </DecisionButton>
      </div>
      <FormMessage state={state} />
    </form>
  );
}

// Move a live appointment to another free time with the same staff member.
export function RescheduleForm({ id, slots }: { id: string; slots: Slot[] }) {
  const [state, formAction] = useActionState(rescheduleAppointmentAction, undefined);
  if (slots.length === 0) return null;
  const selectId = `move-${id}`;
  return (
    <form action={formAction} className="flex flex-col gap-1">
      <input type="hidden" name="appointmentId" value={id} />
      <label htmlFor={selectId} className="text-xs text-muted-foreground">
        Move to another time
      </label>
      <div className="flex flex-wrap gap-2">
        <NativeSelect id={selectId} name="slotId" className="min-w-0 flex-1">
          {slots.map((s) => (
            <option key={s.id} value={s.id}>
              {slotLabel(s)}
            </option>
          ))}
        </NativeSelect>
        <SubmitButton className="h-8 px-3 text-sm">Move</SubmitButton>
      </div>
      <FormMessage state={state} />
    </form>
  );
}

// A parent books one free slot: which child, what about, and an optional short note.
export function BookSlotForm({
  learnerId,
  slots,
  formId,
}: {
  learnerId: string;
  slots: Slot[];
  formId: string;
}) {
  const [state, formAction] = useActionState(bookAppointmentAction, undefined);
  // Stays mounted when the last free slot is booked, so the result is still shown.
  if (slots.length === 0) {
    return (
      <div className="flex flex-col gap-1">
        <FormMessage state={state} />
        <p className="text-sm text-muted-foreground">No free times offered right now.</p>
      </div>
    );
  }
  return (
    <form action={formAction} className="flex flex-col gap-3">
      <input type="hidden" name="learnerId" value={learnerId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Time" htmlFor={`${formId}-slot`}>
          <NativeSelect id={`${formId}-slot`} name="slotId" required>
            {slots.map((s) => (
              <option key={s.id} value={s.id}>
                {slotLabel(s)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="About" htmlFor={`${formId}-reason`}>
          <NativeSelect id={`${formId}-reason`} name="reason" defaultValue="academic">
            {APPOINTMENT_REASONS.map((r) => (
              <option key={r} value={r}>
                {APPOINTMENT_REASON_LABELS[r]}
              </option>
            ))}
          </NativeSelect>
        </Field>
      </div>
      <Field label="Note for the teacher (optional)" htmlFor={`${formId}-note`}>
        <Input id={`${formId}-note`} name="note" maxLength={300} />
      </Field>
      <FormMessage state={state} />
      <SubmitButton className="w-full sm:w-auto">Request this meeting</SubmitButton>
    </form>
  );
}

// ─── Messages ──────────────────────────────────────────────

// The message box with a live character count (the limit is enforced on the server too).
function MessageBox({ id }: { id: string }) {
  const [length, setLength] = useState(0);
  return (
    <div className="flex flex-col gap-1">
      <textarea
        id={id}
        name="body"
        rows={4}
        required
        maxLength={MESSAGE_MAX_LENGTH}
        onChange={(e) => setLength(e.target.value.length)}
        className={textarea}
      />
      <span className="self-end text-xs text-muted-foreground" aria-live="polite">
        {length} / {MESSAGE_MAX_LENGTH}
      </span>
    </div>
  );
}

export function NewMessageForm({ options }: { options: { value: string; label: string }[] }) {
  return (
    <ActionForm action={sendNewMessageAction} submitLabel="Send message">
      <Field label="To" htmlFor="msg-to">
        <NativeSelect id="msg-to" name="to" required>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Message" htmlFor="msg-body">
        <MessageBox id="msg-body" />
      </Field>
    </ActionForm>
  );
}

export function ReplyForm({ conversationId }: { conversationId: string }) {
  return (
    <ActionForm action={replyAction} submitLabel="Send">
      <input type="hidden" name="conversationId" value={conversationId} />
      <Field label="Reply" htmlFor="reply-body">
        <MessageBox id="reply-body" />
      </Field>
    </ActionForm>
  );
}

export function CloseConversation({ id }: { id: string }) {
  return (
    <OneButton
      action={closeConversationAction}
      name="conversationId"
      value={id}
      label="Mark as dealt with"
    />
  );
}

// After a confirmed meeting: did it take place, and a short note only staff see.
export function MeetingOutcomeForm({ appointmentId }: { appointmentId: string }) {
  return (
    <ActionForm action={recordMeetingOutcomeAction} submitLabel="Save outcome">
      <input type="hidden" name="appointmentId" value={appointmentId} />
      <fieldset className="flex flex-col gap-1.5">
        <legend className="text-sm font-medium">Did the meeting take place?</legend>
        <div className="flex flex-wrap gap-4 text-sm">
          {MEETING_ATTENDANCE.map((a) => (
            <label key={a} className="flex items-center gap-2">
              <input type="radio" name="attendance" value={a} required className="size-4" />
              {MEETING_ATTENDANCE_LABELS[a]}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="Note (staff only, optional)" htmlFor={`outcome-${appointmentId}`}>
        <Input id={`outcome-${appointmentId}`} name="note" maxLength={500} />
      </Field>
    </ActionForm>
  );
}
