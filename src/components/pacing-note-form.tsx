"use client";

import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";

import { FormMessage } from "@/components/form-parts";
import { Button } from "@/components/ui/button";
import { addPacingNoteAction } from "@/server/actions/pacing";

// HOD / Principal: one note box with "Add comment" and "Acknowledge" (the note is optional for an
// acknowledgement). Teacher: "Send response". The pressed button's value is the note's kind.
export function PacingNoteForm({
  classSubjectId,
  mode,
}: {
  classSubjectId: string;
  mode: "review" | "respond";
}) {
  const [state, action] = useActionState(addPacingNoteAction, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.message) ref.current?.reset();
  }, [state]);
  const id = `note-${classSubjectId}`;
  return (
    <form ref={ref} action={action} className="flex flex-col gap-2">
      <input type="hidden" name="classSubjectId" value={classSubjectId} />
      <label htmlFor={id} className="text-sm font-medium">
        {mode === "review" ? (
          <>
            Note to the teacher{" "}
            <span className="font-normal text-muted-foreground">(optional to acknowledge)</span>
          </>
        ) : (
          "Your response"
        )}
      </label>
      <textarea
        id={id}
        name="body"
        rows={3}
        maxLength={1000}
        className="w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring md:text-sm dark:bg-input/30"
      />
      <FormMessage state={state} />
      {mode === "review" ? (
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <Submit kind="comment">Add comment</Submit>
          <Submit kind="acknowledgement" variant="outline">
            Acknowledge
          </Submit>
        </div>
      ) : (
        <Submit kind="response">Send response</Submit>
      )}
    </form>
  );
}

function Submit({
  kind,
  variant,
  children,
}: {
  kind: string;
  variant?: "outline";
  children: React.ReactNode;
}) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" name="kind" value={kind} variant={variant} disabled={pending}>
      {pending ? "Please wait…" : children}
    </Button>
  );
}
