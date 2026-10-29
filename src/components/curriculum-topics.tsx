import { ActionForm, Field } from "@/components/action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { isoDate, termWeek } from "@/lib/dates";
import { createTopicAction } from "@/server/actions/curriculum";
import type { SessionContext } from "@/server/auth/types";
import { listManageableSubjects, listTopics } from "@/server/db/curriculumTopic";
import { listGrades } from "@/server/db/grade";
import { getCurrentTerm, listTerms } from "@/server/db/term";

import { ArchiveTopicButton } from "./archive-topic-button";

type Params = { [key: string]: string | string[] | undefined };

// Topic entry and list for one subject in one term. Used by the School Admin (every subject) and
// HODs (their departments' subjects); listManageableSubjects() decides which. Subject and term
// are chosen with a plain GET form, so the choice lives in the URL.
export async function CurriculumTopics({
  session,
  params,
}: {
  session: SessionContext;
  params: Params;
}) {
  const [subjects, terms, grades, current] = await Promise.all([
    listManageableSubjects(session),
    listTerms(session),
    listGrades(session),
    getCurrentTerm(session),
  ]);
  if (subjects.length === 0) {
    return <Muted>You don&apos;t manage topics for any subject.</Muted>;
  }
  if (terms.length === 0 || grades.length === 0) {
    return <Muted>Add a term and at least one grade first.</Muted>;
  }
  const subject = subjects.find((s) => s.id === params.subjectId) ?? subjects[0];
  const term = terms.find((t) => t.id === params.termId) ?? current ?? terms[0];
  const weeks = termWeek(term.startDate, isoDate(term.endDate));
  const topics = await listTopics(session, term.id, subject.id);
  const byGrade = grades
    .map((g) => ({ grade: g, topics: topics.filter((t) => t.grade.id === g.id) }))
    .filter((g) => g.topics.length > 0);

  return (
    <>
      <form method="get" className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <Field label="Subject" htmlFor="ct-view-subject">
          <NativeSelect id="ct-view-subject" name="subjectId" defaultValue={subject.id}>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Term" htmlFor="ct-view-term">
          <NativeSelect id="ct-view-term" name="termId" defaultValue={term.id}>
            {terms.map((t) => (
              <option key={t.id} value={t.id}>
                {t.academicYear} {t.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Button type="submit" variant="outline">
          Show
        </Button>
      </form>

      <section className="flex flex-col gap-3 rounded-lg border p-4" aria-label="Add a topic">
        <h2 className="font-medium">
          Add a topic · {subject.name}, {term.academicYear} {term.name}
        </h2>
        <ActionForm action={createTopicAction} submitLabel="Add topic">
          <input type="hidden" name="subjectId" value={subject.id} />
          <input type="hidden" name="termId" value={term.id} />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Grade" htmlFor="ct-grade">
              <NativeSelect id="ct-grade" name="gradeId" required>
                {grades.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label={`Week (1–${weeks})`} htmlFor="ct-week">
              <Input id="ct-week" name="week" type="number" min={1} max={weeks} required />
            </Field>
          </div>
          <Field label="Topic" htmlFor="ct-title">
            <Input id="ct-title" name="title" required minLength={2} maxLength={120} />
          </Field>
          <Field label="Notes (optional)" htmlFor="ct-description">
            <Input id="ct-description" name="description" maxLength={500} />
          </Field>
        </ActionForm>
      </section>

      <section className="flex flex-col gap-3 rounded-lg border p-4" aria-label="Topics">
        <h2 className="font-medium">Topics ({topics.length})</h2>
        {byGrade.length === 0 ? (
          <Muted>No topics for {subject.name} in this term yet.</Muted>
        ) : (
          byGrade.map(({ grade, topics }) => (
            <div key={grade.id} className="flex flex-col gap-1">
              <h3 className="text-sm font-semibold">{grade.name}</h3>
              <ol aria-label={`${grade.name} topics`} className="flex flex-col divide-y text-sm">
                {topics.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0">
                      <span className="text-muted-foreground">Week {t.week} · </span>
                      {t.title}
                      {t.description ? (
                        <span className="block text-xs text-muted-foreground">{t.description}</span>
                      ) : null}
                    </span>
                    <ArchiveTopicButton topicId={t.id} title={t.title} />
                  </li>
                ))}
              </ol>
            </div>
          ))
        )}
      </section>
    </>
  );
}

function Muted({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}
