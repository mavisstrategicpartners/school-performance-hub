import { Suspense } from "react";

import { ConsentDetail } from "@/components/consent";
import { requireSchoolAdmin } from "@/server/auth/guards";

import { Loading } from "../../section";

export const metadata = { title: "Consent form · School setup" };

type Params = PageProps<"/admin/consent/[id]">["params"];

async function Detail({ params }: { params: Params }) {
  const { id } = await params;
  const session = await requireSchoolAdmin();
  return <ConsentDetail session={session} requestId={id} basePath="/admin/consent" />;
}

export default function AdminConsentFormPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<Loading />}>
      <Detail params={params} />
    </Suspense>
  );
}
