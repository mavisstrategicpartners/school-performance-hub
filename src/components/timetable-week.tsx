import { WEEKDAYS, WEEKDAY_LABELS } from "@/lib/validation";
import { cn } from "@/lib/utils";

type Period = { id: string; name: string; startTime: string; endTime: string; isTeaching: boolean };
type Entry = {
  id: string;
  day: string;
  period: { id: string };
  subject: { name: string; code: string | null };
  class: { name: string };
  teacher: { user: { name: string } };
};

// A week of lessons. Phones: one day after another, periods listed down the page.
// Wide screens (lg): five day columns side by side. Breaks are shown muted; empty teaching
// periods show "Free".
export function TimetableWeek({
  periods,
  entries,
  show,
  label,
}: {
  periods: Period[];
  entries: Entry[];
  /** What to show beside the subject: the class (teacher's view) or the teacher (class view). */
  show: "class" | "teacher";
  label: string;
}) {
  const at = new Map(entries.map((e) => [`${e.day}|${e.period.id}`, e]));
  return (
    <div aria-label={label} className="grid grid-cols-1 gap-4 lg:grid-cols-5 lg:gap-2">
      {WEEKDAYS.map((day) => (
        <section key={day} aria-label={WEEKDAY_LABELS[day]} className="rounded-lg border">
          <h3 className="border-b bg-muted/50 px-3 py-2 text-sm font-semibold">
            {WEEKDAY_LABELS[day]}
          </h3>
          <ol className="divide-y">
            {periods.map((p) => {
              const e = at.get(`${day}|${p.id}`);
              return (
                <li
                  key={p.id}
                  className={cn(
                    "flex gap-3 px-3 py-2 text-sm lg:flex-col lg:gap-0.5",
                    !p.isTeaching && "bg-muted/30 text-muted-foreground",
                  )}
                >
                  <span className="w-24 shrink-0 font-mono text-xs text-muted-foreground lg:w-auto">
                    {p.startTime}–{p.endTime}
                  </span>
                  {!p.isTeaching ? (
                    <span>{p.name}</span>
                  ) : e ? (
                    <span className="flex min-w-0 flex-col">
                      <span className="font-medium">{e.subject.name}</span>
                      <span className="text-xs text-muted-foreground">
                        {p.name} · {show === "class" ? e.class.name : e.teacher.user.name}
                      </span>
                    </span>
                  ) : (
                    <span className="text-muted-foreground">{p.name} · Free</span>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}
