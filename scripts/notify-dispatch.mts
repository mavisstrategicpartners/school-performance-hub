// Sends every due parent-portal email: new notices, appointment changes, and messages whose
// delivery time has come (messages written outside office hours are held until they open).
// Usage: pnpm notify:dispatch
// Safe to run at any time and as often as you like; each item is emailed once. Actions already
// run this for their own school straight after a write. On the pilot host, schedule it every few
// minutes on weekdays so held messages go out shortly after office hours open.
import "dotenv/config";

import { dispatchNotifications } from "@/server/db/notify";

try {
  const counts = await dispatchNotifications();
  console.log(
    `Notified: ${counts.notices} notices, ${counts.appointments} appointment changes, ${counts.messages} messages (${counts.emails} emails sent).`,
  );
  process.exit(0);
} catch (error) {
  console.error(error);
  process.exit(1);
}
