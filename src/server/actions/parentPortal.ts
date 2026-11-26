"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { ZodError } from "zod";

import type { FormState } from "@/components/form-parts";
import { getSessionContext } from "@/server/auth/session";
import type { SessionContext } from "@/server/auth/types";
import {
  AppointmentRuleError,
  archiveSlot,
  bookAppointment,
  cancelAppointment,
  createSlot,
  decideAppointment,
  recordMeetingOutcome,
  rescheduleAppointment,
} from "@/server/db/appointment";
import {
  MessageRuleError,
  closeConversation,
  replyToConversation,
  sendNewMessage,
} from "@/server/db/message";
import { dispatchNotifications } from "@/server/db/notify";
import {
  ConsentRuleError,
  closeConsentRequest,
  publishConsentRequest,
  recordConsent,
} from "@/server/db/consent";
import {
  NoticeRuleError,
  acknowledgeNotice,
  publishNotice,
  withdrawNotice,
} from "@/server/db/notice";
import { ForbiddenError, NotFoundError } from "@/server/db/tenant";

// Week 9 actions: notices, consent, consultation slots and appointments, and messages. The data
// layer re-checks the active school and the permission, and audits. `notify`: after a successful
// write, the email dispatcher runs for that school once the response has gone (next/server after()).
async function run(write: () => Promise<string>, notify?: SessionContext): Promise<FormState> {
  let message: string;
  try {
    message = await write();
  } catch (error) {
    if (error instanceof Error && error.message === "ACTIVE_SCHOOL_REQUIRED")
      redirect("/select-school");
    if (error instanceof ZodError)
      return { error: error.issues[0]?.message ?? "Check the form and try again." };
    if (error instanceof ForbiddenError) return { error: "You aren't allowed to do that." };
    if (error instanceof NotFoundError) return { error: "That item doesn't exist in this school." };
    if (
      error instanceof NoticeRuleError ||
      error instanceof ConsentRuleError ||
      error instanceof AppointmentRuleError ||
      error instanceof MessageRuleError
    ) {
      return { error: error.message };
    }
    throw error;
  }
  const schoolId = notify?.activeSchoolId;
  if (schoolId) {
    after(() =>
      dispatchNotifications({ schoolId }).catch((error) => console.error("notify failed", error)),
    );
  }
  refresh();
  return { message };
}

const text = (fd: FormData, key: string) => String(fd.get(key) ?? "");

async function session() {
  const s = await getSessionContext();
  if (!s) redirect("/login");
  return s;
}

export async function publishNoticeAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await session();
  return run(async () => {
    await publishNotice(s, {
      title: text(fd, "title"),
      body: text(fd, "body"),
      audience: text(fd, "audience") as "school",
      gradeId: text(fd, "gradeId"),
      requiresAck: fd.get("requiresAck") === "on",
    });
    return "Notice published. Readers are being emailed.";
  }, s);
}

export async function withdrawNoticeAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await session();
  return run(async () => {
    await withdrawNotice(s, text(fd, "noticeId"));
    return "Notice withdrawn.";
  });
}

export async function acknowledgeNoticeAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await session();
  return run(async () => {
    await acknowledgeNotice(s, text(fd, "noticeId"));
    return "Thank you. Acknowledged.";
  });
}

export async function publishConsentRequestAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await session();
  return run(async () => {
    await publishConsentRequest(s, {
      title: text(fd, "title"),
      body: text(fd, "body"),
      gradeId: text(fd, "gradeId"),
      dueDate: text(fd, "dueDate"),
    });
    return "Consent form sent to parents.";
  });
}

export async function closeConsentRequestAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await session();
  return run(async () => {
    await closeConsentRequest(s, text(fd, "requestId"));
    return "Form closed. No more answers will be taken.";
  });
}

export async function recordConsentAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await session();
  return run(async () => {
    const decision = text(fd, "decision") as "granted";
    await recordConsent(s, {
      requestId: text(fd, "requestId"),
      learnerId: text(fd, "learnerId"),
      decision,
      note: text(fd, "note"),
    });
    return decision === "granted"
      ? "Consent given."
      : decision === "denied"
        ? "Consent refused."
        : "Consent withdrawn.";
  });
}

// ─── Consultation slots and appointments ───────────────────

export async function createSlotAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await session();
  return run(async () => {
    await createSlot(s, {
      date: text(fd, "date"),
      startTime: text(fd, "startTime"),
      endTime: text(fd, "endTime"),
      location: text(fd, "location"),
    });
    return "Slot offered to parents.";
  });
}

export async function archiveSlotAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await session();
  return run(async () => {
    await archiveSlot(s, text(fd, "slotId"));
    return "Slot removed.";
  });
}

export async function bookAppointmentAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await session();
  return run(async () => {
    await bookAppointment(s, {
      slotId: text(fd, "slotId"),
      learnerId: text(fd, "learnerId"),
      reason: text(fd, "reason") as "academic",
      note: text(fd, "note"),
    });
    return "Request sent. The teacher will confirm it.";
  }, s);
}

export async function decideAppointmentAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await session();
  return run(async () => {
    const decision = text(fd, "decision") as "confirmed";
    await decideAppointment(s, { appointmentId: text(fd, "appointmentId"), decision });
    return decision === "confirmed" ? "Meeting confirmed." : "Request declined.";
  }, s);
}

export async function cancelAppointmentAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await session();
  return run(async () => {
    await cancelAppointment(s, text(fd, "appointmentId"));
    return "Meeting cancelled.";
  }, s);
}

export async function rescheduleAppointmentAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await session();
  return run(async () => {
    await rescheduleAppointment(s, {
      appointmentId: text(fd, "appointmentId"),
      slotId: text(fd, "slotId"),
    });
    return "Meeting moved.";
  }, s);
}

// ─── Messages ──────────────────────────────────────────────

export async function sendNewMessageAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await session();
  let conversationId: string | undefined;
  const state = await run(async () => {
    const [learnerId, staffMembershipId] = text(fd, "to").split("|");
    const sent = await sendNewMessage(s, {
      learnerId: learnerId ?? "",
      staffMembershipId: staffMembershipId ?? "",
      body: text(fd, "body"),
    });
    conversationId = sent.conversationId;
    return "Message sent.";
  }, s);
  if (conversationId) redirect(`/parent/messages/${conversationId}`);
  return state;
}

export async function replyAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await session();
  return run(async () => {
    const message = await replyToConversation(s, {
      conversationId: text(fd, "conversationId"),
      body: text(fd, "body"),
    });
    return message.deliverAt.getTime() > message.sentAt.getTime()
      ? "Sent. It will be delivered when office hours open."
      : "Sent.";
  }, s);
}

export async function closeConversationAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await session();
  return run(async () => {
    await closeConversation(s, text(fd, "conversationId"));
    return "Conversation closed. The parent can write again if they need to.";
  });
}

export async function recordMeetingOutcomeAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await session();
  return run(async () => {
    await recordMeetingOutcome(s, {
      appointmentId: text(fd, "appointmentId"),
      attendance: text(fd, "attendance") as "attended",
      note: text(fd, "note"),
    });
    return "Outcome recorded.";
  });
}
