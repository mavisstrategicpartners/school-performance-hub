import Link from "next/link";
import { Suspense } from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ROLE_LABELS } from "@/lib/roles";
import { getSessionContext } from "@/server/auth/session";

// Placeholder home. Role-based dashboards arrive in week 3.
async function Home() {
  const session = await getSessionContext();
  if (!session) {
    return (
      <Link href="/login" className="underline underline-offset-4">
        Sign in
      </Link>
    );
  }
  if (!session.activeSchoolId || !session.role) {
    return (
      <Link href="/select-school" className="underline underline-offset-4">
        Choose a school
      </Link>
    );
  }
  return (
    <div className="flex flex-col gap-3 text-sm">
      <p>
        Signed in as <strong>{session.user.name}</strong> ({ROLE_LABELS[session.role]}).
      </p>
      <nav className="flex flex-col gap-2">
        {session.role === "admin" ? (
          <Link href="/admin" className="underline underline-offset-4">
            School setup
          </Link>
        ) : null}
        <Link href="/select-school" className="underline underline-offset-4">
          Switch school
        </Link>
        <Link href="/logout" className="underline underline-offset-4">
          Sign out
        </Link>
      </nav>
    </div>
  );
}

export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 py-10">
      <Card>
        <CardHeader>
          <CardTitle>School Performance Hub</CardTitle>
          <CardDescription>
            Fictional data only until the POPIA assessment is signed off.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Suspense fallback={<p className="text-sm">Loading…</p>}>
            <Home />
          </Suspense>
        </CardContent>
      </Card>
    </main>
  );
}
