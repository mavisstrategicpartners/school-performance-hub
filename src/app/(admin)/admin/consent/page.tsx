import { Suspense } from "react";

import { ConsentBoard } from "@/components/consent";
import { requireSchoolAdmin } from "@/server/auth/guards";

import { Loading, PageTitle } from "../section";

export const metadata = { title: "Consent forms · School setup" };

// The Admin office sends consent forms and reads the answers (matrix v1.0: consent "Read").
async function Board() {
  const session = await requireSchoolAdmin();
  return <ConsentBoard session={session} basePath="/admin/consent" heading={false} />;
}

export default function AdminConsentPage() {
  return (
    <>
      <PageTitle
        title="Consent forms"
        description="Send a consent form to parents and follow the answers."
      />
      <Suspense fallback={<Loading />}>
        <Board />
      </Suspense>
    </>
  );
}
