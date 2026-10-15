import { redirect } from "next/navigation";
import { Suspense } from "react";

import { HOME_FOR_ROLE } from "@/lib/roles";
import { getSessionContext } from "@/server/auth/session";

// "/" only routes people: signed out → /login; a system admin in support mode → /system/support;
// a system admin with no school chosen → /system; no active school → /select-school; otherwise
// the home page for their role in the active school.
async function RouteByRole(): Promise<null> {
  const session = await getSessionContext();
  if (!session) redirect("/login");
  if (session.support) redirect("/system/support");
  if (session.user.isSystemAdmin && !session.role) redirect("/system");
  if (!session.activeSchoolId || !session.role) redirect("/select-school");
  redirect(HOME_FOR_ROLE[session.role]);
}

export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-4 py-10">
      <p className="text-center text-sm text-muted-foreground">Opening School Performance Hub…</p>
      <Suspense fallback={null}>
        <RouteByRole />
      </Suspense>
    </main>
  );
}
