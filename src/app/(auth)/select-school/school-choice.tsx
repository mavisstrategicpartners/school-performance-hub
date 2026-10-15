"use client";

import { useActionState } from "react";

import { FormMessage, SubmitButton } from "@/components/form-parts";

import { selectSchoolAction } from "../actions";

export function SchoolChoice({
  schoolId,
  label,
  current,
}: {
  schoolId: string;
  label: string;
  current: boolean;
}) {
  const [state, action] = useActionState(selectSchoolAction, undefined);
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="schoolId" value={schoolId} />
      <SubmitButton>{current ? `${label} (current)` : label}</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}
