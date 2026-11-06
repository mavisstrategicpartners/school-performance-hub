import { Suspense } from "react";

import { NoticeBoard } from "@/components/notices";
import { requireSchoolAdmin } from "@/server/auth/guards";

import { Loading, PageTitle } from "../section";

export const metadata = { title: "Notices · School setup" };

// The Admin office publishes and withdraws notices (G-05; the Principal too).
async function Board() {
  const session = await requireSchoolAdmin();
  return <NoticeBoard session={session} basePath="/admin/notices" heading={false} />;
}

export default function AdminNoticesPage() {
  return (
    <>
      <PageTitle
        title="Notices"
        description="Publish notices to staff, parents or learners, and see who has acknowledged them."
      />
      <Suspense fallback={<Loading />}>
        <Board />
      </Suspense>
    </>
  );
}
