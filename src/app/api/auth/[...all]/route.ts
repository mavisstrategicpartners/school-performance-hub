import { toNextJsHandler } from "better-auth/next-js";

import { auth } from "@/server/auth";

// Better Auth's HTTP endpoints. Only the allowlist in src/server/auth/index.ts is reachable;
// everything else returns 404.
export const { GET, POST } = toNextJsHandler(auth);
