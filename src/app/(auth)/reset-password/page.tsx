import Link from "next/link";
import { Suspense } from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

import { ResetForm } from "./reset-form";

export const metadata = { title: "Set a new password · School Performance Hub" };

// Better Auth's emailed link (/api/auth/reset-password/<token>) redirects here with ?token=...
// or ?error=INVALID_TOKEN.
async function ResetBody({
  searchParams,
}: {
  searchParams: PageProps<"/reset-password">["searchParams"];
}) {
  const params = await searchParams;
  const token = typeof params.token === "string" ? params.token : null;
  if (!token || params.error) {
    return (
      <p className="text-sm">
        This reset link is invalid or has expired.{" "}
        <Link href="/forgot-password" className="underline underline-offset-4">
          Ask for a new one
        </Link>
        .
      </p>
    );
  }
  return <ResetForm token={token} />;
}

export default function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Set a new password</CardTitle>
        <CardDescription>
          At least 10 characters. You’ll be signed out on your other devices.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Suspense fallback={<p className="text-sm">Checking your link…</p>}>
          <ResetBody searchParams={searchParams} />
        </Suspense>
      </CardContent>
    </Card>
  );
}
