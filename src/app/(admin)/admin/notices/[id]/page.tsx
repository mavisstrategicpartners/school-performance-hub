import { Suspense } from "react";

import { NoticeDetail } from "@/components/notices";
import { requireSchoolAdmin } from "@/server/auth/guards";

import { Loading } from "../../section";

export const metadata = { title: "Notice · School setup" };

type Params = PageProps<"/admin/notices/[id]">["params"];

async function Detail({ params }: { params: Params }) {
  const { id } = await params;
  const session = await requireSchoolAdmin();
  return <NoticeDetail session={session} noticeId={id} basePath="/admin/notices" />;
}

export default function AdminNoticePage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<Loading />}>
      <Detail params={params} />
    </Suspense>
  );
}
