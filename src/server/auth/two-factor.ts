// Two-factor authentication: STUB ONLY for week 2. The twoFactor plugin is deliberately NOT
// registered in src/server/auth/index.ts. MFA for HOD, Principal and Admin (decision G-06) is
// built in week 11; the TwoFactor table already exists so no migration will be needed.
import type { Role } from "@/lib/roles";

export const TWO_FACTOR_ENABLED = false;

export const MFA_REQUIRED_ROLES: readonly Role[] = ["hod", "principal", "admin"];
