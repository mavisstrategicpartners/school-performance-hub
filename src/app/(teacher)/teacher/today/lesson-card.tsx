"use client";

import Link from "next/link";
import { useActionState, useState } from "react";

import { type FormState, FormMessage, SubmitButton } from "@/components/form-parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { addDays, formatDate, isoDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { LESSON_REASONS, LESSON_REASON_LABELS } from "@/lib/validation";
import type { TodaysLesson } from "@/server/db/lessonRecord";

import { markLessonAction } from "../actions";

// One of today's lessons. Unmarked: "Done" is one tap (with the topic covered pre-selected);
// "Not done" opens reason + recovery date. Marked: shows the record, with "Change" to redo it.
export function LessonCard({ lesson, today }: { lesson: TodaysLesson; today: string }) {
  const [editing, setEditing] = useState(!lesson.record);
  const [notDone, setNotDone] = useState(false);
  // After a successful save, close the form; the refreshed page brings the new record.
  const [state, action] = useActionState(async (prev: FormState, fd: FormData) => {
    const next = await markLessonAction(prev, fd);
    if (next?.message) {
      setEditing(false);
      setNotDone(false);
    }
    return next;
  }, undefined);

  const { record } = lesson;
  const headingId = `lesson-${lesson.id}`;
  return (
    <li aria-labelledby={headingId} className="flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col">
          <span className="font-mono text-xs text-muted-foreground">
            {lesson.period.startTime}–{lesson.period.endTime} · {lesson.period.name}
          </span>
          <h2 id={headingId} className="font-semibold">
            {lesson.subject.name} · {lesson.class.name}
          </h2>
          {lesson.reliefFor && (
            <span className="text-xs text-muted-foreground">Relief for {lesson.reliefFor}</span>
          )}
        </div>
        <StatusBadge status={record?.status ?? null} />
      </div>

      {record && !editing && (
        <div className="flex flex-col gap-2 text-sm">
          {record.status === "done" ? (
            <p className="text-muted-foreground">
              {record.topic ? `Covered: ${record.topic.title}` : "No topic recorded."}
            </p>
          ) : (
            <p className="text-muted-foreground">
              {LESSON_REASON_LABELS[record.reason!]}
              {record.reasonNote ? ` (${record.reasonNote})` : ""} · recover on{" "}
              {formatDate(isoDate(new Date(record.recoveryDate!)))}
            </p>
          )}
          <FormMessage state={state} />
          {lesson.reported ? (
            <p className="text-sm">
              Learners reported this lesson. It changes only through verification:{" "}
              <Link href="/teacher/reports" className="text-link underline underline-offset-4">
                respond under Lesson reports
              </Link>
              .
            </p>
          ) : (
            <Button
              variant="outline"
              size="sm"
              className="self-start"
              onClick={() => setEditing(true)}
            >
              Change
            </Button>
          )}
        </div>
      )}

      {editing && !notDone && (
        <form action={action} className="flex flex-col gap-3">
          <input type="hidden" name="slotId" value={lesson.id} />
          <input type="hidden" name="status" value="done" />
          {lesson.topics.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`topic-${lesson.id}`} className="text-sm font-medium">
                Topic covered
              </label>
              <NativeSelect
                id={`topic-${lesson.id}`}
                name="topicId"
                defaultValue={lesson.topics[0].id}
              >
                {lesson.topics.map((t) => (
                  <option key={t.id} value={t.id}>
                    Week {t.week}: {t.title}
                  </option>
                ))}
                <option value="">No specific topic</option>
              </NativeSelect>
            </div>
          )}
          <FormMessage state={state} />
          <div className="grid grid-cols-2 gap-2">
            <SubmitButton>Done</SubmitButton>
            <Button type="button" variant="outline" onClick={() => setNotDone(true)}>
              Not done
            </Button>
          </div>
        </form>
      )}

      {editing && notDone && (
        <form action={action} className="flex flex-col gap-3">
          <input type="hidden" name="slotId" value={lesson.id} />
          <input type="hidden" name="status" value="not_done" />
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`reason-${lesson.id}`} className="text-sm font-medium">
              Reason
            </label>
            <NativeSelect id={`reason-${lesson.id}`} name="reason" required defaultValue="">
              <option value="" disabled>
                Choose a reason
              </option>
              {LESSON_REASONS.map((r) => (
                <option key={r} value={r}>
                  {LESSON_REASON_LABELS[r]}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`note-${lesson.id}`} className="text-sm font-medium">
              Note <span className="font-normal text-muted-foreground">(needed for “Other”)</span>
            </label>
            <Input id={`note-${lesson.id}`} name="reasonNote" maxLength={300} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`recovery-${lesson.id}`} className="text-sm font-medium">
              Recovery date
            </label>
            <Input
              id={`recovery-${lesson.id}`}
              name="recoveryDate"
              type="date"
              required
              min={addDays(today, 1)}
              defaultValue={addDays(today, 1)}
            />
          </div>
          <FormMessage state={state} />
          <div className="grid grid-cols-2 gap-2">
            <SubmitButton>Save</SubmitButton>
            <Button type="button" variant="outline" onClick={() => setNotDone(false)}>
              Back
            </Button>
          </div>
        </form>
      )}
    </li>
  );
}

// Green / amber, always with a text label (docs/architecture.md, theme rules).
function StatusBadge({ status }: { status: "done" | "not_done" | null }) {
  const [label, tint] =
    status === "done"
      ? ["Done", "bg-success-soft text-success-strong"]
      : status === "not_done"
        ? ["Not done", "bg-warning-soft text-warning-strong"]
        : ["Not marked", "bg-muted text-muted-foreground"];
  return (
    <span className={cn("shrink-0 rounded px-1.5 py-0.5 text-xs font-medium", tint)}>{label}</span>
  );
}
