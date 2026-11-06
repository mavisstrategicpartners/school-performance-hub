import { Suspense } from "react";

import { ConversationList } from "@/components/messages";
import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { requireRole } from "@/server/auth/guards";

export const metadata = { title: "Messages · School Performance Hub" };

// Staff: their own conversations with parents, once a message has been delivered.
async function Content() {
  const session = await requireRole(["teacher", "hod", "principal"], "/teacher/messages");
  return <ConversationList session={session} basePath="/teacher/messages" parent={false} />;
}

export default function TeacherMessagesPage() {
  return (
    <RoleShell title="Messages" nav={navFor("teacher")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Content />
      </Suspense>
    </RoleShell>
  );
}
