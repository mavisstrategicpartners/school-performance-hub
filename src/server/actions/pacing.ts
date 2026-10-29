"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { ZodError } from "zod";

import type { FormState } from "@/components/form-parts";
import { getSessionContext } from "@/server/auth/session";
import { PacingRuleError, addPacingNote } from "@/server/db/pacing";
import { ForbiddenError, NotFoundError } from "@/server/db/tenant";

const DONE = {
  comment: "Comment added.",
  acknowledgement: "Acknowledged.",
  response: "Response sent.",
} as const;

// Notes on a class-subject's pacing, from the HOD / Principal detail pages (comment, acknowledge)
// and the teacher's own (respond). The data layer re-checks the permission and audits.
export async function addPacingNoteAction(_: FormState, fd: FormData): Promise<FormState> {
  const session = await getSessionContext();
  if (!session) redirect("/login");
  try {
    const note = await addPacingNote(session, {
      classSubjectId: String(fd.get("classSubjectId") ?? ""),
      kind: String(fd.get("kind") ?? "") as "comment",
      body: String(fd.get("body") ?? ""),
    });
    refresh();
    return { message: DONE[note.kind] };
  } catch (error) {
    if (error instanceof Error && error.message === "ACTIVE_SCHOOL_REQUIRED")
      redirect("/select-school");
    if (error instanceof ZodError)
      return { error: error.issues[0]?.message ?? "Check the form and try again." };
    if (error instanceof ForbiddenError)
      return { error: "You can't add that note to this class's pacing." };
    if (error instanceof NotFoundError)
      return { error: "That class doesn't exist in this school." };
    if (error instanceof PacingRuleError) return { error: error.message };
    throw error;
  }
}
