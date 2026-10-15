import type { Prisma, PrismaClient } from "@/generated/prisma/client";

// Either the root client or a transaction client. Every write helper accepts one so the write
// and its audit row commit together.
export type Db = PrismaClient | Prisma.TransactionClient;
