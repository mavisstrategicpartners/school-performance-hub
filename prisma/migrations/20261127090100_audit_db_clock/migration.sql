-- The audit log's timestamp comes from Postgres, never the application (Prisma's now() default is
-- filled in by the app). The column default already existed; Prisma now leaves it to the database.
ALTER TABLE "AuditLog" ALTER COLUMN "createdAt" SET DEFAULT now();
