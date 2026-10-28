"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";

import { ActionForm, Field } from "@/components/action-form";
import { FormMessage } from "@/components/form-parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { ROLE_LABELS, type Role } from "@/lib/roles";
import { STAFF_STATUSES } from "@/lib/validation";
import {
  assignReliefAction,
  decideReliefAction,
  setStaffStatusAction,
} from "@/server/actions/relief";
import { STAFF_STATUS_LABELS, type Suggestion } from "@/server/services/relief";

const MATCH = {
  subject: "teaches this subject",
  department: "same department",
  other: "free",
} as const;

// "Assign relief" opens a picker of the suggested free teachers (best first); "Assign" saves it
// as pending until the Admin confirms.
export function AssignRelief({
  slotId,
  suggestions,
}: {
  slotId: string;
  suggestions: Suggestion[];
}) {
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState(assignReliefAction, undefined);
  if (!open) {
    return (
      <div className="flex flex-col gap-1">
        <Button size="sm" className="self-start" onClick={() => setOpen(true)}>
          Assign relief
        </Button>
        <FormMessage state={state} />
      </div>
    );
  }
  if (suggestions.length === 0) {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-sm text-muted-foreground">No teacher is free this period.</p>
        <Button size="sm" variant="outline" className="self-start" onClick={() => setOpen(false)}>
          Close
        </Button>
      </div>
    );
  }
  const id = `relief-${slotId}`;
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="slotId" value={slotId} />
      <label htmlFor={id} className="text-sm font-medium">
        Suggested free teachers
      </label>
      <NativeSelect id={id} name="reliefMembershipId" defaultValue={suggestions[0].membershipId}>
        {suggestions.map((s) => (
          <option key={s.membershipId} value={s.membershipId}>
            {s.name} · {MATCH[s.match]} · {s.reliefsToday} relief
            {s.reliefsToday === 1 ? "" : "s"} today · {s.lessonsToday} lesson
            {s.lessonsToday === 1 ? "" : "s"}
          </option>
        ))}
      </NativeSelect>
      <FormMessage state={state} />
      <div className="grid grid-cols-2 gap-2 sm:flex">
        <Pending name="decision" value="assign">
          Assign
        </Pending>
        <Button type="button" variant="outline" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

// The Admin's step (role matrix v1.0): confirm or decline a pending relief.
export function DecideRelief({ reliefId }: { reliefId: string }) {
  const [state, action] = useActionState(decideReliefAction, undefined);
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="reliefId" value={reliefId} />
      <FormMessage state={state} />
      <div className="grid grid-cols-2 gap-2 sm:flex">
        <Pending name="decision" value="confirm">
          Confirm
        </Pending>
        <Pending name="decision" value="decline" variant="outline">
          Decline
        </Pending>
      </div>
    </form>
  );
}

export function StaffStatusForm({
  staff,
}: {
  staff: { membershipId: string; name: string; role: Role }[];
}) {
  return (
    <ActionForm action={setStaffStatusAction} submitLabel="Save status">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Staff member" htmlFor="ss-member">
          <NativeSelect id="ss-member" name="membershipId" required defaultValue="">
            <option value="" disabled>
              Choose a staff member
            </option>
            {staff.map((m) => (
              <option key={m.membershipId} value={m.membershipId}>
                {m.name} ({ROLE_LABELS[m.role]})
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Status today" htmlFor="ss-status">
          <NativeSelect id="ss-status" name="status" required defaultValue="approved_leave">
            {STAFF_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STAFF_STATUS_LABELS[s]}
              </option>
            ))}
          </NativeSelect>
        </Field>
      </div>
      <Field label="Note (optional)" htmlFor="ss-note">
        <Input id="ss-note" name="note" maxLength={200} />
      </Field>
    </ActionForm>
  );
}

function Pending({
  name,
  value,
  variant,
  children,
}: {
  name: string;
  value: string;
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
