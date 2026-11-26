import { Suspense } from "react";

import { ActionForm, Field } from "@/components/action-form";
import { TimetableWeek } from "@/components/timetable-week";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { WEEKDAYS, WEEKDAY_LABELS } from "@/lib/validation";
import { requireSchoolAdmin } from "@/server/auth/guards";
import type { SessionContext } from "@/server/auth/types";
import { listClasses } from "@/server/db/class";
import { listMembers } from "@/server/db/membership";
import { listSubjects } from "@/server/db/subject";
import { getCurrentTerm, listTerms } from "@/server/db/term";
import { listPeriods } from "@/server/db/timetablePeriod";
import { getTimetableForClass } from "@/server/db/timetableSlot";

import { createPeriodAction, createSlotAction, createTermAction } from "../actions";
import { Empty, Loading, PageTitle, Section } from "../section";
import { instantDate, isoDate } from "@/lib/dates";

export const metadata = { title: "Timetable · School setup" };

type Search = PageProps<"/admin/timetable">["searchParams"];

async function ClassView({
  session,
  classes,
  terms,
  searchParams,
}: {
  session: SessionContext;
  classes: { id: string; name: string; academicYear: number }[];
  terms: { id: string; name: string; academicYear: number }[];
  searchParams: Search;
}) {
  const params = await searchParams;
  const current = await getCurrentTerm(session);
  const termId = typeof params.termId === "string" ? params.termId : current?.id;
  const classId = typeof params.classId === "string" ? params.classId : classes[0]?.id;
  if (!termId || !classId) return <Empty>Add a term and a class to see a timetable.</Empty>;

  const [periods, entries] = await Promise.all([
    listPeriods(session),
    getTimetableForClass(session, classId, termId),
  ]);
  const cls = classes.find((c) => c.id === classId);
  return (
    <>
      {/* A plain GET form: works without JavaScript and keeps the choice in the URL. */}
      <form method="get" className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <Field label="Class" htmlFor="view-class">
          <NativeSelect id="view-class" name="classId" defaultValue={classId}>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.academicYear})
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Term" htmlFor="view-term">
          <NativeSelect id="view-term" name="termId" defaultValue={termId}>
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
      {entries.length === 0 ? (
        <Empty>No lessons for {cls?.name ?? "this class"} in this term yet.</Empty>
      ) : (
        <TimetableWeek
          periods={periods}
          entries={entries}
          show="teacher"
          label={`Timetable for ${cls?.name}`}
        />
      )}
    </>
  );
}

async function Timetable({ searchParams }: { searchParams: Search }) {
  const session = await requireSchoolAdmin();
  const [terms, periods, classes, subjects, members] = await Promise.all([
    listTerms(session),
    listPeriods(session),
    listClasses(session),
    listSubjects(session),
    listMembers(session),
  ]);
  const teachers = members.filter(
    (m) => m.status === "active" && ["teacher", "hod", "principal"].includes(m.role),
  );
  const teachingPeriods = periods.filter((p) => p.isTeaching);
  const year = Number(instantDate(new Date()).slice(0, 4)) + 1;
  const ready =
    terms.length && teachingPeriods.length && classes.length && subjects.length && teachers.length;

  return (
    <>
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

      <Section title="Periods (bell schedule)">
        <ActionForm action={createPeriodAction} submitLabel="Add period">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Name" htmlFor="period-name">
              <Input id="period-name" name="name" placeholder="Period 1" required />
            </Field>
            <Field label="Order" htmlFor="period-order">
              <Input id="period-order" name="sortOrder" type="number" min={0} max={50} required />
            </Field>
            <Field label="Starts" htmlFor="period-start">
              <Input id="period-start" name="startTime" type="time" required />
            </Field>
            <Field label="Ends" htmlFor="period-end">
              <Input id="period-end" name="endTime" type="time" required />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="isBreak" className="size-4" /> This is a break (no lessons)
          </label>
        </ActionForm>
        {periods.length ? (
          <ul aria-label="Periods" className="flex flex-col gap-1 text-sm">
            {periods.map((p) => (
              <li key={p.id}>
                {p.name}: {p.startTime}–{p.endTime}
                {p.isTeaching ? "" : " (break)"}
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No periods yet.</Empty>
        )}
      </Section>

      <Section title="Add a lesson">
        {!ready ? (
          <Empty>You need a term, a teaching period, a class, a subject and a teacher first.</Empty>
        ) : (
          <ActionForm action={createSlotAction} submitLabel="Add lesson">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Term" htmlFor="slot-term">
                <NativeSelect id="slot-term" name="termId" required>
                  {terms.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.academicYear} {t.name}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Class" htmlFor="slot-class">
                <NativeSelect id="slot-class" name="classId" required>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.academicYear})
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Subject" htmlFor="slot-subject">
                <NativeSelect id="slot-subject" name="subjectId" required>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Teacher" htmlFor="slot-teacher">
                <NativeSelect id="slot-teacher" name="teacherMembershipId" required>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.user.name}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Day" htmlFor="slot-day">
                <NativeSelect id="slot-day" name="day" required>
                  {WEEKDAYS.map((d) => (
                    <option key={d} value={d}>
                      {WEEKDAY_LABELS[d]}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Period" htmlFor="slot-period">
                <NativeSelect id="slot-period" name="periodId" required>
                  {teachingPeriods.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.startTime})
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            </div>
          </ActionForm>
        )}
      </Section>

      <Section title="Timetable by class">
        <ClassView session={session} classes={classes} terms={terms} searchParams={searchParams} />
      </Section>
    </>
  );
}

export default function AdminTimetablePage({ searchParams }: PageProps<"/admin/timetable">) {
  return (
    <>
      <PageTitle
        title="Timetable"
        description="Terms, the bell schedule and lessons. A class or teacher can't be booked twice in one period."
      />
      <Suspense fallback={<Loading />}>
        <Timetable searchParams={searchParams} />
      </Suspense>
    </>
  );
}
