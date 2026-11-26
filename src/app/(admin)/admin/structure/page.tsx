import { Suspense } from "react";

import { ActionForm, Field } from "@/components/action-form";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { requireSchoolAdmin } from "@/server/auth/guards";
import { listClasses } from "@/server/db/class";
import { listDepartments } from "@/server/db/department";
import { listGrades } from "@/server/db/grade";
import { listMembers } from "@/server/db/membership";
import { listSubjects } from "@/server/db/subject";
import { listTerms } from "@/server/db/term";

import {
  createClassAction,
  createDepartmentAction,
  createGradeAction,
  createSubjectAction,
  createTermAction,
} from "../actions";
import { Empty, Loading, PageTitle, Section } from "../section";
import { instantDate, isoDate } from "@/lib/dates";

export const metadata = { title: "Grades & classes · School setup" };

async function Structure() {
  const session = await requireSchoolAdmin();
  const [grades, classes, departments, subjects, terms, members] = await Promise.all([
    listGrades(session),
    listClasses(session),
    listDepartments(session),
    listSubjects(session),
    listTerms(session),
    listMembers(session),
  ]);
  const active = members.filter((m) => m.status === "active");
  const hods = active.filter((m) => m.role === "hod");
  const teachers = active.filter((m) => ["teacher", "hod", "principal"].includes(m.role));
  const year = Number(instantDate(new Date()).slice(0, 4)) + 1;

  return (
    <>
      <Section title="Grades">
        <ActionForm action={createGradeAction} submitLabel="Add grade">
          <Field label="Name" htmlFor="grade-name">
            <Input id="grade-name" name="name" placeholder="Grade 8" required />
          </Field>
          <Field label="Order (for sorting)" htmlFor="grade-order">
            <Input
              id="grade-order"
              name="sortOrder"
              type="number"
              min={0}
              max={100}
              placeholder="8"
              required
            />
          </Field>
        </ActionForm>
        {grades.length ? (
          <ul aria-label="Grades" className="flex flex-wrap gap-2 text-sm">
            {grades.map((g) => (
              <li key={g.id} className="rounded-md border px-2 py-1">
                {g.name}
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No grades yet.</Empty>
        )}
      </Section>

      <Section title="Classes">
        {grades.length === 0 ? (
          <Empty>Add a grade first.</Empty>
        ) : (
          <ActionForm action={createClassAction} submitLabel="Add class">
            <Field label="Name" htmlFor="class-name">
              <Input id="class-name" name="name" placeholder="8A" required />
            </Field>
            <Field label="Grade" htmlFor="class-grade">
              <NativeSelect id="class-grade" name="gradeId" required>
                {grades.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Academic year" htmlFor="class-year">
              <Input
                id="class-year"
                name="academicYear"
                type="number"
                defaultValue={year}
                required
              />
            </Field>
            <Field label="Register teacher (optional)" htmlFor="class-register">
              <NativeSelect id="class-register" name="registerTeacherMembershipId" defaultValue="">
                <option value="">None yet</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.user.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </ActionForm>
        )}
        {classes.length ? (
          <ul aria-label="Classes" className="flex flex-wrap gap-2 text-sm">
            {classes.map((c) => (
              <li key={c.id} className="rounded-md border px-2 py-1">
                {c.name} · {c.grade.name} · {c.academicYear}
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No classes yet.</Empty>
        )}
      </Section>

      <Section title="Departments">
        <ActionForm action={createDepartmentAction} submitLabel="Add department">
          <Field label="Name" htmlFor="dept-name">
            <Input id="dept-name" name="name" placeholder="Sciences" required />
          </Field>
          <Field label="Head of department (optional)" htmlFor="dept-hod">
            <NativeSelect id="dept-hod" name="hodMembershipId" defaultValue="">
              <option value="">None yet</option>
              {hods.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.user.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </ActionForm>
        {departments.length ? (
          <ul aria-label="Departments" className="flex flex-wrap gap-2 text-sm">
            {departments.map((d) => (
              <li key={d.id} className="rounded-md border px-2 py-1">
                {d.name}
                {d.hod ? ` · HOD ${d.hod.user.name}` : ""}
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No departments yet.</Empty>
        )}
      </Section>

      <Section title="Subjects">
        {departments.length === 0 ? (
          <Empty>Add a department first.</Empty>
        ) : (
          <ActionForm action={createSubjectAction} submitLabel="Add subject">
            <Field label="Name" htmlFor="subject-name">
              <Input id="subject-name" name="name" placeholder="Physical Sciences" required />
            </Field>
            <Field label="Code (optional)" htmlFor="subject-code">
              <Input id="subject-code" name="code" placeholder="PHSC" />
            </Field>
            <Field label="Department" htmlFor="subject-dept">
              <NativeSelect id="subject-dept" name="departmentId" required>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </ActionForm>
        )}
        {subjects.length ? (
          <ul aria-label="Subjects" className="flex flex-wrap gap-2 text-sm">
            {subjects.map((s) => (
              <li key={s.id} className="rounded-md border px-2 py-1">
                {s.name} · {s.department.name}
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No subjects yet.</Empty>
        )}
      </Section>

      <Section title="Terms">
        <ActionForm action={createTermAction} submitLabel="Add term">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Year" htmlFor="term-year">
              <Input
                id="term-year"
                name="academicYear"
                type="number"
                defaultValue={year}
                required
              />
            </Field>
            <Field label="Term number" htmlFor="term-number">
              <Input id="term-number" name="number" type="number" min={1} max={4} required />
            </Field>
          </div>
          <Field label="Name" htmlFor="term-name">
            <Input id="term-name" name="name" placeholder="Term 1" required />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Starts" htmlFor="term-start">
              <Input id="term-start" name="startDate" type="date" required />
            </Field>
            <Field label="Ends" htmlFor="term-end">
              <Input id="term-end" name="endDate" type="date" required />
            </Field>
          </div>
        </ActionForm>
        {terms.length ? (
          <ul aria-label="Terms" className="flex flex-col gap-1 text-sm">
            {terms.map((t) => (
              <li key={t.id}>
                {t.academicYear} {t.name}: {isoDate(t.startDate)} to {isoDate(t.endDate)}
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No terms yet.</Empty>
        )}
      </Section>
    </>
  );
}

export default function StructurePage() {
  return (
    <>
      <PageTitle
        title="Grades & classes"
        description="Set up the school's structure. Every change is recorded in the audit log."
      />
      <Suspense fallback={<Loading />}>
        <Structure />
      </Suspense>
    </>
  );
}
