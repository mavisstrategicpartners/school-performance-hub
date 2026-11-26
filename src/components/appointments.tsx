import { redirect } from "next/navigation";

import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import {
  APPOINTMENT_REASON_LABELS,
  APPOINTMENT_STATUS_LABELS,
  MEETING_ATTENDANCE_LABELS,
} from "@/lib/validation";
import type { SessionContext } from "@/server/auth/types";
import {
  type MyAppointment,
  type MySlot,
  type RecentMeeting,
  listBookingOptions,
  listMyAppointments,
  listMyRecentMeetings,
  listMySlots,
} from "@/server/db/appointment";
import { ForbiddenError } from "@/server/db/tenant";

import {
  BookSlotForm,
  CancelAppointment,
  DecideAppointment,
  MeetingOutcomeForm,
  RemoveSlot,
  RescheduleForm,
  SlotForm,
} from "./parent-portal-actions";

type Status = keyof typeof APPOINTMENT_STATUS_LABELS;

const forbidden = (error: unknown) => {
  if (error instanceof ForbiddenError) redirect("/forbidden");
  throw error;
};

const when = (s: { date: string; startTime: string; endTime: string; location: string | null }) =>
  `${formatDate(s.date)}, ${s.startTime}–${s.endTime}${s.location ? ` · ${s.location}` : ""}`;

// Confirmed in green, waiting in amber, declined or cancelled in grey; always with words.
export function AppointmentStatus({ status, staffView }: { status: Status; staffView?: boolean }) {
  const tint =
    status === "confirmed"
      ? "bg-success-soft text-success-strong"
      : status === "requested"
        ? "bg-warning-soft text-warning-strong"
        : "bg-muted text-muted-foreground";
  const label =
    staffView && status === "requested" ? "Waiting for you" : APPOINTMENT_STATUS_LABELS[status];
  return (
    <span className={cn("shrink-0 rounded px-1.5 py-0.5 text-xs font-medium", tint)}>{label}</span>
  );
}

// ─── Staff: own slots and the bookings in them ─────────────

function SlotRow({ slot, free }: { slot: MySlot; free: MySlot[] }) {
  const b = slot.booking;
  return (
    <li className="flex flex-col gap-2 p-3">
      <div className="flex items-start justify-between gap-3">
        <span className="text-sm font-medium">{when(slot)}</span>
        {b ? (
          <AppointmentStatus status={b.status} staffView />
        ) : (
          <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
            Free
          </span>
        )}
      </div>
      {b ? (
        <>
          <p className="text-sm">
            {b.parentName} about {b.learnerName}{" "}
            <span className="text-muted-foreground">
              ({b.className}) · {APPOINTMENT_REASON_LABELS[b.reason]}
              {b.rescheduled ? " · moved" : ""}
            </span>
          </p>
          {b.note && <p className="rounded-md bg-muted p-2 text-sm">{b.note}</p>}
          <div className="flex flex-wrap items-start gap-3">
            {b.status === "requested" && <DecideAppointment id={b.id} />}
            <CancelAppointment id={b.id} />
          </div>
          <RescheduleForm id={b.id} slots={free} />
        </>
      ) : (
        <RemoveSlot id={slot.id} />
      )}
    </li>
  );
}

function RecentRow({ m }: { m: RecentMeeting }) {
  return (
    <li className="flex flex-col gap-2 p-3">
      <div className="flex items-start justify-between gap-3">
        <span className="text-sm font-medium">{when(m.slot)}</span>
        {m.attendance && (
          <span
            className={cn(
              "shrink-0 rounded px-1.5 py-0.5 text-xs font-medium",
              m.attendance === "attended"
                ? "bg-success-soft text-success-strong"
                : "bg-muted text-muted-foreground",
            )}
          >
            {MEETING_ATTENDANCE_LABELS[m.attendance]}
          </span>
        )}
      </div>
      <p className="text-sm">
        {m.parentName} about {m.learnerName}{" "}
        <span className="text-muted-foreground">
          ({m.className}) · {APPOINTMENT_REASON_LABELS[m.reason]}
        </span>
      </p>
      {m.attendance ? (
        m.outcomeNote && <p className="rounded-md bg-muted p-2 text-sm">{m.outcomeNote}</p>
      ) : (
        <MeetingOutcomeForm appointmentId={m.id} />
      )}
    </li>
  );
}

export async function TeacherAppointments({ session }: { session: SessionContext }) {
  const [{ today, slots }, recent] = await Promise.all([
    listMySlots(session).catch(forbidden),
    listMyRecentMeetings(session).catch(forbidden),
  ]);
  const free = slots.filter((s) => !s.booking);
  const waiting = slots.filter((s) => s.booking?.status === "requested").length;
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">Parent meetings</h1>
        <p className="text-sm text-muted-foreground">
          Offer times when parents of learners you teach can book to meet you.
          {waiting
            ? ` ${waiting} ${waiting === 1 ? "request is" : "requests are"} waiting for you.`
            : ""}
        </p>
      </div>
      <section className="flex flex-col gap-3 rounded-lg border p-4" aria-labelledby="ta-new">
        <h2 id="ta-new" className="font-medium">
          Offer a time
        </h2>
        <SlotForm today={today} />
      </section>
      <section className="flex flex-col gap-3" aria-labelledby="ta-list">
        <h2 id="ta-list" className="font-medium">
          Upcoming
        </h2>
        {slots.length === 0 ? (
          <p className="text-sm text-muted-foreground">No upcoming times offered.</p>
        ) : (
          <ol aria-label="Upcoming slots" className="flex flex-col divide-y rounded-lg border">
            {slots.map((s) => (
              <SlotRow key={s.id} slot={s} free={free} />
            ))}
          </ol>
        )}
      </section>
      {recent.length > 0 && (
        <section className="flex flex-col gap-3" aria-labelledby="ta-recent">
          <h2 id="ta-recent" className="font-medium">
            Recent meetings
          </h2>
          <p className="text-sm text-muted-foreground">
            Record whether each meeting took place. The note is for staff only; the parent sees
            whether it took place.
          </p>
          <ol aria-label="Recent meetings" className="flex flex-col divide-y rounded-lg border">
            {recent.map((m) => (
              <RecentRow key={m.id} m={m} />
            ))}
          </ol>
        </section>
      )}
    </>
  );
}

// ─── Parents: book, and their bookings ─────────────────────

function BookingRow({ a }: { a: MyAppointment }) {
  // Movable or cancellable only while it is still to come.
  const live = (a.status === "requested" || a.status === "confirmed") && !a.attendance;
  return (
    <li className="flex flex-col gap-2 p-3">
      <div className="flex items-start justify-between gap-3">
        <span className="text-sm font-medium">{when(a.slot)}</span>
        {a.attendance ? (
          <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-xs font-medium">
            {a.attendance === "attended" ? "Meeting took place" : "Marked as missed"}
          </span>
        ) : (
          <AppointmentStatus status={a.status} />
        )}
      </div>
      <p className="text-sm">
        With {a.slot.staffName} about {a.learnerName}{" "}
        <span className="text-muted-foreground">· {APPOINTMENT_REASON_LABELS[a.reason]}</span>
      </p>
      {live && (
        <div className="flex flex-col gap-2">
          <CancelAppointment id={a.id} />
          <RescheduleForm id={a.id} slots={a.alternatives} />
        </div>
      )}
    </li>
  );
}

export async function ParentAppointments({ session }: { session: SessionContext }) {
  const [children, bookings] = await Promise.all([
    listBookingOptions(session).catch(forbidden),
    listMyAppointments(session).catch(forbidden),
  ]);
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">Meetings with teachers</h1>
        <p className="text-sm text-muted-foreground">
          Book a time a teacher has offered. They confirm it, and you get an email.
        </p>
      </div>
      <section className="flex flex-col gap-3" aria-labelledby="pa-mine">
        <h2 id="pa-mine" className="font-medium">
          Your meetings
        </h2>
        {bookings.length === 0 ? (
          <p className="text-sm text-muted-foreground">No upcoming meetings.</p>
        ) : (
          <ol aria-label="Your meetings" className="flex flex-col divide-y rounded-lg border">
            {bookings.map((a) => (
              <BookingRow key={a.id} a={a} />
            ))}
          </ol>
        )}
      </section>
      {children.map((c) => (
        <section key={c.id} className="flex flex-col gap-3" aria-labelledby={`pa-child-${c.id}`}>
          <h2 id={`pa-child-${c.id}`} className="font-medium">
            Book for {c.name} <span className="text-muted-foreground">· {c.className}</span>
          </h2>
          {c.teachers.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No teachers are listed for this class yet.
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {c.teachers.map((t) => (
                <li key={t.membershipId} className="flex flex-col gap-2 rounded-lg border p-4">
                  <span className="text-sm font-medium">
                    {t.name}{" "}
                    <span className="text-muted-foreground">· {t.subjects.join(", ")}</span>
                  </span>
                  <BookSlotForm
                    learnerId={c.id}
                    slots={t.slots}
                    formId={`book-${c.id}-${t.membershipId}`}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </>
  );
}
