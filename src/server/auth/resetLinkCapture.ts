import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";

// Lets a server-side script receive a password-reset link instead of having it emailed. Used only
// by the first-system-admin bootstrap (`pnpm system:add-admin`), which prints a one-time
// set-password URL. Outside captureResetLink(), reset links are emailed as normal.
const capture = new AsyncLocalStorage<{ url?: string }>();

export async function captureResetLink(fn: () => Promise<unknown>): Promise<string | undefined> {
  const store: { url?: string } = {};
  await capture.run(store, fn);
  return store.url;
}

// Called from sendResetPassword: true when the link was captured (so it must not be emailed).
export function offerResetLink(url: string): boolean {
  const store = capture.getStore();
  if (!store) return false;
  store.url = url;
  return true;
}
