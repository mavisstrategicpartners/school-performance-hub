import { formatDate, isoDate } from "@/lib/dates";
import { ROLE_LABELS } from "@/lib/roles";
import type { PacingNoteView } from "@/server/db/pacing";

const VERB = {
  comment: "commented",
  acknowledgement: "acknowledged",
  response: "responded",
} as const;

// The notes on one class-subject's pacing this term, oldest first.
export function PacingNotes({ notes }: { notes: PacingNoteView[] }) {
  if (notes.length === 0) {
    return <p className="text-sm text-muted-foreground">No comments yet this term.</p>;
  }
  return (
    <ol aria-label="Comments" className="flex flex-col gap-3">
      {notes.map((n) => (
        <li key={n.id} className="flex flex-col gap-0.5 text-sm">
          <span className="text-xs text-muted-foreground">
            <strong className="font-medium text-foreground">{n.author.user.name}</strong> (
            {ROLE_LABELS[n.author.role]}) {VERB[n.kind]} · week {n.week},{" "}
            {formatDate(isoDate(n.createdAt))}
          </span>
          {n.body ? <p className="whitespace-pre-line">{n.body}</p> : null}
        </li>
      ))}
    </ol>
  );
}
