import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";

// No public sign-up. Better Auth may create a User only inside withUserCreationAllowed(), which
// is called from exactly three server-side places (G-15, amended by G-26): accepting a valid
// invitation (school or system-admin kind), bootstrapping a school's first admin, and
// bootstrapping the first system admin. The databaseHooks.user.create.before hook enforces this.
const allowed = new AsyncLocalStorage<{ reason: string }>();

export function withUserCreationAllowed<T>(reason: string, fn: () => Promise<T>): Promise<T> {
  return allowed.run({ reason }, fn);
}

export function isUserCreationAllowed(): boolean {
  return allowed.getStore() !== undefined;
}
