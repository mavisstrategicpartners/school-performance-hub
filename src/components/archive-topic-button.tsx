"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import { Button } from "@/components/ui/button";
import { archiveTopicAction } from "@/server/actions/curriculum";

// One-tap archive for a topic row. Archived topics leave the list and the lesson picker; lesson
// records that cite them keep the link.
export function ArchiveTopicButton({ topicId, title }: { topicId: string; title: string }) {
  const [state, action] = useActionState(archiveTopicAction, undefined);
  return (
    <form action={action} className="flex shrink-0 flex-col items-end gap-1">
      <input type="hidden" name="topicId" value={topicId} />
      <Archive title={title} />
      {state?.error ? (
        <span role="alert" className="text-xs text-destructive">
          {state.error}
        </span>
      ) : null}
    </form>
  );
}

function Archive({ title }: { title: string }) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      variant="ghost"
      size="sm"
      disabled={pending}
      aria-label={`Archive ${title}`}
    >
      {pending ? "…" : "Archive"}
    </Button>
  );
}
