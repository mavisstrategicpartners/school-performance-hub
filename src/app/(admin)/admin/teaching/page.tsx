import { Suspense } from "react";

import { ActionForm, Field } from "@/components/action-form";
import { NativeSelect } from "@/components/ui/native-select";
import { requireSchoolAdmin } from "@/server/auth/guards";
import { listClasses } from "@/server/db/class";
import { listClassSubjects } from "@/server/db/classSubject";
import { listMembers } from "@/server/db/membership";
import { listSubjects } from "@/server/db/subject";

import { assignClassSubjectAction } from "../actions";
import { Empty, Loading, PageTitle, Section } from "../section";

export const metadata = { title: "Teaching · School setup" };

async function Teaching() {
  const session = await requireSchoolAdmin();
  const [classes, subjects, members, assignments] = await Promise.all([
    listClasses(session),
    listSubjects(session),
    listMembers(session),
    listClassSubjects(session),
  ]);
  const teachers = members.filter(
    (m) => m.status === "active" && ["teacher", "hod", "principal"].includes(m.role),
  );

  return (
    <>
      <Section title="Assign a subject to a class">
        {classes.length === 0 || subjects.length === 0 ? (
          <Empty>Add at least one class and one subject first.</Empty>
        ) : (
          <ActionForm action={assignClassSubjectAction} submitLabel="Save assignment">
            <Field label="Class" htmlFor="cs-class">
              <NativeSelect id="cs-class" name="classId" required>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.academicYear})
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Subject" htmlFor="cs-subject">
              <NativeSelect id="cs-subject" name="subjectId" required>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Teacher" htmlFor="cs-teacher">
              <NativeSelect id="cs-teacher" name="teacherMembershipId" defaultValue="">
                <option value="">Not assigned yet</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.user.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </ActionForm>
        )}
      </Section>

      <Section title={`Assignments (${assignments.length})`}>
        {assignments.length === 0 ? (
          <Empty>No assignments yet.</Empty>
        ) : (
          <ul aria-label="Assignments" className="flex flex-col divide-y text-sm">
            {assignments.map((a) => (
              <li key={a.id} className="py-2">
                <span className="font-medium">{a.class.name}</span> · {a.subject.name} ·{" "}
                {a.teacher ? (
                  a.teacher.user.name
                ) : (
                  <span className="text-muted-foreground">no teacher</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}

export default function TeachingPage() {
  return (
    <>
      <PageTitle title="Teaching" description="Who teaches which subject to which class." />
      <Suspense fallback={<Loading />}>
        <Teaching />
      </Suspense>
    </>
  );
}
