// Sends every due email: new notices, appointment changes, messages whose delivery time has come
// (messages written outside office hours are held until they open), relief assignments and the
// daily overdue-referral digest (sent once per school day, in office hours).
// Usage: pnpm notify:dispatch
// Safe to run at any time and as often as you like; each item is emailed once. Actions already
// run this for their own school straight after a write. On the pilot host, schedule it every few
// minutes on weekdays so held messages go out shortly after office hours open.
import "dotenv/config";

import { dispatchNotifications } from "@/server/db/notify";

try {
  const counts = await dispatchNotifications();
  console.log(
    `Notified: ${counts.notices} notices, ${counts.appointments} appointment changes, ${counts.messages} messages, ${counts.relief} relief changes, ${counts.digests} overdue-referral digests (${counts.emails} emails sent).`,
  );
  process.exit(0);
} catch (error) {
  console.error(error);
  process.exit(1);
}
